// Two-stage assembler for the MIHx01 x86 subset (Intel / nasm syntax).
// Stage 1 parses every line into statements. Stage 2 lays the code out with
// multiple passes (short jumps where they fit, like nasm) and encodes it.

import { EncodeError, branchSizes, encode, relFits } from './encoder';
import { instrText } from './format';
import {
  AsmError,
  DataSymbol,
  ImportSlot,
  Instr,
  MemOperand,
  Operand,
  Program,
  REGS,
  Reg32,
  RegName,
  Size,
  isRegName,
} from './types';

export interface AssembleOptions {
  codeBase?: number;
  dataBase?: number;
  /** Address of the fake import address table (default dataBase - 0x1000). */
  iatBase?: number;
  /** Names of simulated API functions that `call Name` may use. */
  imports?: string[] | Record<string, unknown>;
}

export const DEFAULT_CODE_BASE = 0x00401000;
export const DEFAULT_DATA_BASE = 0x00403000;
export const IMPORT_THUNK_BASE = 0x75a01000;
export const IMPORT_THUNK_STRIDE = 0x10;

// ---------------------------------------------------------------------------
// Lexer

type TokType = 'id' | 'num' | 'str' | 'p';
interface Tok {
  t: TokType;
  v: string;
  n?: number;
  s: number;
  e: number;
}

function parseNumber(text: string): number | null {
  const t = text.replace(/_/g, '');
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^0[xh]([0-9a-f]+)$/i))) return parseInt(m[1], 16);
  if ((m = t.match(/^([0-9][0-9a-f]*)h$/i))) return parseInt(m[1], 16);
  if ((m = t.match(/^0[by]([01]+)$/i))) return parseInt(m[1], 2);
  if ((m = t.match(/^([01]+)[by]$/i))) return parseInt(m[1], 2);
  if ((m = t.match(/^0[oq]([0-7]+)$/i))) return parseInt(m[1], 8);
  if ((m = t.match(/^([0-7]+)[oq]$/i))) return parseInt(m[1], 8);
  if ((m = t.match(/^0[dt]([0-9]+)$/i))) return parseInt(m[1], 10);
  if ((m = t.match(/^([0-9]+)[dt]?$/i))) return parseInt(m[1], 10);
  return null;
}

function unescapeBackquote(s: string, line: number): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const n = s[++i];
    const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', '\\': '\\', "'": "'", '"': '"', '`': '`', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v' };
    if (n === 'x') {
      const h = s.slice(i + 1, i + 3);
      if (!/^[0-9a-f]{1,2}$/i.test(h)) throw new AsmError(line, 'bad \\x escape in string');
      const hm = h.match(/^[0-9a-f]{1,2}/i) as RegExpMatchArray;
      out += String.fromCharCode(parseInt(hm[0], 16));
      i += hm[0].length;
    } else if (n !== undefined && n in map) out += map[n];
    else throw new AsmError(line, `unknown escape '\\${n ?? ''}' in string`);
  }
  return out;
}

/** Removes a `;` comment (ignoring `;` inside quotes). */
function stripComment(line: string): string {
  let q: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === q) q = null;
    } else if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === ';') return line.slice(0, i);
  }
  return line;
}

function lex(text: string, line: number): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === ' ' || c === '\t' || c === '\r') {
      i++;
      continue;
    }
    const start = i;
    if (/[0-9]/.test(c)) {
      while (i < text.length && /[0-9A-Za-z_]/.test(text[i])) i++;
      const raw = text.slice(start, i);
      const n = parseNumber(raw);
      if (n === null) throw new AsmError(line, `'${raw}' is not a valid number (use 123, 0x1F, 1Fh or 101b)`);
      toks.push({ t: 'num', v: raw, n, s: start, e: i });
      continue;
    }
    if (/[A-Za-z_.?@]/.test(c)) {
      while (i < text.length && /[A-Za-z0-9_.?@$#~]/.test(text[i])) i++;
      toks.push({ t: 'id', v: text.slice(start, i), s: start, e: i });
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const end = text.indexOf(c, i + 1);
      if (end < 0) throw new AsmError(line, `missing closing quote ${c}`);
      let v = text.slice(i + 1, end);
      if (c === '`') v = unescapeBackquote(v, line);
      i = end + 1;
      toks.push({ t: 'str', v, s: start, e: i });
      continue;
    }
    if (c === '$') {
      if (text[i + 1] === '$') {
        toks.push({ t: 'p', v: '$$', s: i, e: i + 2 });
        i += 2;
      } else {
        toks.push({ t: 'p', v: '$', s: i, e: i + 1 });
        i++;
      }
      continue;
    }
    if ((c === '<' && text[i + 1] === '<') || (c === '>' && text[i + 1] === '>')) {
      toks.push({ t: 'p', v: c + c, s: i, e: i + 2 });
      i += 2;
      continue;
    }
    if ('[],:+-*/%()~&|^'.includes(c)) {
      toks.push({ t: 'p', v: c, s: i, e: i + 1 });
      i++;
      continue;
    }
    throw new AsmError(line, `unexpected character '${c}'`);
  }
  return toks;
}

// ---------------------------------------------------------------------------
// Expressions

type Expr =
  | { k: 'num'; v: number }
  | { k: 'sym'; name: string; raw: string }
  | { k: 'here' }
  | { k: 'start' }
  | { k: 'reg'; reg: RegName }
  | { k: 'un'; op: string; a: Expr }
  | { k: 'bin'; op: string; a: Expr; b: Expr };

function charConst(s: string, line: number): number {
  if (s.length === 0) throw new AsmError(line, 'empty character constant');
  if (s.length > 4) throw new AsmError(line, `the string '${s}' is too long to be a number (at most 4 characters)`);
  let v = 0;
  for (let i = s.length - 1; i >= 0; i--) v = v * 256 + (s.charCodeAt(i) & 0xff);
  return v;
}

class ExprParser {
  i = 0;
  constructor(
    private toks: Tok[],
    private line: number,
    private qualify: (name: string) => string,
    private allowRegs: boolean,
  ) {}
  peek(): Tok | undefined {
    return this.toks[this.i];
  }
  done(): boolean {
    return this.i >= this.toks.length;
  }
  isP(v: string): boolean {
    const t = this.peek();
    return !!t && t.t === 'p' && t.v === v;
  }
  parse(): Expr {
    return this.or();
  }
  private bin(next: () => Expr, ops: string[]): Expr {
    let a = next();
    for (;;) {
      const t = this.peek();
      if (t && t.t === 'p' && ops.includes(t.v)) {
        this.i++;
        const b = next();
        a = { k: 'bin', op: t.v, a, b };
      } else return a;
    }
  }
  or = (): Expr => this.bin(this.xor, ['|']);
  xor = (): Expr => this.bin(this.and, ['^']);
  and = (): Expr => this.bin(this.shift, ['&']);
  shift = (): Expr => this.bin(this.add, ['<<', '>>']);
  add = (): Expr => this.bin(this.mul, ['+', '-']);
  mul = (): Expr => this.bin(this.unary, ['*', '/', '%']);
  unary = (): Expr => {
    const t = this.peek();
    if (t && t.t === 'p' && (t.v === '-' || t.v === '+' || t.v === '~')) {
      this.i++;
      return { k: 'un', op: t.v, a: this.unary() };
    }
    return this.primary();
  };
  primary = (): Expr => {
    const t = this.peek();
    if (!t) throw new AsmError(this.line, 'expected a value but the line ended');
    this.i++;
    if (t.t === 'num') return { k: 'num', v: t.n as number };
    if (t.t === 'str') return { k: 'num', v: charConst(t.v, this.line) };
    if (t.t === 'p' && t.v === '$') return { k: 'here' };
    if (t.t === 'p' && t.v === '$$') return { k: 'start' };
    if (t.t === 'p' && t.v === '(') {
      const e = this.parse();
      if (!this.isP(')')) throw new AsmError(this.line, "missing ')'");
      this.i++;
      return e;
    }
    if (t.t === 'id') {
      const low = t.v.toLowerCase();
      if (isRegName(low)) {
        if (!this.allowRegs) throw new AsmError(this.line, `register ${low} cannot be used inside a number expression`);
        return { k: 'reg', reg: low };
      }
      if (low === 'eip') throw new AsmError(this.line, 'eip cannot be used as an operand (it is changed only by jumps, calls and returns)');
      if (['cs', 'ds', 'es', 'fs', 'gs', 'ss'].includes(low)) throw new AsmError(this.line, `segment registers like ${low} are not supported here`);
      return { k: 'sym', name: this.qualify(t.v), raw: t.v };
    }
    throw new AsmError(this.line, `unexpected '${t.v}'`);
  };
}

function exprHasRegs(e: Expr): boolean {
  switch (e.k) {
    case 'reg':
      return true;
    case 'un':
      return exprHasRegs(e.a);
    case 'bin':
      return exprHasRegs(e.a) || exprHasRegs(e.b);
    default:
      return false;
  }
}

function exprSymbols(e: Expr, out: { name: string; raw: string }[] = []): { name: string; raw: string }[] {
  if (e.k === 'sym') out.push({ name: e.name, raw: e.raw });
  else if (e.k === 'un') exprSymbols(e.a, out);
  else if (e.k === 'bin') {
    exprSymbols(e.a, out);
    exprSymbols(e.b, out);
  }
  return out;
}

function exprIsSymbolic(e: Expr): boolean {
  switch (e.k) {
    case 'sym':
    case 'here':
    case 'start':
      return true;
    case 'un':
      return exprIsSymbolic(e.a);
    case 'bin':
      return exprIsSymbolic(e.a) || exprIsSymbolic(e.b);
    default:
      return false;
  }
}

interface EvalEnv {
  lookup(name: string, line: number): number;
  here: number;
  start: number;
  line: number;
}

function evalExpr(e: Expr, env: EvalEnv): number {
  switch (e.k) {
    case 'num':
      return e.v;
    case 'sym':
      return env.lookup(e.name, env.line);
    case 'here':
      return env.here;
    case 'start':
      return env.start;
    case 'reg':
      throw new AsmError(env.line, 'internal: register in expression');
    case 'un': {
      const a = evalExpr(e.a, env);
      return e.op === '-' ? -a : e.op === '~' ? ~a >>> 0 : a;
    }
    case 'bin': {
      const a = evalExpr(e.a, env);
      const b = evalExpr(e.b, env);
      switch (e.op) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          if (b === 0) throw new AsmError(env.line, 'division by zero in expression');
          return Math.trunc(a / b);
        case '%':
          if (b === 0) throw new AsmError(env.line, 'division by zero in expression');
          return a % b;
        case '&':
          return (a & b) >>> 0;
        case '|':
          return (a | b) >>> 0;
        case '^':
          return (a ^ b) >>> 0;
        case '<<':
          return (a << b) >>> 0;
        case '>>':
          return a >>> b;
      }
    }
  }
  throw new AsmError(env.line, 'internal: bad expression');
}

// ---------------------------------------------------------------------------
// Mnemonics

const CC_ALIASES: Record<string, number> = {
  o: 0, no: 1, b: 2, c: 2, nae: 2, ae: 3, nb: 3, nc: 3, e: 4, z: 4, ne: 5, nz: 5, be: 6, na: 6, a: 7, nbe: 7,
  s: 8, ns: 9, p: 10, pe: 10, np: 11, po: 11, l: 12, nge: 12, ge: 13, nl: 13, le: 14, ng: 14, g: 15, nle: 15,
};

const ALU = ['add', 'or', 'adc', 'sbb', 'and', 'sub', 'xor', 'cmp'];
const SHIFTS = ['shl', 'sal', 'shr', 'sar', 'rol', 'ror', 'rcl', 'rcr'];
const UNARY = ['inc', 'dec', 'not', 'neg', 'mul', 'div', 'idiv'];
const NOARG: Record<string, string> = {
  leave: 'leave', nop: 'nop', hlt: 'hlt', cdq: 'cdq', cwd: 'cwd', cwde: 'cwde', cbw: 'cbw', clc: 'clc', stc: 'stc', cmc: 'cmc', int3: 'int3',
};

export const MNEMONICS: string[] = [
  'mov', 'movzx', 'movsx', 'lea', 'xchg', 'test', 'imul', 'push', 'pop', 'call', 'ret', 'retn', 'jmp', 'jecxz', 'loop', 'int',
  ...ALU, ...SHIFTS, ...UNARY, ...Object.keys(NOARG),
  ...Object.keys(CC_ALIASES).map((c) => 'j' + c),
  ...Object.keys(CC_ALIASES).map((c) => 'set' + c),
];
const MNEMONIC_SET = new Set(MNEMONICS);

function levenshtein(a: string, b: string): number {
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) d.push([i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
    {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // a swap of two neighbouring letters counts as one typo
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

function suggest(word: string, list: string[], max = 1): string | undefined {
  let best: string | undefined;
  let bd = max + 1;
  for (const w of list) {
    const dist = levenshtein(word, w);
    if (dist < bd) {
      bd = dist;
      best = w;
    }
  }
  return bd <= max ? best : undefined;
}

const ALL_REGS = Object.keys(REGS);

function looksLikeRegister(raw: string): string | undefined {
  const low = raw.toLowerCase();
  if (low.length < 2 || low.length > 5) return undefined;
  return suggest(low, ALL_REGS, 1);
}

// ---------------------------------------------------------------------------
// Parsed statements

type RawOp =
  | { kind: 'reg'; reg: RegName; size: Size; text: string }
  | {
      kind: 'mem';
      size?: Size;
      base?: Reg32;
      index?: Reg32;
      scale: 1 | 2 | 4 | 8;
      disp: Expr | null;
      dispText?: string;
      text: string;
    }
  | { kind: 'imm'; expr: Expr; size?: Size; text: string; hint?: 'short' | 'near' };

/** An instruction after operand analysis, before addresses are known. */
interface PInstr {
  line: number;
  mnemonic: string;
  op: string;
  cc?: number;
  opSize: 0 | Size;
  ops: POp[];
  jumpHint?: 'short' | 'near';
  labels: string[];
}

type POp =
  | { kind: 'reg'; reg: RegName; size: Size }
  | { kind: 'mem'; size: Size; base?: Reg32; index?: Reg32; scale: 1 | 2 | 4 | 8; disp: Expr | null; dispText?: string }
  | { kind: 'imm'; expr: Expr; size: Size; text: string; symbolic: boolean; signedOk: boolean }
  | { kind: 'target'; expr: Expr; text: string; symbolic: boolean }
  | { kind: 'import'; name: string };

interface DataItem {
  line: number;
  unit: Size;
  offset: number;
  /** Either literal bytes or an expression stored in `unit` bytes. */
  bytes?: number[];
  expr?: Expr;
  here: number;
}

interface EquDef {
  name: string;
  expr: Expr;
  line: number;
  section: 'text' | 'data';
  /** Data address at the definition, or index of the next code item. */
  anchor: number;
}

function sizeName(s: Size): string {
  return s === 1 ? '8-bit' : s === 2 ? '16-bit' : '32-bit';
}

function ptrName(s: Size): string {
  return s === 1 ? 'byte ptr' : s === 2 ? 'word ptr' : 'dword ptr';
}

function opDesc(o: RawOp): string {
  if (o.kind === 'reg') return o.reg;
  if (o.kind === 'mem') return o.size ? `${ptrName(o.size)} ${o.text.replace(/^(byte|word|dword)\s+(ptr\s+)?/i, '')}` : o.text;
  return o.text;
}

const SIZE_WORDS: Record<string, Size> = { byte: 1, word: 2, dword: 4 };

// ---------------------------------------------------------------------------
// The assembler

class Assembler {
  codeBase: number;
  dataBase: number;
  iatBase: number;
  importNames: Set<string>;
  lines: string[];
  section: 'text' | 'data' = 'text';
  scope = '';
  pending: string[] = [];
  code: PInstr[] = [];
  dataBytes: number[] = [];
  dataItems: DataItem[] = [];
  dataSymbols: DataSymbol[] = [];
  /** label -> where it was defined */
  labelDefs = new Map<string, { line: number; section: 'text' | 'data'; addr: number; codeIndex: number }>();
  equs = new Map<string, EquDef>();
  importsUsed: string[] = [];

  constructor(public source: string, opts: AssembleOptions) {
    this.codeBase = (opts.codeBase ?? DEFAULT_CODE_BASE) >>> 0;
    this.dataBase = (opts.dataBase ?? DEFAULT_DATA_BASE) >>> 0;
    this.iatBase = (opts.iatBase ?? this.dataBase - 0x1000) >>> 0;
    const imp = opts.imports;
    this.importNames = new Set(Array.isArray(imp) ? imp : imp ? Object.keys(imp) : []);
    this.lines = source.split('\n');
  }

  qualify = (name: string): string => {
    if (name.startsWith('..@')) return name;
    if (name.startsWith('.') && this.scope) return this.scope + name;
    return name;
  };

  defineLabel(raw: string, line: number): void {
    if (isRegName(raw.toLowerCase())) throw new AsmError(line, `'${raw}' is a register name and cannot be used as a label`);
    if (MNEMONIC_SET.has(raw.toLowerCase()) && !raw.startsWith('.')) {
      // allowed by nasm for some names, but confusing; reject the most common ones
      if (['mov', 'add', 'sub', 'push', 'pop', 'call', 'ret', 'jmp'].includes(raw.toLowerCase()))
        throw new AsmError(line, `'${raw}' is an instruction name and cannot be used as a label`);
    }
    const name = this.qualify(raw);
    if (!raw.startsWith('.')) this.scope = raw;
    const prev = this.labelDefs.get(name) ?? (this.equs.has(name) ? { line: (this.equs.get(name) as EquDef).line } : undefined);
    if (prev) throw new AsmError(line, `label '${raw}' is defined twice (first on line ${prev.line})`);
    if (this.section === 'text') {
      this.labelDefs.set(name, { line, section: 'text', addr: 0, codeIndex: this.code.length });
      this.pending.push(name);
    } else {
      this.labelDefs.set(name, { line, section: 'data', addr: this.dataBase + this.dataBytes.length, codeIndex: -1 });
    }
  }

  run(): Program {
    this.lines.forEach((text, i) => this.parseLine(text, i + 1));
    // labels at the very end of the code refer to codeEnd
    this.checkSymbols();
    return this.layout();
  }

  // ----- line parsing

  parseLine(rawLine: string, line: number): void {
    const text = stripComment(rawLine);
    let toks = lex(text, line);
    if (toks.length === 0) return;

    // label:
    if (toks.length >= 2 && toks[0].t === 'id' && toks[1].t === 'p' && toks[1].v === ':') {
      const after = toks[2];
      if (after && after.t === 'id' && after.v.toLowerCase() === 'equ') {
        this.parseEqu(toks[0].v, toks.slice(3), line);
        return;
      }
      this.defineLabel(toks[0].v, line);
      toks = toks.slice(2);
      if (toks.length === 0) return;
    }

    const first = toks[0];
    if (first.t !== 'id') throw new AsmError(line, `expected an instruction but found '${first.v}'`);
    const word = first.v.toLowerCase();

    // directives
    if (word === 'section' || word === 'segment') {
      const nameTok = toks[1];
      const name = nameTok ? text.slice(nameTok.s).trim().split(/\s+/)[0].toLowerCase() : '';
      if (['.text', '.code', 'text', 'code'].includes(name)) this.section = 'text';
      else if (['.data', '.bss', '.rdata', '.rodata', 'data', 'bss'].includes(name)) this.section = 'data';
      else throw new AsmError(line, `unknown section '${name}' (use section .text or section .data)`);
      return;
    }
    if (['bits', 'global', 'extern', 'org', 'cpu', 'default', 'use32'].includes(word)) {
      if (word === 'bits' && toks[1] && toks[1].n !== 32) throw new AsmError(line, 'only 32-bit code is supported (bits 32)');
      return;
    }
    if (word === '.code' || word === '.text') {
      this.section = 'text';
      return;
    }
    if (word === '.data') {
      this.section = 'data';
      return;
    }

    // `name db ...` / `name equ ...` (label without colon)
    if (toks.length >= 2 && toks[1].t === 'id') {
      const w2 = toks[1].v.toLowerCase();
      if (w2 === 'equ') {
        this.parseEqu(first.v, toks.slice(2), line);
        return;
      }
      if (['db', 'dw', 'dd', 'times', 'resb', 'resw', 'resd'].includes(w2) && !MNEMONIC_SET.has(word)) {
        this.defineLabel(first.v, line);
        toks = toks.slice(1);
      }
    }

    const w = toks[0].v.toLowerCase();
    if (['db', 'dw', 'dd', 'times', 'resb', 'resw', 'resd', 'align'].includes(w)) {
      if (this.section !== 'data') {
        const isDataTimes = w !== 'times' || toks.some((t) => t.t === 'id' && ['db', 'dw', 'dd', 'resb', 'resw', 'resd'].includes(t.v.toLowerCase()));
        if (!isDataTimes) throw new AsmError(line, 'times only repeats data (like: buf times 16 db 0 under section .data); write the instructions out instead');
        throw new AsmError(line, `data directive '${w}' must be under section .data (put your data after the code)`);
      }
      this.parseData(toks, line);
      return;
    }
    if (w === 'equ') throw new AsmError(line, 'equ needs a name before it, like: SIZE equ 10');

    if (this.section !== 'text')
      throw new AsmError(line, `instruction '${w}' is under section .data; put code under section .text (before the data)`);
    this.parseInstr(toks, text, line);
  }

  parseEqu(name: string, toks: Tok[], line: number): void {
    if (toks.length === 0) throw new AsmError(line, `equ needs a value, like: ${name} equ 10`);
    if (isRegName(name.toLowerCase())) throw new AsmError(line, `'${name}' is a register name and cannot be a constant`);
    const qn = this.qualify(name);
    const prev = this.labelDefs.get(qn) ?? this.equs.get(qn);
    if (prev) throw new AsmError(line, `'${name}' is defined twice (first on line ${prev.line})`);
    const p = new ExprParser(toks, line, this.qualify, false);
    const expr = p.parse();
    if (!p.done()) throw new AsmError(line, `unexpected '${(p.peek() as Tok).v}' after the equ value`);
    this.equs.set(qn, {
      name: qn,
      expr,
      line,
      section: this.section,
      anchor: this.section === 'data' ? this.dataBase + this.dataBytes.length : this.code.length,
    });
  }

  /** Evaluate an expression that must be known now (times counts, resb sizes). */
  evalNow(e: Expr, line: number): number {
    return evalExpr(e, {
      line,
      here: this.dataBase + this.dataBytes.length,
      start: this.dataBase,
      lookup: (name) => {
        const l = this.labelDefs.get(name);
        if (l && l.section === 'data') return l.addr;
        const q = this.equs.get(name);
        if (q) return this.evalNow(q.expr, line);
        throw new AsmError(line, `this count must be a number known at this point ('${name}' is not)`);
      },
    });
  }

  parseData(toks: Tok[], line: number): void {
    let count = 1;
    let i = 0;
    const word0 = toks[0].v.toLowerCase();
    if (word0 === 'align') {
      const p = new ExprParser(toks.slice(1), line, this.qualify, false);
      const n = this.evalNow(p.parse(), line);
      if (!(n > 0 && (n & (n - 1)) === 0)) throw new AsmError(line, 'align needs a power of two, like align 4');
      while (this.dataBytes.length % n !== 0) this.dataBytes.push(0);
      return;
    }
    if (word0 === 'times') {
      // times <count> db ...
      let j = 1;
      while (j < toks.length && !(toks[j].t === 'id' && ['db', 'dw', 'dd', 'resb', 'resw', 'resd'].includes(toks[j].v.toLowerCase()))) j++;
      if (j >= toks.length) throw new AsmError(line, 'times needs a count and a data directive, like: times 16 db 0');
      const p = new ExprParser(toks.slice(1, j), line, this.qualify, false);
      count = this.evalNow(p.parse(), line);
      if (!p.done()) throw new AsmError(line, 'bad times count');
      if (!Number.isInteger(count) || count < 0 || count > 0x100000) throw new AsmError(line, `times count ${count} is not valid`);
      i = j;
    }
    const dir = toks[i].v.toLowerCase();
    const unit: Size = dir.endsWith('b') ? 1 : dir.endsWith('w') ? 2 : 4;
    const startOffset = this.dataBytes.length;
    const rest = toks.slice(i + 1);
    if (dir.startsWith('res')) {
      const p = new ExprParser(rest, line, this.qualify, false);
      const n = this.evalNow(p.parse(), line);
      if (!Number.isInteger(n) || n < 0 || n > 0x100000) throw new AsmError(line, `bad ${dir} size`);
      for (let k = 0; k < count * n * unit; k++) this.dataBytes.push(0);
      this.recordDataSymbol(unit, startOffset, line);
      return;
    }
    if (rest.length === 0) throw new AsmError(line, `${dir} needs at least one value, like: ${dir} 0`);
    // split by commas
    const items: Tok[][] = [[]];
    for (const t of rest) {
      if (t.t === 'p' && t.v === ',') items.push([]);
      else items[items.length - 1].push(t);
    }
    for (let rep = 0; rep < count; rep++) {
      for (const it of items) {
        if (it.length === 0) throw new AsmError(line, `empty value in ${dir} list (two commas in a row?)`);
        if (it.length === 1 && it[0].t === 'str') {
          const s = it[0].v;
          if (s.length === 0) continue;
          const b: number[] = [];
          for (let k = 0; k < s.length; k++) {
            const code = s.charCodeAt(k);
            if (code > 255) throw new AsmError(line, `character '${s[k]}' is not a single byte (use plain ASCII)`);
            b.push(code);
          }
          while (b.length % unit !== 0) b.push(0);
          this.dataItems.push({ line, unit: 1, offset: this.dataBytes.length, bytes: b, here: this.dataBase + this.dataBytes.length });
          this.dataBytes.push(...b);
          continue;
        }
        if (it.length === 1 && it[0].t === 'p' && it[0].v === '?') {
          for (let k = 0; k < unit; k++) this.dataBytes.push(0);
          continue;
        }
        const p = new ExprParser(it, line, this.qualify, false);
        const expr = p.parse();
        if (!p.done()) throw new AsmError(line, `unexpected '${(p.peek() as Tok).v}' in ${dir} list (separate values with commas)`);
        this.dataItems.push({ line, unit, offset: this.dataBytes.length, expr, here: this.dataBase + this.dataBytes.length });
        for (let k = 0; k < unit; k++) this.dataBytes.push(0);
      }
    }
    this.recordDataSymbol(unit, startOffset, line);
  }

  recordDataSymbol(unit: Size, startOffset: number, line: number): void {
    // attach to the label defined on this line, if any
    for (const [name, d] of this.labelDefs) {
      if (d.line === line && d.section === 'data') {
        this.dataSymbols.push({ name, addr: d.addr, unit, length: this.dataBytes.length - startOffset, line });
      }
    }
  }

  // ----- operands

  splitOperands(toks: Tok[]): Tok[][] {
    const out: Tok[][] = [];
    let cur: Tok[] = [];
    let depth = 0;
    for (const t of toks) {
      if (t.t === 'p' && (t.v === '[' || t.v === '(')) depth++;
      if (t.t === 'p' && (t.v === ']' || t.v === ')')) depth--;
      if (t.t === 'p' && t.v === ',' && depth === 0) {
        out.push(cur);
        cur = [];
      } else cur.push(t);
    }
    out.push(cur);
    return out;
  }

  parseOperand(toks: Tok[], text: string, line: number): RawOp {
    if (toks.length === 0) throw new AsmError(line, 'missing operand (two commas in a row, or a comma at the end?)');
    const fullText = text.slice(toks[0].s, toks[toks.length - 1].e).trim();
    let i = 0;
    let size: Size | undefined;
    let hint: 'short' | 'near' | undefined;
    for (;;) {
      const t = toks[i];
      if (!t || t.t !== 'id') break;
      const low = t.v.toLowerCase();
      if (low in SIZE_WORDS && toks.length > i + 1) {
        size = SIZE_WORDS[low];
        i++;
        if (toks[i] && toks[i].t === 'id' && toks[i].v.toLowerCase() === 'ptr') i++;
        continue;
      }
      if ((low === 'short' || low === 'near') && toks.length > i + 1) {
        hint = low;
        i++;
        continue;
      }
      if ((low === 'offset' || low === 'strict') && toks.length > i + 1) {
        i++;
        continue;
      }
      if (low === 'qword' || low === 'tword' || low === 'oword') throw new AsmError(line, `${low} operands are not supported (only byte, word and dword)`);
      break;
    }
    const rest = toks.slice(i);
    if (rest.length === 0) throw new AsmError(line, `missing operand after '${fullText}'`);
    // segment override like fs:[0x30]
    if (rest.length >= 2 && rest[0].t === 'id' && rest[1].t === 'p' && rest[1].v === ':') {
      const sr = rest[0].v.toLowerCase();
      if (['cs', 'ds', 'es', 'fs', 'gs', 'ss'].includes(sr)) {
        if (sr === 'ds' && rest[2] && rest[2].v === '[') return this.parseOperand([...toks.slice(0, i), ...rest.slice(2)], text, line);
        throw new AsmError(line, `segment registers like ${sr}: are not supported here`);
      }
    }
    if (rest[0].t === 'p' && rest[0].v === '[') {
      const last = rest[rest.length - 1];
      if (!(last.t === 'p' && last.v === ']')) {
        const close = rest.findIndex((t) => t.t === 'p' && t.v === ']');
        if (close < 0) throw new AsmError(line, "missing ']' at the end of the memory operand");
        throw new AsmError(line, `unexpected '${rest[close + 1].v}' after ']'`);
      }
      const inner = rest.slice(1, -1);
      if (inner.length === 0) throw new AsmError(line, 'empty [ ]: put an address or register inside, like [ebx]');
      return this.parseMem(inner, text, line, size, fullText);
    }
    if (rest.length === 1 && rest[0].t === 'id') {
      const low = rest[0].v.toLowerCase();
      if (isRegName(low)) {
        const r = REGS[low];
        if (size && size !== r.size) throw new AsmError(line, `${ptrName(size).split(' ')[0]} does not match register ${low} (${sizeName(r.size)})`);
        return { kind: 'reg', reg: low, size: r.size, text: low };
      }
      if (low === 'eip') throw new AsmError(line, 'eip is not writable or readable directly: use jmp, call and ret to change where the CPU runs');
      if (['cs', 'ds', 'es', 'fs', 'gs', 'ss'].includes(low)) throw new AsmError(line, `segment registers like ${low} are not supported here`);
      if (low.startsWith('r') && /^r(ax|bx|cx|dx|si|di|sp|bp|[0-9]+[dwb]?)$/.test(low))
        throw new AsmError(line, `${low} is a 64-bit register; this simulator runs 32-bit code (use e${low.slice(1)})`);
      if (/^(xmm|ymm|st|mm)[0-9]*$/.test(low)) throw new AsmError(line, `${low} (FPU/SSE) is not supported`);
    }
    const p = new ExprParser(rest, line, this.qualify, true);
    const expr = p.parse();
    if (!p.done()) throw new AsmError(line, `unexpected '${(p.peek() as Tok).v}' in operand '${fullText}'`);
    if (exprHasRegs(expr)) throw new AsmError(line, `'${fullText}' mixes a register into a number; to use memory put it in [ ], like [${text.slice(rest[0].s, rest[rest.length - 1].e).trim()}]`);
    return { kind: 'imm', expr, size, text: text.slice(rest[0].s, rest[rest.length - 1].e).trim(), hint };
  }

  parseMem(inner: Tok[], text: string, line: number, size: Size | undefined, fullText: string): RawOp {
    const p = new ExprParser(inner, line, this.qualify, true);
    const e = p.parse();
    if (!p.done()) throw new AsmError(line, `unexpected '${(p.peek() as Tok).v}' inside [ ]`);
    // linearise: registers with coefficients + constant remainder
    const regs = new Map<Reg32, number>();
    const consts: { sign: number; e: Expr }[] = [];
    const walk = (x: Expr, sign: number): void => {
      if (x.k === 'reg') {
        const r = REGS[x.reg];
        if (r.size !== 4) throw new AsmError(line, `use 32-bit registers inside [ ] (like [e${x.reg.length === 2 && x.reg[1] !== 'l' && x.reg[1] !== 'h' ? x.reg : x.reg[0] + 'x'}]), not ${x.reg}`);
        regs.set(x.reg as Reg32, (regs.get(x.reg as Reg32) ?? 0) + sign);
        return;
      }
      if (x.k === 'bin' && (x.op === '+' || x.op === '-')) {
        walk(x.a, sign);
        walk(x.b, x.op === '-' ? -sign : sign);
        return;
      }
      if (x.k === 'un' && (x.op === '-' || x.op === '+') && exprHasRegs(x.a)) {
        walk(x.a, x.op === '-' ? -sign : sign);
        return;
      }
      if (x.k === 'bin' && x.op === '*' && exprHasRegs(x)) {
        const regSide = exprHasRegs(x.a) ? x.a : x.b;
        const numSide = regSide === x.a ? x.b : x.a;
        if (exprHasRegs(numSide)) throw new AsmError(line, 'two registers cannot be multiplied in an address');
        if (regSide.k !== 'reg') throw new AsmError(line, 'a scale must multiply a single register, like [ebx+ecx*4]');
        if (exprIsSymbolic(numSide) && !(numSide.k === 'sym' && this.equs.has(numSide.name)))
          throw new AsmError(line, 'the scale must be a number: 1, 2, 4 or 8');
        const k = evalExpr(numSide, { line, here: 0, start: 0, lookup: (n) => this.evalConstNow(n, line) });
        const r = REGS[regSide.reg];
        if (r.size !== 4) throw new AsmError(line, `use 32-bit registers inside [ ], not ${regSide.reg}`);
        regs.set(regSide.reg as Reg32, (regs.get(regSide.reg as Reg32) ?? 0) + sign * k);
        return;
      }
      if (exprHasRegs(x)) throw new AsmError(line, 'an address can only add registers, multiply one by 1, 2, 4 or 8, and add a number');
      consts.push({ sign, e: x });
    };
    walk(e, 1);
    const entries = [...regs.entries()].filter(([, k]) => k !== 0);
    for (const [r, k] of entries) if (k < 0) throw new AsmError(line, `a register cannot be subtracted in an address (-${r})`);
    let base: Reg32 | undefined;
    let index: Reg32 | undefined;
    let scale: 1 | 2 | 4 | 8 = 1;
    if (entries.length > 2) throw new AsmError(line, 'an address can use at most two registers, like [ebx+esi*4+8]');
    if (entries.length === 1) {
      const [r, k] = entries[0];
      if (k === 1) base = r;
      else if (k === 2 || k === 4 || k === 8) {
        index = r;
        scale = k;
      } else if (k === 3 || k === 5 || k === 9) {
        base = r;
        index = r;
        scale = (k - 1) as 2 | 4 | 8;
      } else throw new AsmError(line, `scale ${k} is not allowed: use 1, 2, 4 or 8`);
    } else if (entries.length === 2) {
      const [[r1, k1], [r2, k2]] = entries;
      if (k1 === 1) {
        base = r1;
        index = r2;
        scale = k2 as 1 | 2 | 4 | 8;
      } else if (k2 === 1) {
        base = r2;
        index = r1;
        scale = k1 as 1 | 2 | 4 | 8;
      } else throw new AsmError(line, 'only one register in an address can have a scale');
      if (![1, 2, 4, 8].includes(scale)) throw new AsmError(line, `scale ${scale} is not allowed: use 1, 2, 4 or 8`);
    }
    if (index === 'esp' && scale !== 1) throw new AsmError(line, 'esp cannot be scaled (it cannot be an index register)');
    if (index === 'esp' && base === 'esp') throw new AsmError(line, 'esp cannot be used twice in an address');
    let disp: Expr | null = null;
    for (const c of consts) {
      const term: Expr = c.sign < 0 ? { k: 'un', op: '-', a: c.e } : c.e;
      disp = disp ? { k: 'bin', op: '+', a: disp, b: term } : term;
    }
    // display text for the displacement
    let dispText: string | undefined;
    if (disp && exprIsSymbolic(disp)) dispText = this.exprText(inner, text);
    return { kind: 'mem', size, base, index, scale, disp, dispText, text: fullText };
  }

  /** Source text of the non-register part of an address, e.g. "nums" or "msg+2". */
  exprText(inner: Tok[], text: string): string {
    // remove register terms from the token list for display
    const parts: string[] = [];
    let sign = '+';
    let cur: Tok[] = [];
    const flush = (): void => {
      if (cur.length === 0) return;
      const hasReg = cur.some((t) => t.t === 'id' && isRegName(t.v.toLowerCase()));
      if (!hasReg) {
        const s = text.slice(cur[0].s, cur[cur.length - 1].e).replace(/\s+/g, '');
        parts.push(parts.length === 0 && sign === '+' ? s : sign + s);
      }
      cur = [];
    };
    let depth = 0;
    for (const t of inner) {
      if (t.t === 'p' && t.v === '(') depth++;
      if (t.t === 'p' && t.v === ')') depth--;
      if (depth === 0 && t.t === 'p' && (t.v === '+' || t.v === '-') && cur.length > 0) {
        flush();
        sign = t.v;
        continue;
      }
      if (depth === 0 && t.t === 'p' && (t.v === '+' || t.v === '-') && cur.length === 0) {
        sign = sign === t.v ? '+' : '-';
        continue;
      }
      cur.push(t);
    }
    flush();
    let s = parts.join('');
    if (s.startsWith('+')) s = s.slice(1);
    return s;
  }

  evalConstNow(name: string, line: number): number {
    const q = this.equs.get(name);
    if (!q) throw new AsmError(line, `'${name}' is not a constant`);
    return evalExpr(q.expr, { line, here: 0, start: 0, lookup: (n) => this.evalConstNow(n, line) });
  }

  parseInstr(toks: Tok[], text: string, line: number): void {
    const mnTok = toks[0];
    let mn = mnTok.v.toLowerCase();
    if (!MNEMONIC_SET.has(mn)) {
      if (['movs', 'movsb', 'movsd', 'movsw', 'stosb', 'stosd', 'lodsb', 'lodsd', 'scasb', 'cmpsb', 'rep', 'repe', 'repne', 'repz', 'repnz'].includes(mn))
        throw new AsmError(line, `string instruction '${mn}' is not supported in this simulator`);
      if (['syscall', 'sysenter', 'cpuid', 'rdtsc', 'pushad', 'popad', 'pushfd', 'popfd', 'pusha', 'popa', 'pushf', 'popf', 'enter', 'bswap', 'bt', 'bsf', 'bsr', 'cmovz', 'cmove', 'cmovne', 'cmovnz'].includes(mn))
        throw new AsmError(line, `instruction '${mn}' is not supported in this simulator`);
      const s = suggest(mn, MNEMONICS, mn.length > 4 ? 2 : 1);
      throw new AsmError(line, `unknown instruction '${mnTok.v}'${s ? ` (did you mean '${s}'?)` : ''}`);
    }
    if (mn === 'retn') mn = 'ret';
    const opToks = toks.slice(1);
    const raw = opToks.length === 0 ? [] : this.splitOperands(opToks).map((t) => this.parseOperand(t, text, line));
    const labels = this.pending;
    this.pending = [];
    const pi = this.analyze(mn, raw, line);
    pi.labels = labels;
    this.code.push(pi);
  }

  // ----- operand analysis

  analyze(mn: string, ops: RawOp[], line: number): PInstr {
    const err = (m: string): never => {
      throw new AsmError(line, m);
    };
    const need = (n: number): void => {
      if (ops.length !== n) {
        const words = ['no operands', 'one operand', 'two operands', 'three operands'];
        if (n === 0) err(`${mn} takes no operands`);
        err(`${mn} needs ${words[n]}${ops.length > n ? ` (found ${ops.length})` : ''}`);
      }
    };
    const mk = (op: string, opSize: 0 | Size, pops: POp[], extra: Partial<PInstr> = {}): PInstr => ({
      line, mnemonic: mn, op, opSize, ops: pops, labels: [], ...extra,
    });
    const regOf = (o: RawOp): POp => {
      if (o.kind !== 'reg') throw new AsmError(line, 'internal');
      return { kind: 'reg', reg: o.reg, size: o.size };
    };
    const memOf = (o: RawOp, size: Size): POp => {
      if (o.kind !== 'mem') throw new AsmError(line, 'internal');
      return { kind: 'mem', size, base: o.base, index: o.index, scale: o.scale, disp: o.disp, dispText: o.dispText };
    };
    const immOf = (o: RawOp, size: Size, signedOk = true): POp => {
      if (o.kind !== 'imm') throw new AsmError(line, 'internal');
      return { kind: 'imm', expr: o.expr, size, text: o.text, symbolic: exprIsSymbolic(o.expr), signedOk };
    };
    const rm = (o: RawOp, size: Size): POp => (o.kind === 'reg' ? regOf(o) : memOf(o, size));
    const unknownSize = (): never =>
      err('size of memory operand unknown, add dword ptr (or byte ptr / word ptr) before the [ ]');
    const mismatch = (a: RawOp, sa: Size, b: RawOp, sb: Size): never =>
      err(`operand sizes do not match: ${opDesc(a)} is ${sizeName(sa)} but ${opDesc(b)} is ${sizeName(sb)}`);
    const checkImmFirst = (o: RawOp): void => {
      if (o.kind === 'imm' && o.expr.k === 'sym' && !this.labelDefs.has(o.expr.name) && !this.equs.has(o.expr.name)) {
        const r = looksLikeRegister(o.expr.raw);
        if (r) err(`unknown register '${o.expr.raw}' (did you mean '${r}'?)`);
      }
      if (o.kind === 'imm') err(`the first operand of ${mn} cannot be a number or label (it is where the result goes)`);
    };

    // two-operand data instructions sharing size rules
    const twoOp = (allowImm: boolean): { size: Size; a: RawOp; b: RawOp } => {
      need(2);
      const [a, b] = ops;
      checkImmFirst(a);
      if (a.kind === 'mem' && b.kind === 'mem') err('both operands cannot be memory: load one into a register first');
      if (b.kind === 'imm' && !allowImm) err(`${mn} cannot use a number as its second operand`);
        const sa = a.kind === 'reg' ? a.size : a.kind === 'mem' ? a.size : undefined;
      const sb = b.kind === 'reg' ? b.size : b.kind === 'mem' ? b.size : b.size;
      if (sa && sb && sa !== sb) mismatch(a, sa, b, sb);
      const size = sa ?? sb;
      if (!size) unknownSize();
      return { size: size as Size, a, b };
    };

    if (ALU.includes(mn) || mn === 'mov' || mn === 'test') {
      const { size, a, b } = twoOp(true);
      const pa = rm(a, size);
      const pb = b.kind === 'imm' ? immOf(b, size) : rm(b, size);
      return mk(mn, size, [pa, pb]);
    }
    if (mn === 'xchg') {
      const { size, a, b } = twoOp(false);
      return mk('xchg', size, [rm(a, size), rm(b, size)]);
    }
    if (mn === 'movzx' || mn === 'movsx') {
      need(2);
      const [a, b] = ops;
      if (a.kind !== 'reg' || a.size === 1) err(`the first operand of ${mn} must be a 16-bit or 32-bit register`);
      if (b.kind === 'imm') err(`${mn} needs a register or memory source, not a number (use mov for numbers)`);
      const sb = b.kind === 'reg' ? b.size : b.kind === 'mem' ? b.size : undefined;
      if (!sb) err(`size of memory operand unknown, add byte ptr or word ptr (${mn} reads a smaller value)`);
      const da = (a as { size: Size }).size;
      if ((sb as Size) >= da) err(`${mn} needs a smaller source: ${opDesc(b)} is ${sizeName(sb as Size)} like ${opDesc(a)} (use mov instead)`);
      return mk(mn, da, [regOf(a), rm(b, sb as Size)]);
    }
    if (mn === 'lea') {
      need(2);
      const [a, b] = ops;
      if (a.kind !== 'reg' || a.size === 1) err('the first operand of lea must be a 16-bit or 32-bit register');
      if (b.kind !== 'mem') err('lea needs a memory operand like [ebx+4] as its second operand');
      const s = (a as { size: Size }).size;
      return mk('lea', s, [regOf(a), memOf(b, s)]);
    }
    if (UNARY.includes(mn)) {
      need(1);
      const [a] = ops;
      if (a.kind === 'imm') err(`${mn} needs a register or memory operand, not a number`);
      const s = a.kind === 'reg' ? a.size : a.size;
      if (!s) unknownSize();
      return mk(mn, s as Size, [rm(a, s as Size)]);
    }
    if (mn === 'imul') {
      if (ops.length === 1) {
        const [a] = ops;
        if (a.kind === 'imm') err('imul with one operand needs a register or memory operand');
        const s = a.kind === 'reg' ? a.size : a.size;
        if (!s) unknownSize();
        return mk('imul', s as Size, [rm(a, s as Size)]);
      }
      if (ops.length !== 2 && ops.length !== 3) err('imul needs one, two or three operands');
      const [a, b, c] = ops;
      if (a.kind !== 'reg' || a.size === 1) err('the first operand of imul (2 or 3 operands) must be a 16-bit or 32-bit register');
      const s = (a as { size: Size }).size;
      if (ops.length === 2) {
        if (b.kind === 'imm') return mk('imul', s, [regOf(a), immOf(b, s)]);
        const sb = b.kind === 'reg' ? b.size : b.size ?? s;
        if (sb !== s) mismatch(a, s, b, sb);
        return mk('imul', s, [regOf(a), rm(b, s)]);
      }
      if (b.kind === 'imm') err('the second operand of 3-operand imul must be a register or memory');
      if (c.kind !== 'imm') err('the third operand of imul must be a number');
      const sb = b.kind === 'reg' ? b.size : b.size ?? s;
      if (sb !== s) mismatch(a, s, b, sb);
      return mk('imul', s, [regOf(a), rm(b, s), immOf(c, s)]);
    }
    if (SHIFTS.includes(mn)) {
      need(2);
      const [a, b] = ops;
      checkImmFirst(a);
      const s = a.kind === 'reg' ? a.size : a.size;
      if (!s) unknownSize();
      if (b.kind === 'reg') {
        if (b.reg !== 'cl') err(`${mn} can shift by a number or by cl only (not ${b.reg})`);
        return mk(mn === 'sal' ? 'shl' : mn, s as Size, [rm(a, s as Size), regOf(b)]);
      }
      if (b.kind === 'mem') err(`${mn} can shift by a number or by cl only`);
      return mk(mn === 'sal' ? 'shl' : mn, s as Size, [rm(a, s as Size), immOf(b, 1, false)]);
    }
    if (mn === 'push' || mn === 'pop') {
      need(1);
      const [a] = ops;
      if (a.kind === 'reg') {
        if (a.size === 1) err(`${mn} cannot use an 8-bit register (${a.reg}); use a 32-bit register like ${'e' + a.reg[0] + 'x'}`);
        return mk(mn, a.size, [regOf(a)]);
      }
      if (a.kind === 'imm') {
        if (mn === 'pop') err('pop needs a register or memory operand to store the value');
        const s = a.size ?? 4;
        if (s === 1) err('push cannot push a single byte; it pushes a dword (or a word)');
        return mk('push', s, [immOf(a, s)]);
      }
      const s = a.size ?? 4;
      if (s === 1) err(`${mn} cannot use a byte in memory; use dword ptr`);
      return mk(mn, s, [memOf(a, s)]);
    }
    if (mn === 'call' || mn === 'jmp') {
      need(1);
      const [a] = ops;
      if (a.kind === 'reg') {
        if (a.size !== 4) err(`${mn} needs a 32-bit register (like eax), not ${a.reg}`);
        return mk(mn, 4, [regOf(a)]);
      }
      if (a.kind === 'mem') {
        if (a.size && a.size !== 4) err(`${mn} through memory needs dword ptr`);
        return mk(mn, 4, [memOf(a, 4)]);
      }
      if (a.expr.k === 'sym' && !this.labelDefs.has(a.expr.name) && !this.equs.has(a.expr.name) && this.importNames.has(a.expr.raw)) {
        if (!this.importsUsed.includes(a.expr.raw)) this.importsUsed.push(a.expr.raw);
        return mk(mn, 0, [{ kind: 'import', name: a.expr.raw }]);
      }
      if (mn === 'call' && a.hint === 'short') err('call cannot be short');
      return mk(mn, 0, [{ kind: 'target', expr: a.expr, text: a.text, symbolic: exprIsSymbolic(a.expr) }], { jumpHint: a.hint });
    }
    if (mn === 'loop' || mn === 'jecxz' || (mn.startsWith('j') && mn.slice(1) in CC_ALIASES)) {
      need(1);
      const [a] = ops;
      if (a.kind !== 'imm') err(`${mn} needs a label to jump to`);
      const im = a as Extract<RawOp, { kind: 'imm' }>;
      const t: POp = { kind: 'target', expr: im.expr, text: im.text, symbolic: exprIsSymbolic(im.expr) };
      if (mn === 'loop' || mn === 'jecxz') return mk(mn, 0, [t]);
      return mk('jcc', 0, [t], { cc: CC_ALIASES[mn.slice(1)], jumpHint: im.hint });
    }
    if (mn.startsWith('set') && mn.slice(3) in CC_ALIASES) {
      need(1);
      const [a] = ops;
      if (a.kind === 'imm') err(`${mn} needs an 8-bit register or byte in memory`);
      const s = a.kind === 'reg' ? a.size : a.size ?? 1;
      if (s !== 1) err(`${mn} writes a single byte: use an 8-bit register like al, or byte ptr`);
      return mk('setcc', 1, [rm(a, 1)], { cc: CC_ALIASES[mn.slice(3)] });
    }
    if (mn === 'ret') {
      if (ops.length === 0) return mk('ret', 0, []);
      need(1);
      if (ops[0].kind !== 'imm') err('ret can only take a number (bytes to remove from the stack), like ret 8');
      return mk('ret', 0, [immOf(ops[0], 2, false)]);
    }
    if (mn === 'int') {
      need(1);
      const a = ops[0];
      if (a.kind !== 'imm') err('int needs a number');
      const v = evalExpr((a as { expr: Expr }).expr, { line, here: 0, start: 0, lookup: (n) => this.evalConstNow(n, line) });
      if (v !== 3) err(`int ${v} is not supported (there is no operating system in this simulator); use hlt to stop`);
      return mk('int', 0, [immOf(a, 1, false)]);
    }
    if (mn in NOARG) {
      need(0);
      return mk(NOARG[mn], 0, []);
    }
    return err(`unknown instruction '${mn}'`);
  }

  // ----- symbols

  checkSymbols(): void {
    const isKnown = (n: string): boolean => this.labelDefs.has(n) || this.equs.has(n);
    const check = (e: Expr | null, line: number, regLike: boolean): void => {
      if (!e) return;
      for (const s of exprSymbols(e)) {
        if (isKnown(s.name)) continue;
        if (this.importNames.has(s.raw)) throw new AsmError(line, `'${s.raw}' is a simulated API function; it can only be used as call ${s.raw}`);
        const r = regLike ? looksLikeRegister(s.raw) : undefined;
        if (r) throw new AsmError(line, `unknown register '${s.raw}' (did you mean '${r}'?)`);
        throw new AsmError(line, `unknown label '${s.raw}'`);
      }
    };
    for (const pi of this.code) {
      for (const o of pi.ops) {
        if (o.kind === 'imm') check(o.expr, pi.line, true);
        else if (o.kind === 'mem') check(o.disp, pi.line, true);
        else if (o.kind === 'target') {
          check(o.expr, pi.line, false);
          if (o.expr.k === 'sym') {
            const d = this.labelDefs.get(o.expr.name);
            if (d && d.section === 'data') throw new AsmError(pi.line, `cannot ${pi.mnemonic} to '${o.expr.raw}': it is a data label, not code`);
          }
        }
      }
    }
    for (const d of this.dataItems) check(d.expr ?? null, d.line, false);
    for (const q of this.equs.values()) check(q.expr, q.line, false);
  }

  // ----- layout

  layout(): Program {
    const n = this.code.length;
    // nasm uses the near form for jumps to a plain number (an absolute address)
    const longJ: boolean[] = this.code.map(
      (c) => c.jumpHint === 'near' || (c.jumpHint !== 'short' && (c.op === 'jmp' || c.op === 'jcc') && c.ops[0].kind === 'target' && !c.ops[0].symbolic),
    );
    let addrs: number[] = new Array(n + 1).fill(this.codeBase);
    let sizes: number[] = new Array(n).fill(0);
    const importSlot = (name: string): number => this.iatBase + 4 * this.importsUsed.indexOf(name);

    const makeEnv = (cur: number[], line: number, here: number): EvalEnv => {
      const visiting = new Set<string>();
      const lookup = (name: string, ln: number): number => {
        const d = this.labelDefs.get(name);
        if (d) return d.section === 'data' ? d.addr : cur[d.codeIndex];
        const q = this.equs.get(name);
        if (q) {
          if (visiting.has(name)) throw new AsmError(q.line, `constant '${name}' refers to itself`);
          visiting.add(name);
          const v = evalExpr(q.expr, {
            line: q.line,
            here: q.section === 'data' ? q.anchor : cur[q.anchor],
            start: q.section === 'data' ? this.dataBase : this.codeBase,
            lookup,
          });
          visiting.delete(name);
          return v;
        }
        throw new AsmError(ln, `unknown label '${name}'`);
      };
      return { line, here, start: this.codeBase, lookup };
    };

    const resolve = (pi: PInstr, idx: number, cur: number[], final: boolean): Operand[] => {
      const env = makeEnv(cur, pi.line, cur[idx]);
      return pi.ops.map((o): Operand => {
        switch (o.kind) {
          case 'reg':
            return { kind: 'reg', reg: o.reg, size: o.size };
          case 'imm': {
            const v = evalExpr(o.expr, env);
            if (final) this.checkRange(v, o.size, pi, o.signedOk, o.text);
            const value = (v >>> 0) & (o.size === 4 ? 0xffffffff : o.size === 2 ? 0xffff : 0xff);
            const r: Operand = { kind: 'imm', value: value >>> 0, size: o.size };
            if (o.symbolic) r.symbol = o.text.replace(/\s+/g, '');
            return r;
          }
          case 'mem': {
            const v = o.disp ? evalExpr(o.disp, env) : 0;
            if (final && (v > 0xffffffff || v < -0x80000000)) throw new AsmError(pi.line, `address ${v} does not fit in 32 bits`);
            const m: MemOperand = { kind: 'mem', size: o.size, scale: o.scale, disp: v | 0 };
            if (o.base) m.base = o.base;
            if (o.index) m.index = o.index;
            if (o.dispText !== undefined) m.symbol = o.dispText;
            return m;
          }
          case 'target': {
            const v = evalExpr(o.expr, env);
            const r: Operand = { kind: 'target', addr: v >>> 0 };
            if (o.symbolic) r.label = o.text.replace(/\s+/g, '');
            return r;
          }
          case 'import':
            return { kind: 'import', name: o.name, slot: importSlot(o.name) };
        }
      });
    };

    const encodeAt = (pi: PInstr, ops: Operand[], addr: number, long: boolean, final: boolean): number[] => {
      try {
        if (!final && (pi.op === 'loop' || pi.op === 'jecxz')) return [0, 0];
        return encode(pi.op, pi.cc, pi.opSize, ops, addr, { longJump: long });
      } catch (e) {
        if (e instanceof EncodeError) throw new AsmError(pi.line, e.message);
        throw e;
      }
    };

    let converged = false;
    for (let pass = 0; pass < 40; pass++) {
      const next: number[] = new Array(n + 1);
      let a = this.codeBase;
      let changed = false;
      for (let i = 0; i < n; i++) {
        next[i] = a;
        const pi = this.code[i];
        // grow-only jump sizing, using the previous pass' addresses
        if (pass > 0 && (pi.op === 'jmp' || pi.op === 'jcc') && pi.ops[0].kind === 'target' && !longJ[i] && pi.jumpHint !== 'short') {
          const ops = resolve(pi, i, addrs, false);
          const t = (ops[0] as { addr: number }).addr;
          if (!relFits(addrs[i], branchSizes(pi.op).short, t)) {
            longJ[i] = true;
            changed = true;
          }
        }
        const ops = resolve(pi, i, addrs, false);
        const bytes = encodeAt(pi, ops, a, longJ[i], false);
        if (sizes[i] !== bytes.length) changed = true;
        sizes[i] = bytes.length;
        a += bytes.length;
      }
      next[n] = a;
      for (let i = 0; i <= n; i++) if (next[i] !== addrs[i]) changed = true;
      addrs = next;
      if (!changed && pass > 0) {
        converged = true;
        break;
      }
    }
    if (!converged) throw new AsmError(1, 'internal: code layout did not settle');

    const codeEnd = addrs[n];
    // labels
    const labels = new Map<string, number>();
    for (const [name, d] of this.labelDefs) labels.set(name, d.section === 'data' ? d.addr : addrs[d.codeIndex]);

    // region checks
    const limit = this.importsUsed.length > 0 ? this.iatBase : this.dataBase;
    if (this.codeBase < this.dataBase && codeEnd > limit) {
      const bad = this.code.find((_, i) => addrs[i + 1] > limit) as PInstr;
      throw new AsmError(bad.line, `the code is too big: it runs into the ${this.importsUsed.length ? 'import table' : 'data section'} at 0x${limit.toString(16)}`);
    }

    // final encoding
    const instructions: Instr[] = [];
    const codeBytes: number[] = [];
    const lineToInstr = new Map<number, number>();
    const addrToInstr = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const pi = this.code[i];
      const ops = resolve(pi, i, addrs, true);
      if (pi.op === 'jmp' || pi.op === 'jcc') {
        if (pi.jumpHint === 'short' && ops[0].kind === 'target' && !relFits(addrs[i], 2, ops[0].addr))
          throw new AsmError(pi.line, 'short jump target is too far (more than 128 bytes away); remove "short"');
      }
      const bytes = encodeAt(pi, ops, addrs[i], longJ[i], true);
      if (bytes.length !== sizes[i]) throw new AsmError(pi.line, 'internal: instruction size changed in the final pass');
      const ins: Instr = {
        index: i,
        addr: addrs[i],
        size: bytes.length,
        bytes,
        mnemonic: pi.mnemonic,
        op: pi.op,
        opSize: pi.opSize,
        operands: ops,
        text: instrText(pi.mnemonic, ops, true),
        disasm: instrText(pi.mnemonic, ops, false),
        line: pi.line,
        labels: pi.labels,
      };
      if (pi.cc !== undefined) ins.cc = pi.cc;
      instructions.push(ins);
      codeBytes.push(...bytes);
      if (!lineToInstr.has(pi.line)) lineToInstr.set(pi.line, i);
      addrToInstr.set(addrs[i], i);
    }

    // data values
    const data = Uint8Array.from(this.dataBytes);
    for (const d of this.dataItems) {
      if (d.bytes) continue;
      const env = makeEnv(addrs, d.line, d.here);
      env.start = this.dataBase;
      const v = evalExpr(d.expr as Expr, env);
      const lim = d.unit === 1 ? 0xff : d.unit === 2 ? 0xffff : 0xffffffff;
      const neg = d.unit === 1 ? -0x80 : d.unit === 2 ? -0x8000 : -0x80000000;
      if (v > lim || v < neg) throw new AsmError(d.line, `value ${v} does not fit in ${d.unit === 1 ? 'a byte (db)' : d.unit === 2 ? 'a word (dw)' : 'a dword (dd)'}`);
      for (let k = 0; k < d.unit; k++) data[d.offset + k] = Math.floor((v >>> 0) / 2 ** (8 * k)) & 0xff;
    }
    if (data.length > 0 && this.dataBase < this.codeBase + 0x100000 && this.dataBase + data.length > 0x7fffffff)
      throw new AsmError(1, 'data section too big');

    const constants = new Map<string, number>();
    for (const q of this.equs.values()) {
      const env = makeEnv(addrs, q.line, q.section === 'data' ? q.anchor : addrs[q.anchor]);
      constants.set(q.name, env.lookup(q.name, q.line));
    }

    const imports: ImportSlot[] = this.importsUsed.map((name, i) => ({
      name,
      slot: this.iatBase + 4 * i,
      thunk: IMPORT_THUNK_BASE + IMPORT_THUNK_STRIDE * i,
    }));

    return {
      instructions,
      labels,
      constants,
      data,
      dataBase: this.dataBase,
      codeBase: this.codeBase,
      codeEnd,
      code: Uint8Array.from(codeBytes),
      lineToInstr,
      addrToInstr,
      dataSymbols: this.dataSymbols,
      imports,
      iatBase: this.iatBase,
      source: this.source,
    };
  }

  checkRange(v: number, size: Size, pi: PInstr, signedOk: boolean, text: string): void {
    const max = size === 1 ? 0xff : size === 2 ? 0xffff : 0xffffffff;
    const min = signedOk ? (size === 1 ? -0x80 : size === 2 ? -0x8000 : -0x80000000) : 0;
    if (!Number.isFinite(v) || v > max || v < min) {
      if (pi.op === 'ret') throw new AsmError(pi.line, `ret ${text}: the number must be between 0 and 65535`);
      if (['shl', 'shr', 'sar', 'rol', 'ror', 'rcl', 'rcr'].includes(pi.op))
        throw new AsmError(pi.line, `shift count ${text} must be between 0 and 255`);
      const regOp = pi.ops.find((o) => o.kind === 'reg') as { reg: string } | undefined;
      throw new AsmError(pi.line, `${text} does not fit in ${sizeName(size)}${regOp ? ` (${regOp.reg})` : ''}`);
    }
  }
}

/** Assemble Intel-syntax source into a Program. Throws AsmError on mistakes. */
export function assemble(source: string, opts: AssembleOptions = {}): Program {
  return new Assembler(source, opts).run();
}

