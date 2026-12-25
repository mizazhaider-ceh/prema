// ESM wrapper around the teaching C interpreter cvm.js. Only lines 1-2 and the last two lines were added; the rest is unchanged.
const __cvmRoot = {}; const module = undefined;
/* cvm.js: a small teaching C interpreter for the browser.
   It models a 32-bit x86 program: 4-byte int, long and pointers, little-endian
   memory, a stack that grows down with return address and saved EBP slots,
   a heap for malloc, and checks on every memory access so that mistakes such
   as out-of-bounds reads, NULL dereferences and use after free stop the
   program with an explanation instead of silently corrupting memory.
   Written for "C for reverse engineers" by MIHx01. */
(function (root) {
'use strict';

class CError extends Error {
  constructor(kind, line, msg) { super(msg); this.kind = kind; this.line = line; }
}
class ExitSignal { constructor(code) { this.code = code; } }
const cerr = (line, msg) => { throw new CError('compile', line, msg); };
const rerr = (line, msg) => { throw new CError('runtime', line, msg); };

/* ------------------------------------------------------------------ types */
let structId = 0;
const mkInt = (name, size, signed) => ({ k: 'int', name, size, align: size, signed });
const T = {
  char: mkInt('char', 1, true), schar: mkInt('signed char', 1, true), uchar: mkInt('unsigned char', 1, false),
  short: mkInt('short', 2, true), ushort: mkInt('unsigned short', 2, false),
  int: mkInt('int', 4, true), uint: mkInt('unsigned int', 4, false),
  long: mkInt('long', 4, true), ulong: mkInt('unsigned long', 4, false),
  llong: mkInt('long long', 8, true), ullong: mkInt('unsigned long long', 8, false),
  bool: Object.assign(mkInt('_Bool', 1, false), { isBool: true }),
  float: { k: 'float', name: 'float', size: 4, align: 4 },
  double: { k: 'float', name: 'double', size: 8, align: 8 },
  void: { k: 'void', name: 'void', size: 1, align: 1 },
};
const ptrTo = (to) => ({ k: 'ptr', to, size: 4, align: 4 });
const arrOf = (of, len) => ({ k: 'arr', of, len, size: len == null ? 0 : of.size * len, align: of.align });
const fnType = (ret, params, variadic) => ({ k: 'fn', ret, params, variadic, size: 1, align: 1 });
const constOf = (t) => (t.cnst ? t : Object.assign({}, t, { cnst: true }));
const unconst = (t) => { if (!t.cnst) return t; const c = Object.assign({}, t); delete c.cnst; return c; };
const isInt = (t) => t.k === 'int';
const isArith = (t) => t.k === 'int' || t.k === 'float';
const isPtr = (t) => t.k === 'ptr';
const isScalar = (t) => isArith(t) || isPtr(t);
const isAggr = (t) => t.k === 'arr' || t.k === 'struct';

function aT(t) { const n = typeName(t); return (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n; }
function typeName(t, inner) {
  inner = inner || '';
  const c = t.cnst ? 'const ' : '';
  switch (t.k) {
    case 'int': case 'float': case 'void': return (c + t.name + (inner ? ' ' + inner : '')).trim();
    case 'struct': return (c + (t.union ? 'union ' : 'struct ') + (t.tag || '(anonymous)') + (inner ? ' ' + inner : '')).trim();
    case 'ptr': {
      const s = '*' + (t.cnst ? 'const ' : '') + inner;
      return typeName(t.to, (t.to.k === 'arr' || t.to.k === 'fn') ? '(' + s.trim() + ')' : s.trim());
    }
    case 'arr': return typeName(t.of, inner + '[' + (t.len == null ? '' : t.len) + ']');
    case 'fn': return typeName(t.ret, inner + '(' + (t.params.length ? t.params.map((p) => typeName(p)).join(', ') + (t.variadic ? ', ...' : '') : 'void') + ')');
  }
  return '?';
}

/* ------------------------------------------------------------------ lexer */
const KW = new Set(('auto break case char const continue default do double else enum extern float for goto if inline int long ' +
  'register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Bool bool').split(' '));
const PUNCT = ['...', '<<=', '>>=', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=',
  '&=', '|=', '^=', '##', '#', '(', ')', '[', ']', '{', '}', ';', ',', '.', '?', ':', '=', '<', '>', '+', '-', '*', '/', '%', '&', '|', '^', '!', '~'];

function unescape(s, line) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (ch !== '\\') { out.push(ch.charCodeAt(0) & 0xFF); continue; }
    ch = s[++i];
    const simple = { n: 10, t: 9, r: 13, '0': 0, a: 7, b: 8, f: 12, v: 11, '\\': 92, "'": 39, '"': 34, '?': 63, e: 27 };
    if (ch === 'x') {
      let h = ''; while (/[0-9a-fA-F]/.test(s[i + 1] || '')) h += s[++i];
      if (!h) cerr(line, '\\x needs hex digits after it');
      out.push(parseInt(h, 16) & 0xFF);
    } else if (/[0-7]/.test(ch)) {
      let o = ch; while (o.length < 3 && /[0-7]/.test(s[i + 1] || '')) o += s[++i];
      out.push(parseInt(o, 8) & 0xFF);
    } else if (ch in simple) out.push(simple[ch]);
    else cerr(line, 'unknown escape sequence \\' + ch);
  }
  return out;
}

function lex(src) {
  const toks = [];
  let i = 0, line = 1, bol = true;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; bol = true; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
    if (c === '\\' && src[i + 1] === '\n') { i += 2; line++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const start = line; i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      if (i >= n) cerr(start, 'this /* comment is never closed with */');
      i += 2; continue;
    }
    if (c === '#' && bol) {
      let j = i + 1, text = '';
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\' && src[j + 1] === '\n') { j += 2; line++; continue; }
        if (src[j] === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j++; break; }
        if (src[j] === '/' && src[j + 1] === '*') { j += 2; while (j < n && !(src[j] === '*' && src[j + 1] === '/')) { if (src[j] === '\n') line++; j++; } j += 2; text += ' '; continue; }
        text += src[j++];
      }
      toks.push({ t: 'dir', v: text.trim(), line });
      i = j; continue;
    }
    bol = false;
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push({ t: KW.has(w) ? 'kw' : 'id', v: w, line }); i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      if (c === '0' && /[xX]/.test(src[i + 1] || '')) { j += 2; while (/[0-9a-fA-F]/.test(src[j] || '')) j++; }
      else {
        while (/[0-9]/.test(src[j] || '')) j++;
        if (src[j] === '.') { j++; while (/[0-9]/.test(src[j] || '')) j++; }
        if (/[eE]/.test(src[j] || '') && /[-+0-9]/.test(src[j + 1] || '')) { j++; if (/[-+]/.test(src[j])) j++; while (/[0-9]/.test(src[j] || '')) j++; }
      }
      const body = src.slice(i, j);
      let k = j; while (/[uUlLfF]/.test(src[k] || '')) k++;
      const suf = src.slice(j, k).toLowerCase();
      if (/[A-Za-z0-9_]/.test(src[k] || '')) cerr(line, 'bad number ' + src.slice(i, k + 1));
      const isF = !/^0[xX]/.test(body) && (/[.eE]/.test(body) || suf.includes('f'));
      if (isF) toks.push({ t: 'num', v: parseFloat(body), fl: true, f32: suf.includes('f'), line });
      else {
        let v;
        if (/^0[xX]/.test(body)) v = parseInt(body.slice(2), 16);
        else if (body.length > 1 && body[0] === '0') { if (/[89]/.test(body)) cerr(line, body + ' is not a valid octal number'); v = parseInt(body, 8); }
        else v = parseInt(body, 10);
        toks.push({ t: 'num', v, uns: suf.includes('u'), lng: (suf.match(/l/g) || []).length, hex: /^0[xX]/.test(body) || (body.length > 1 && body[0] === '0'), line });
      }
      i = k; continue;
    }
    if (c === "'") {
      let j = i + 1, s = '';
      while (j < n && src[j] !== "'") { if (src[j] === '\n') cerr(line, 'a character constant must close with \' on the same line'); if (src[j] === '\\') { s += src[j++]; } s += src[j++]; }
      if (j >= n) cerr(line, 'character constant is never closed');
      const bytes = unescape(s, line);
      if (bytes.length === 0) cerr(line, "empty character constant ''");
      let v = bytes[bytes.length - 1]; if (v > 127) v -= 256;
      toks.push({ t: 'num', v, ch: true, line }); i = j + 1; continue;
    }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < n && src[j] !== '"') { if (src[j] === '\n') cerr(line, 'a string must close with " on the same line'); if (src[j] === '\\') { s += src[j++]; } s += src[j++]; }
      if (j >= n) cerr(line, 'string is never closed with "');
      toks.push({ t: 'str', v: unescape(s, line), line }); i = j + 1; continue;
    }
    let p = null;
    for (const q of PUNCT) if (src.startsWith(q, i)) { p = q; break; }
    if (!p) cerr(line, 'stray character "' + c + '" in the program');
    toks.push({ t: 'p', v: p, line }); i += p.length;
  }
  toks.push({ t: 'eof', v: '', line });
  return toks;
}

/* ------------------------------------------------------------ preprocessor */
const HEADERS = {
  'stdio.h': 'printf puts putchar getchar scanf fgets fputs fprintf sprintf snprintf fflush stdin stdout stderr EOF FILE perror sscanf fputc',
  'stdlib.h': 'malloc calloc realloc free exit abort abs labs atoi atol atof strtol strtoul rand srand NULL EXIT_SUCCESS EXIT_FAILURE RAND_MAX size_t qsort',
  'string.h': 'strlen strcpy strncpy strcat strncat strcmp strncmp strchr strrchr strstr strcspn strspn memcpy memmove memset memcmp strdup NULL size_t',
  'ctype.h': 'toupper tolower isalpha isdigit isalnum isspace isupper islower ispunct isxdigit isprint',
  'math.h': 'sqrt pow fabs floor ceil round fmod sin cos log exp',
  'stdint.h': 'int8_t uint8_t int16_t uint16_t int32_t uint32_t int64_t uint64_t uintptr_t intptr_t INT32_MAX UINT32_MAX',
  'stddef.h': 'size_t ptrdiff_t NULL offsetof',
  'stdbool.h': 'bool true false',
  'limits.h': 'INT_MAX INT_MIN UINT_MAX CHAR_BIT CHAR_MAX CHAR_MIN SHRT_MAX LONG_MAX',
  'time.h': 'time clock NULL',
  'assert.h': 'assert',
  'windows.h': 'BYTE WORD DWORD BOOL TRUE FALSE NULL',
  'unistd.h': '', 'stdarg.h': '', 'float.h': '', 'errno.h': '',
};
const PROVIDED = {};
for (const h in HEADERS) for (const w of HEADERS[h].split(' ')) if (w) (PROVIDED[w] = PROVIDED[w] || []).push(h);

const BUILTIN_MACROS = {
  NULL: '((void*)0)', EOF: '(-1)', true: '1', false: '0', TRUE: '1', FALSE: '0',
  INT_MAX: '2147483647', INT_MIN: '(-2147483647-1)', UINT_MAX: '4294967295u', CHAR_BIT: '8', CHAR_MAX: '127', CHAR_MIN: '(-128)',
  SHRT_MAX: '32767', LONG_MAX: '2147483647L', INT32_MAX: '2147483647', UINT32_MAX: '4294967295u',
  RAND_MAX: '32767', EXIT_SUCCESS: '0', EXIT_FAILURE: '1',
};

function preprocess(toks) {
  const macros = new Map();
  const included = new Set();
  const out = [];
  const cond = [];
  const active = () => cond.every((c) => c.on);
  for (const [k, v] of Object.entries(BUILTIN_MACROS)) macros.set(k, { body: lex(v).slice(0, -1), builtin: true });
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (tk.t === 'dir') {
      const m = tk.v.match(/^(\w*)\s*([\s\S]*)$/); const d = m[1], rest = m[2];
      if (d === 'ifdef' || d === 'ifndef') { const def = macros.has(rest.trim()); cond.push({ on: d === 'ifdef' ? def : !def, done: false }); cond[cond.length - 1].done = cond[cond.length - 1].on; continue; }
      if (d === 'if') { const v = rest.trim(); const on = !(v === '0' || v === 'false'); cond.push({ on, done: on }); continue; }
      if (d === 'elif') { const c = cond[cond.length - 1]; if (!c) cerr(tk.line, '#elif without #if'); const v = rest.trim(); c.on = !c.done && !(v === '0'); c.done = c.done || c.on; continue; }
      if (d === 'else') { const c = cond[cond.length - 1]; if (!c) cerr(tk.line, '#else without #if'); c.on = !c.done; c.done = true; continue; }
      if (d === 'endif') { if (!cond.length) cerr(tk.line, '#endif without #if'); cond.pop(); continue; }
      if (!active()) continue;
      if (d === 'include') {
        const h = rest.match(/^[<"]([^>"]+)[>"]/);
        if (!h) cerr(tk.line, '#include needs a header name like <stdio.h>');
        if (!(h[1] in HEADERS)) cerr(tk.line, 'this runner does not know the header ' + h[1] + '. It knows: ' + Object.keys(HEADERS).map((x) => '<' + x + '>').join(' '));
        included.add(h[1]); continue;
      }
      if (d === 'define') {
        const mm = rest.match(/^([A-Za-z_]\w*)(\(([^)]*)\))?\s*([\s\S]*)$/);
        if (!mm) cerr(tk.line, '#define needs a name');
        const body = lex(mm[4]).slice(0, -1).map((x) => Object.assign(x, { line: tk.line }));
        macros.set(mm[1], { body, params: mm[2] ? mm[3].split(',').map((s) => s.trim()).filter(Boolean) : null });
        continue;
      }
      if (d === 'undef') { macros.delete(rest.trim()); continue; }
      if (d === 'pragma' || d === '' || d === 'error' || d === 'warning' || d === 'line') { if (d === 'error') cerr(tk.line, '#error ' + rest); continue; }
      cerr(tk.line, 'unknown directive #' + d);
    }
    if (!active()) continue;
    out.push(tk);
  }
  if (cond.length) cerr(toks[toks.length - 1].line, 'an #if/#ifdef is missing its #endif');
  // macro expansion
  function expand(list, hide) {
    const res = [];
    for (let i = 0; i < list.length; i++) {
      const tk = list[i];
      if (tk.t !== 'id' || hide.has(tk.v) || !macros.has(tk.v)) { res.push(tk); continue; }
      const m = macros.get(tk.v);
      if (m.params) {
        if (!list[i + 1] || list[i + 1].v !== '(') { res.push(tk); continue; }
        let depth = 0, j = i + 1; const args = [[]];
        for (; j < list.length; j++) {
          const x = list[j];
          if (x.v === '(' && x.t === 'p') { depth++; if (depth === 1) continue; }
          if (x.v === ')' && x.t === 'p') { depth--; if (depth === 0) break; }
          if (x.v === ',' && x.t === 'p' && depth === 1) { args.push([]); continue; }
          args[args.length - 1].push(x);
        }
        if (j >= list.length) cerr(tk.line, 'macro ' + tk.v + ' call is missing its )');
        if (m.params.length === 0 && args.length === 1 && args[0].length === 0) args.length = 0;
        if (args.length !== m.params.length) cerr(tk.line, 'macro ' + tk.v + ' wants ' + m.params.length + ' arguments but got ' + args.length);
        const body = [];
        for (const b of m.body) {
          const pi = b.t === 'id' ? m.params.indexOf(b.v) : -1;
          if (pi >= 0) body.push(...expand(args[pi], hide).map((x) => Object.assign({}, x, { line: tk.line })));
          else body.push(Object.assign({}, b, { line: tk.line }));
        }
        const h2 = new Set(hide); h2.add(tk.v);
        res.push(...expand(body, h2));
        i = j;
      } else {
        const h2 = new Set(hide); h2.add(tk.v);
        res.push(...expand(m.body.map((b) => Object.assign({}, b, { line: tk.line })), h2));
      }
    }
    return res;
  }
  const ex = expand(out, new Set());
  const cleaned = [];
  const DROP = new Set(['__cdecl', '__stdcall', '__fastcall', '_cdecl', '_stdcall', 'WINAPI', 'CALLBACK', 'APIENTRY', '__inline', '__forceinline']);
  for (let i = 0; i < ex.length; i++) {
    const tk = ex[i];
    if (tk.t === 'id' && (tk.v === '__attribute__' || tk.v === '__declspec')) {
      let j = i + 1, depth = 0;
      for (; j < ex.length; j++) { if (ex[j].v === '(') depth++; else if (ex[j].v === ')') { depth--; if (depth === 0) break; } }
      i = j; continue;
    }
    if (tk.t === 'id' && DROP.has(tk.v)) continue;
    cleaned.push(tk);
  }
  return { toks: cleaned, included };
}

/* ------------------------------------------------------------------ parser */
function parse(toks, included) {
  let pos = 0;
  const peek = (o) => toks[pos + (o || 0)];
  const next = () => toks[pos++];
  const is = (v, o) => { const t = peek(o); return (t.t === 'p' || t.t === 'kw') && t.v === v; };
  const acc = (v) => { if (is(v)) { pos++; return true; } return false; };
  const line = () => peek().line;
  const expect = (v, what) => {
    if (is(v)) return next();
    const t = peek();
    const got = t.t === 'eof' ? 'the end of the file' : '"' + (t.t === 'str' ? 'a string' : t.v) + '"';
    const ln = (v === ';' && pos > 0) ? toks[pos - 1].line : t.line;
    cerr(ln, (what || 'expected "' + v + '"') + ', but found ' + got + (v === ';' ? '. Did you forget a semicolon at the end of the line?' : ''));
  };
  const tags = new Map();
  const typedefScopes = [new Map()];
  const nameScopes = [new Set()];
  const declared = (nm) => nameScopes.some((s) => s.has(nm));
  const declare = (nm) => nameScopes[nameScopes.length - 1].add(nm);
  const lookupTypedef = (nm) => { for (let i = typedefScopes.length - 1; i >= 0; i--) if (typedefScopes[i].has(nm)) return typedefScopes[i].get(nm); return null; };
  const pushScope = () => { typedefScopes.push(new Map()); nameScopes.push(new Set()); };
  const popScope = () => { typedefScopes.pop(); nameScopes.pop(); };
  const enumConsts = new Map();

  // builtin typedefs
  const g = typedefScopes[0];
  const fileT = { k: 'struct', tag: '_iobuf', fields: [], size: 32, align: 4, complete: true, id: ++structId };
  const bt = { size_t: T.uint, ptrdiff_t: T.int, int8_t: T.schar, uint8_t: T.uchar, int16_t: T.short, uint16_t: T.ushort,
    int32_t: T.int, uint32_t: T.uint, int64_t: T.llong, uint64_t: T.ullong, uintptr_t: T.uint, intptr_t: T.int, FILE: fileT,
    BYTE: T.uchar, WORD: T.ushort, DWORD: T.ulong, BOOL: T.int };
  for (const k in bt) g.set(k, bt[k]);

  function needHeader(nm, ln) {
    const hs = PROVIDED[nm];
    if (!hs) return;
    if (!hs.some((h) => included.has(h))) cerr(ln, "'" + nm + "' comes from <" + hs[0] + '>. Add #include <' + hs[0] + '> at the top of the file.');
  }

  function startsType(o) {
    const t = peek(o || 0);
    if (t.t === 'kw') return ['char', 'short', 'int', 'long', 'float', 'double', 'void', 'signed', 'unsigned', 'struct', 'union', 'enum',
      'const', 'volatile', 'static', 'extern', 'typedef', 'register', 'auto', 'inline', 'restrict', '_Bool', 'bool'].includes(t.v);
    if (t.t === 'id') return lookupTypedef(t.v) !== null && !declaredVarShadow(t.v);
    return false;
  }
  function declaredVarShadow(nm) {
    // a local variable with the same name as a typedef hides it
    for (let i = nameScopes.length - 1; i >= 0; i--) {
      if (typedefScopes[i].has(nm)) return false;
      if (nameScopes[i].has(nm)) return true;
    }
    return false;
  }

  function declSpecs() {
    const ln = line();
    let storage = null, cnst = false, base = null, sign = null, short = 0, long = 0, kw = null, any = false;
    for (;;) {
      const t = peek();
      if (t.t === 'kw') {
        const v = t.v;
        if (v === 'const') { cnst = true; next(); any = true; continue; }
        if (['volatile', 'restrict', 'inline', 'register', 'auto'].includes(v)) { next(); any = true; continue; }
        if (['static', 'extern', 'typedef'].includes(v)) { storage = v; next(); any = true; continue; }
        if (v === 'signed' || v === 'unsigned') { sign = v; next(); any = true; continue; }
        if (v === 'short') { short++; next(); any = true; continue; }
        if (v === 'long') { long++; next(); any = true; continue; }
        if (['int', 'char', 'float', 'double', 'void', '_Bool', 'bool'].includes(v)) { if (kw || base) cerr(t.line, 'two types in one declaration'); kw = v; next(); any = true; continue; }
        if (v === 'struct' || v === 'union') { if (kw || base) cerr(t.line, 'two types in one declaration'); next(); base = structSpec(v === 'union'); any = true; continue; }
        if (v === 'enum') { if (kw || base) cerr(t.line, 'two types in one declaration'); next(); base = enumSpec(); any = true; continue; }
      }
      if (t.t === 'id' && !kw && !base && !sign && !short && !long && lookupTypedef(t.v) && !declaredVarShadow(t.v)) { base = lookupTypedef(t.v); next(); any = true; continue; }
      break;
    }
    if (!any) return null;
    let type = base;
    if (!type) {
      if (kw === 'void') type = T.void;
      else if (kw === 'float') type = T.float;
      else if (kw === 'double') type = T.double;
      else if (kw === '_Bool' || kw === 'bool') type = T.bool;
      else if (kw === 'char') type = sign === 'unsigned' ? T.uchar : sign === 'signed' ? T.schar : T.char;
      else if (short) type = sign === 'unsigned' ? T.ushort : T.short;
      else if (long >= 2) type = sign === 'unsigned' ? T.ullong : T.llong;
      else if (long === 1) type = sign === 'unsigned' ? T.ulong : T.long;
      else if (kw === 'int' || sign) type = sign === 'unsigned' ? T.uint : T.int;
      else cerr(ln, 'a declaration needs a type, such as int');
    }
    if (cnst) type = constOf(type);
    return { type, storage };
  }

  function structSpec(union) {
    let tag = null;
    if (peek().t === 'id') tag = next().v;
    let st = tag ? tags.get((union ? 'u:' : 's:') + tag) : null;
    if (!st) { st = { k: 'struct', union, tag, fields: [], size: 0, align: 1, complete: false, id: ++structId }; if (tag) tags.set((union ? 'u:' : 's:') + tag, st); }
    if (acc('{')) {
      if (st.complete) cerr(line(), (union ? 'union ' : 'struct ') + tag + ' is defined twice');
      let off = 0, align = 1, size = 0;
      while (!acc('}')) {
        const sp = declSpecs();
        if (!sp) cerr(line(), 'expected a member type inside the struct');
        do {
          const d = declarator(sp.type, false);
          if (d.type.k === 'fn') cerr(line(), 'a struct cannot hold a function (use a function pointer)');
          if (d.type.k === 'struct' && !d.type.complete) cerr(line(), 'member ' + d.name + ' has an incomplete type; use a pointer instead');
          if (acc(':')) cerr(line(), 'bit-fields are not supported by this runner');
          const a = d.type.align;
          if (union) { st.fields.push({ name: d.name, type: d.type, off: 0 }); size = Math.max(size, d.type.size); }
          else { off = Math.ceil(off / a) * a; st.fields.push({ name: d.name, type: d.type, off }); off += d.type.size; }
          align = Math.max(align, a);
        } while (acc(','));
        expect(';');
      }
      st.align = align;
      st.size = Math.ceil((union ? size : off) / align) * align;
      st.complete = true;
    }
    return st;
  }

  function enumSpec() {
    if (peek().t === 'id') next();
    if (acc('{')) {
      let v = 0;
      while (!acc('}')) {
        const nm = next(); if (nm.t !== 'id') cerr(nm.line, 'expected an enum name');
        if (acc('=')) v = constEval(assign());
        enumConsts.set(nm.v, v); declare(nm.v); v++;
        if (!acc(',')) { expect('}'); break; }
      }
    }
    return T.int;
  }

  function declarator(base, abstract) {
    const ptrs = [];
    while (acc('*')) { let c = false; while (is('const') || is('volatile') || is('restrict')) { if (next().v === 'const') c = true; } ptrs.push(c); }
    let inner = null, name = null, nameLine = line();
    if (is('(') && (is('*', 1) || is('(', 1) || (peek(1).t === 'id' && !lookupTypedef(peek(1).v)))) {
      next(); inner = declarator(null, abstract); expect(')');
    } else if (peek().t === 'id') { nameLine = line(); name = next().v; }
    else if (!abstract) cerr(line(), 'expected a name in the declaration, but found "' + peek().v + '"');
    const suffixes = [];
    for (;;) {
      if (acc('[')) {
        if (acc(']')) suffixes.push({ k: 'arr', len: null });
        else { const e = assign(); expect(']'); const cv = tryConst(e); suffixes.push({ k: 'arr', len: cv, lenExpr: cv == null ? e : null }); }
      } else if (is('(')) {
        next(); suffixes.push(Object.assign({ k: 'fn' }, paramList()));
      } else break;
    }
    const apply = (t) => {
      for (const c of ptrs) { t = ptrTo(t); if (c) t = constOf(t); }
      for (let i = suffixes.length - 1; i >= 0; i--) {
        const s = suffixes[i];
        if (s.k === 'arr') { if (t.k === 'fn') cerr(nameLine, 'an array of functions is not allowed (use function pointers)'); const a = arrOf(t, s.len); if (s.lenExpr) a.lenExpr = s.lenExpr; t = a; }
        else { t = fnType(t, s.params, s.variadic); }
      }
      return t;
    };
    if (base === null) return { name: inner ? inner.name : name, apply: inner ? (t) => inner.apply(apply(t)) : apply, fnSuffix: inner ? inner.fnSuffix : (suffixes[0] && suffixes[0].k === 'fn' && suffixes.length === 1 ? suffixes[0] : null), line: nameLine };
    const r = inner ? { name: inner.name, type: inner.apply(apply(base)), fnSuffix: inner.fnSuffix } : { name, type: apply(base), fnSuffix: suffixes[0] && suffixes[0].k === 'fn' ? suffixes[0] : null };
    r.line = inner ? inner.line : nameLine;
    return r;
  }

  function paramList() {
    const params = [], names = [];
    let variadic = false;
    if (acc(')')) return { params, names, variadic, empty: true };
    if (is('void') && is(')', 1)) { next(); next(); return { params, names, variadic }; }
    for (;;) {
      if (acc('...')) { variadic = true; break; }
      const sp = declSpecs();
      if (!sp) cerr(line(), 'expected a parameter type, such as int x');
      const d = declarator(sp.type, true);
      let t = d.type;
      if (t.k === 'arr') t = Object.assign(ptrTo(t.of), t.cnst ? { cnst: true } : {});
      else if (t.k === 'fn') t = ptrTo(t);
      if (t.k === 'void') cerr(line(), 'a parameter cannot have type void');
      params.push(t); names.push(d.name);
      if (!acc(',')) break;
    }
    expect(')', 'expected ")" after the parameters');
    return { params, names, variadic };
  }

  function typeName_() {
    const sp = declSpecs();
    if (!sp) return null;
    return declarator(sp.type, true).type;
  }

  // ---------- constant folding (for array sizes, case labels, enums)
  function tryConst(e) { try { return constEval(e); } catch (x) { if (x instanceof CError) return null; throw x; } }
  function constEval(e) {
    switch (e.n) {
      case 'num': return e.v;
      case 'id': if (enumConsts.has(e.name)) return enumConsts.get(e.name); throw new CError('compile', e.line, 'not a constant');
      case 'un': { const v = constEval(e.a); return e.op === '-' ? -v : e.op === '+' ? v : e.op === '~' ? ~v : e.op === '!' ? +!v : (() => { throw new CError('compile', e.line, 'not a constant'); })(); }
      case 'bin': {
        const a = constEval(e.a), b = constEval(e.b);
        switch (e.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': if (!b) cerr(e.line, 'division by zero'); return Math.trunc(a / b);
          case '%': return a % b; case '<<': return a << b; case '>>': return a >> b;
          case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
          case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b);
          case '==': return +(a === b); case '!=': return +(a !== b); case '&&': return +(a && b); case '||': return +(a || b);
        }
        break;
      }
      case 'cond': return constEval(e.c) ? constEval(e.a) : constEval(e.b);
      case 'sizeoft': return sizeOfType(e.type, e.line);
      case 'cast': return constEval(e.a);
      case 'offsetof': return e.v;
    }
    throw new CError('compile', e.line, 'not a constant');
  }
  function sizeOfType(t, ln) {
    if (t.k === 'struct' && !t.complete) cerr(ln, 'sizeof needs a complete struct type');
    if (t.k === 'arr' && t.len == null) cerr(ln, 'sizeof an array with unknown size');
    if (t.k === 'fn') cerr(ln, 'sizeof a function is not allowed');
    return t.size;
  }

  // ---------- expressions
  const ASSIGN_OPS = ['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^='];
  const BIN = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  function expr() {
    let e = assign();
    while (is(',')) { const ln = next().line; e = { n: 'comma', a: e, b: assign(), line: ln }; }
    return e;
  }
  function assign() {
    const c = cond_();
    const t = peek();
    if (t.t === 'p' && ASSIGN_OPS.includes(t.v)) { next(); return { n: 'assign', op: t.v, a: c, b: assign(), line: t.line }; }
    return c;
  }
  function cond_() {
    const c = binary(0);
    if (is('?')) { const ln = next().line; const a = expr(); expect(':', 'expected ":" in the ?: expression'); const b = cond_(); return { n: 'cond', c, a, b, line: ln }; }
    return c;
  }
  function binary(level) {
    if (level >= BIN.length) return castExpr();
    let e = binary(level + 1);
    for (;;) {
      const t = peek();
      if (t.t === 'p' && BIN[level].includes(t.v)) { next(); e = { n: 'bin', op: t.v, a: e, b: binary(level + 1), line: t.line }; }
      else return e;
    }
  }
  function unary() {
    const t = peek();
    if (t.t === 'p') {
      if (t.v === '++' || t.v === '--') { next(); return { n: 'pre', op: t.v, a: unary(), line: t.line }; }
      if (['-', '+', '!', '~', '*', '&'].includes(t.v)) { next(); const a = castExpr(); return t.v === '*' ? { n: 'deref', a, line: t.line } : t.v === '&' ? { n: 'addr', a, line: t.line } : { n: 'un', op: t.v, a, line: t.line }; }
    }
    if (t.t === 'kw' && t.v === 'sizeof') {
      next();
      if (is('(') && startsType(1)) { next(); const ty = typeName_(); expect(')'); return { n: 'sizeoft', type: ty, line: t.line }; }
      return { n: 'sizeofe', a: unary(), line: t.line };
    }
    return postfix(primary());
  }
  function castExpr() {
    if (is('(') && startsType(1)) {
      const ln = next().line; const ty = typeName_(); expect(')');
      if (is('{')) cerr(ln, 'compound literals are not supported by this runner');
      return { n: 'cast', type: ty, a: castExpr(), line: ln };
    }
    return unary();
  }
  function primary() {
    const t = next();
    if (t.t === 'num') return { n: 'num', v: t.v, fl: t.fl, f32: t.f32, uns: t.uns, lng: t.lng, hex: t.hex, ch: t.ch, line: t.line };
    if (t.t === 'str') { let bytes = t.v.slice(); while (peek().t === 'str') bytes = bytes.concat(next().v); return { n: 'str', bytes, line: t.line }; }
    if (t.t === 'id') {
      if (t.v === 'offsetof' && is('(')) {
        next(); const ty = typeName_(); expect(',');
        let off = 0, cur = ty;
        for (;;) {
          const f = next(); if (f.t !== 'id') cerr(f.line, 'offsetof needs a member name');
          if (cur.k !== 'struct') cerr(f.line, 'offsetof needs a struct type');
          const fl = cur.fields.find((x) => x.name === f.v); if (!fl) cerr(f.line, typeName(cur) + ' has no member named ' + f.v);
          off += fl.off; cur = fl.type; if (!acc('.')) break;
        }
        expect(')'); needHeader('offsetof', t.line);
        return { n: 'offsetof', v: off, line: t.line };
      }
      if (enumConsts.has(t.v) && !localShadowsEnum(t.v)) return { n: 'num', v: enumConsts.get(t.v), line: t.line };
      if (!declared(t.v)) {
        if (BUILTINS[t.v]) { needHeader(t.v, t.line); return { n: 'id', name: t.v, line: t.line }; }
        if (is('(')) cerr(t.line, "the function '" + t.v + "' is used before it is declared. Define it above this line or add a prototype such as void " + t.v + '(void);');
        cerr(t.line, "'" + t.v + "' is not declared. Check the spelling, or declare it before this line.");
      }
      return { n: 'id', name: t.v, line: t.line };
    }
    if (t.t === 'p' && t.v === '(') { const e = expr(); expect(')'); return e; }
    cerr(t.line, t.t === 'eof' ? 'the file ended in the middle of an expression' : 'expected a value or expression, but found "' + t.v + '"');
  }
  function localShadowsEnum() { return false; }
  function postfix(e) {
    for (;;) {
      const t = peek();
      if (t.t !== 'p') return e;
      if (t.v === '[') { next(); const i = expr(); expect(']'); e = { n: 'index', a: e, i, line: t.line }; continue; }
      if (t.v === '(') {
        next(); const args = [];
        if (!acc(')')) { do args.push(assign()); while (acc(',')); expect(')', 'expected ")" to close the function call'); }
        e = { n: 'call', f: e, args, line: t.line }; continue;
      }
      if (t.v === '.' || t.v === '->') { next(); const f = next(); if (f.t !== 'id') cerr(f.line, 'expected a member name after ' + t.v); e = { n: t.v === '.' ? 'dot' : 'arrow', a: e, f: f.v, line: t.line }; continue; }
      if (t.v === '++' || t.v === '--') { next(); e = { n: 'post', op: t.v, a: e, line: t.line }; continue; }
      return e;
    }
  }

  // ---------- initializers
  function initializer() {
    if (is('{')) {
      const ln = next().line; const items = [];
      while (!acc('}')) {
        let des = null;
        if (is('.') && peek(1).t === 'id') { next(); des = { f: next().v }; expect('='); }
        else if (is('[')) { next(); des = { i: constEval(assign()) }; expect(']'); expect('='); }
        items.push({ des, v: initializer() });
        if (!acc(',')) { expect('}', 'expected "}" to close the initializer list'); break; }
      }
      return { n: 'ilist', items, line: ln };
    }
    return assign();
  }

  // ---------- statements
  function declaration(sp, isGlobal) {
    const decls = [];
    do {
      const d = declarator(sp.type, false);
      if (sp.storage === 'typedef') { typedefScopes[typedefScopes.length - 1].set(d.name, d.type); continue; }
      if (d.type.k === 'fn') {
        declare(d.name);
        decls.push({ n: 'proto', name: d.name, type: d.type, line: d.line });
        continue;
      }
      let init = null;
      declare(d.name);
      if (acc('=')) init = initializer();
      if (d.type.k === 'void') cerr(d.line, 'a variable cannot have type void (did you mean void *?)');
      decls.push({ n: 'decl', name: d.name, type: d.type, init, storage: sp.storage, global: isGlobal, line: d.line });
    } while (acc(','));
    expect(';');
    return decls;
  }

  function statement() {
    const t = peek();
    const ln = t.line;
    if (t.t === 'p' && t.v === '{') return block();
    if (t.t === 'p' && t.v === ';') { next(); return { n: 'empty', line: ln }; }
    if (t.t === 'kw') {
      switch (t.v) {
        case 'if': { next(); expect('('); const c = expr(); expect(')', 'expected ")" after the if condition'); const a = statement(); let b = null; if (acc('else')) b = statement(); return { n: 'if', c, a, b, line: ln }; }
        case 'while': { next(); expect('('); const c = expr(); expect(')', 'expected ")" after the while condition'); return { n: 'while', c, body: statement(), line: ln }; }
        case 'do': { next(); const body = statement(); expect('while', 'expected "while" after the do { } body'); expect('('); const c = expr(); expect(')'); expect(';'); return { n: 'do', c, body, line: ln, cline: c.line }; }
        case 'for': {
          next(); expect('('); pushScope();
          let init = null;
          if (startsType()) { const sp = declSpecs(); init = { n: 'decls', list: declaration(sp, false), line: ln }; }
          else if (!acc(';')) { init = { n: 'expr', e: expr(), line: ln }; expect(';'); }
          const c = is(';') ? null : expr(); expect(';');
          const step = is(')') ? null : expr(); expect(')', 'expected ")" to close the for (...) header');
          const body = statement(); popScope();
          return { n: 'for', init, c, step, body, line: ln };
        }
        case 'switch': { next(); expect('('); const c = expr(); expect(')'); return { n: 'switch', c, body: statement(), line: ln }; }
        case 'case': { next(); const v = constEval(cond_()); expect(':', 'expected ":" after the case value'); return { n: 'case', v, line: ln }; }
        case 'default': { next(); expect(':'); return { n: 'default', line: ln }; }
        case 'break': next(); expect(';'); return { n: 'break', line: ln };
        case 'continue': next(); expect(';'); return { n: 'continue', line: ln };
        case 'return': { next(); const e = is(';') ? null : expr(); expect(';'); return { n: 'return', e, line: ln }; }
        case 'goto': cerr(ln, 'goto is not supported by this runner');
        case 'else': cerr(ln, '"else" without a matching "if" (check your braces)');
      }
    }
    if (startsType()) { const sp = declSpecs(); if (acc(';')) return { n: 'empty', line: ln }; return { n: 'decls', list: declaration(sp, false), line: ln }; }
    if (t.t === 'p' && t.v === '}') cerr(ln, 'unexpected "}". There is a closing brace without a matching opening brace.');
    const e = expr(); expect(';');
    return { n: 'expr', e, line: ln };
  }
  function block() {
    const ln = expect('{').line; pushScope();
    const body = [];
    while (!is('}')) { if (peek().t === 'eof') cerr(ln, 'this { is never closed with a matching }'); body.push(statement()); }
    const end = next().line; popScope();
    return { n: 'block', body, line: ln, end };
  }

  // ---------- top level
  const globals = [], funcs = [];
  while (peek().t !== 'eof') {
    if (acc(';')) continue;
    const ln = line();
    let sp = declSpecs();
    if (!sp) {
      if (peek().t === 'id' && is('(', 1)) cerr(ln, "'" + peek().v + "' needs a return type. Write int " + peek().v + '(...) or void ' + peek().v + '(...)');
      if (is('}')) cerr(ln, 'unexpected "}". There is a closing brace without a matching opening brace.');
      cerr(ln, 'expected a declaration or a function, but found "' + peek().v + '"');
    }
    if (acc(';')) continue;
    const save = pos;
    const d = declarator(sp.type, false);
    if (d.type.k === 'fn' && is('{') && sp.storage !== 'typedef') {
      if (!d.fnSuffix) cerr(ln, 'bad function definition');
      if (d.fnSuffix.empty && d.name !== 'main') { /* f() means no information about parameters */ }
      declare(d.name);
      pushScope();
      d.fnSuffix.names.forEach((nm, i) => { if (!nm) cerr(ln, 'parameter ' + (i + 1) + ' of ' + d.name + ' needs a name'); declare(nm); });
      const body = block();
      popScope();
      funcs.push({ name: d.name, type: d.type, pnames: d.fnSuffix.names, body, line: d.line, end: body.end });
      continue;
    }
    pos = save;
    for (const x of declaration(sp, true)) globals.push(x);
  }
  return { globals, funcs };
}

/* ------------------------------------------------------------------ memory */
const MEMSIZE = 0x01000000;
const TEXT = 0x00401000, RDATA = 0x00404000, DATA = 0x00406000, FILES = 0x00408000;
const HEAP0 = 0x00600000, HEAPEND = 0x00E00000, STACKTOP = 0x0019FF80, STACKLIMIT = 0x00110000;

/* ------------------------------------------------------------------ builtins list (names only for the parser) */
const BUILTINS = {};
for (const w of ('printf puts putchar getchar scanf sscanf fgets fputs fputc fprintf sprintf snprintf fflush perror malloc calloc realloc free exit abort abs labs atoi atol atof strtol strtoul rand srand qsort ' +
  'strlen strcpy strncpy strcat strncat strcmp strncmp strchr strrchr strstr strcspn strspn memcpy memmove memset memcmp strdup ' +
  'toupper tolower isalpha isdigit isalnum isspace isupper islower ispunct isxdigit isprint sqrt pow fabs floor ceil round fmod sin cos log exp time clock assert stdin stdout stderr').split(' ')) BUILTINS[w] = true;

/* ------------------------------------------------------------------ runtime */
function hex(n, w) { return '0x' + (n >>> 0).toString(16).toUpperCase().padStart(w || 8, '0'); }

function run(source, opts) {
  opts = opts || {};
  const stdin = opts.stdin || '';
  const trace = !!opts.trace;
  const maxSteps = opts.maxSteps || 3000000;
  const maxSnaps = opts.maxSnaps || 1500;
  let out = '';
  const snaps = [];
  let steps = 0, inPos = 0, truncated = false;
  const result = { out: '', exitCode: null, error: null, snaps, steps: 0, truncated: false };

  const buf = new ArrayBuffer(MEMSIZE);
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  const sh = new Uint8Array(MEMSIZE); // 0 none, 1 rw, 2 ro, 3 freed
  const iz = new Uint8Array(MEMSIZE); // 1 = written since allocation
  const allocs = []; // {addr,size,name,kind,alive,type,fn}
  const heapBlocks = [];
  let curLine = 0;

  function mark(addr, size, v) { sh.fill(v, addr, addr + size); }
  function findAlloc(a, onlyAlive) {
    let best = null;
    for (let i = allocs.length - 1; i >= 0; i--) {
      const al = allocs[i];
      if (onlyAlive && !al.alive) continue;
      if (a >= al.addr && a < al.addr + Math.max(al.size, 1)) return al;
    }
    return best;
  }
  function nearest(a) {
    let best = null, bd = Infinity;
    for (const al of allocs) {
      if (!al.alive || al.kind === 'string') continue;
      const d = a < al.addr ? al.addr - a : a - (al.addr + al.size) + 1;
      if (d < bd) { bd = d; best = al; }
    }
    return bd <= 64 ? best : null;
  }
  function describeAddr(a) { const al = findAlloc(a, true); return al ? al.name + (a !== al.addr ? ' + ' + (a - al.addr) : '') : null; }
  function badAccess(a, size, write) {
    const what = write ? 'write to' : 'read from';
    if (a === 0) rerr(curLine, 'NULL pointer dereference: the program tried to ' + what + ' address 0. The pointer is NULL (it points nowhere), so check it before you use it.');
    if ((a >>> 0) === 0xCCCCCCCC || (a >>> 0) >= 0xCCCC0000 && (a >>> 0) <= 0xCCCCFFFF) rerr(curLine, 'this pointer was never given an address. It holds leftover garbage (' + hex(a) + '), so ' + (write ? 'writing through' : 'reading through') + ' it would touch random memory. Initialize pointers, for example with &x or NULL.');
    if (a < 0x10000) rerr(curLine, 'the program tried to ' + what + ' address ' + hex(a) + ', which is almost NULL. A NULL struct pointer plus a member offset looks like this.');
    if (a >= TEXT && a < RDATA) rerr(curLine, 'the program tried to ' + what + ' ' + hex(a) + ', which is code (a function), not data.');
    for (let i = 0; i < size; i++) {
      const s = sh[a + i];
      if (s === 1) continue;
      if (s === 2 && write) {
        const al = findAlloc(a + i, true);
        rerr(curLine, 'the program tried to change read-only memory' + (al && al.kind === 'string' ? ': a string literal such as "' + cstr(al.addr, 20) + '". Copy it into a char array first: char s[] = "...";' : '.'));
      }
      if (s === 3) {
        const al = findAlloc(a + i, false);
        rerr(curLine, 'use after free: this heap block' + (al ? ' (' + al.size + ' bytes from ' + al.name + ')' : '') + ' was already released with free(). Set pointers to NULL after free.');
      }
      if (s === 0) {
        const dead = findAlloc(a + i, false);
        if (dead && !dead.alive && dead.kind === 'stack') rerr(curLine, 'the program used the address of ' + dead.name + (dead.fn ? ' from ' + dead.fn + '()' : '') + ', which no longer exists because its function returned or its block ended (a dangling pointer).');
        const nb = nearest(a + i);
        if (nb) {
          const past = a + i - (nb.addr + nb.size);
          const before = nb.addr - (a + i);
          let idx = '';
          if (nb.type && nb.type.k === 'arr') { const es = nb.type.of.size; const ix = Math.floor((a - nb.addr) / es); idx = ' That is index ' + ix + ', but ' + nb.name + ' only has indexes 0 to ' + (nb.type.len - 1) + '.'; }
          if (past >= 0) rerr(curLine, 'out of bounds: the program tried to ' + what + ' memory ' + (past === 0 ? 'right after' : past + ' bytes after') + ' the end of ' + nb.name + ' (' + nb.size + ' bytes).' + idx + ' C does not check this, so in a real program this reads or overwrites whatever sits next in memory.');
          rerr(curLine, 'out of bounds: the program tried to ' + what + ' ' + before + ' byte' + (before > 1 ? 's' : '') + ' before the start of ' + nb.name + '.' + idx);
        }
        rerr(curLine, 'invalid memory access: the program tried to ' + what + ' ' + hex(a) + ', which does not belong to any variable or allocation.');
      }
    }
  }
  function chk(a, size, write) {
    if (a <= 0 || a + size > MEMSIZE) badAccess(a >>> 0 || 0, size, write);
    for (let i = 0; i < size; i++) { const s = sh[a + i]; if (s !== 1 && !(s === 2 && !write)) badAccess(a, size, write); }
  }
  function load(a, t) {
    if (t.k === 'struct' || t.k === 'arr') { chk(a, t.size, false); return u8.slice(a, a + t.size); }
    chk(a, t.size, false);
    switch (t.k) {
      case 'int':
        if (t.size === 1) return t.signed ? dv.getInt8(a) : dv.getUint8(a);
        if (t.size === 2) return t.signed ? dv.getInt16(a, true) : dv.getUint16(a, true);
        if (t.size === 4) return t.signed ? dv.getInt32(a, true) : dv.getUint32(a, true);
        return Number(t.signed ? dv.getBigInt64(a, true) : dv.getBigUint64(a, true));
      case 'float': return t.size === 4 ? dv.getFloat32(a, true) : dv.getFloat64(a, true);
      case 'ptr': return dv.getUint32(a, true);
    }
    rerr(curLine, 'cannot read a value of type ' + typeName(t));
  }
  function store(a, t, v) {
    chk(a, t.size, true);
    iz.fill(1, a, a + t.size);
    if (t.k === 'struct' || t.k === 'arr') { u8.set(v, a); return; }
    switch (t.k) {
      case 'int':
        if (t.size === 1) return dv.setUint8(a, v & 0xFF);
        if (t.size === 2) return dv.setUint16(a, v & 0xFFFF, true);
        if (t.size === 4) return dv.setUint32(a, v >>> 0, true);
        return dv.setBigUint64(a, BigInt.asUintN(64, BigInt(Math.trunc(v))), true);
      case 'float': return t.size === 4 ? dv.setFloat32(a, v, true) : dv.setFloat64(a, v, true);
      case 'ptr': return dv.setUint32(a, v >>> 0, true);
    }
    rerr(curLine, 'cannot store a value of type ' + typeName(t));
  }
  function cstr(a, max) {
    let s = '';
    for (let i = 0; ; i++) {
      if (max != null && i >= max) return s;
      chk(a + i, 1, false);
      const b = u8[a + i];
      if (!b) return s;
      s += String.fromCharCode(b);
      if (i > 1000000) rerr(curLine, 'string has no terminating \\0');
    }
  }
  function cstrChecked(a, fname) {
    if (a === 0) rerr(curLine, fname + ' was given a NULL pointer instead of a string.');
    let s = '';
    for (let i = 0; ; i++) {
      const s0 = sh[a + i];
      if (s0 !== 1 && s0 !== 2) {
        const al = findAlloc(a, true);
        if (al && i > 0) rerr(curLine, fname + ' kept reading past the end of ' + al.name + ' without finding the terminating \\0 byte. Every C string must end with \\0.');
        badAccess(a + i, 1, false);
      }
      const b = u8[a + i];
      if (!b) return s;
      s += String.fromCharCode(b);
    }
  }

  // stack
  let sp = STACKTOP;
  function stackAlloc(size, align, name, type, fn) {
    sp -= size; sp = Math.floor(sp / Math.max(align, 4)) * Math.max(align, 4);
    if (sp < STACKLIMIT) rerr(curLine, 'stack overflow: the stack ran out of space. This usually means a function calls itself forever (recursion without a stopping case) or an array on the stack is too big.');
    const al = { addr: sp, size, name, kind: 'stack', alive: true, type, fn };
    allocs.push(al); mark(sp, size, 1); u8.fill(0xCC, sp, sp + size); iz.fill(0, sp, sp + size);
    return al;
  }
  // data
  let dataTop = DATA, rdataTop = RDATA;
  const strPool = new Map();
  function strLit(bytes) {
    const key = bytes.join(',');
    if (strPool.has(key)) return strPool.get(key);
    const a = rdataTop; rdataTop += bytes.length + 1; rdataTop = Math.ceil(rdataTop / 4) * 4;
    u8.set(bytes, a); u8[a + bytes.length] = 0;
    mark(a, bytes.length + 1, 2); iz.fill(1, a, a + bytes.length + 1);
    allocs.push({ addr: a, size: bytes.length + 1, name: 'string literal', kind: 'string', alive: true, type: arrOf(T.char, bytes.length + 1) });
    strPool.set(key, a);
    return a;
  }
  function dataAlloc(size, align, name, type) {
    dataTop = Math.ceil(dataTop / Math.max(align, 4)) * Math.max(align, 4);
    const a = dataTop; dataTop += Math.max(size, 1);
    const al = { addr: a, size, name, kind: 'global', alive: true, type };
    allocs.push(al); mark(a, size, 1); iz.fill(1, a, a + size);
    return al;
  }
  // heap
  let heapTop = HEAP0;
  function heapAlloc(size, line, how) {
    if (size < 0 || size > 0x400000) return 0;
    const a = Math.ceil((heapTop + 8) / 16) * 16;
    if (a + size >= HEAPEND) return 0;
    heapTop = a + size;
    const al = { addr: a, size, name: 'heap block ' + hex(a), kind: 'heap', alive: true, line, how };
    allocs.push(al); heapBlocks.push(al);
    if (size) { mark(a, size, 1); u8.fill(0xCD, a, a + size); iz.fill(0, a, a + size); }
    return a;
  }
  function heapFree(a, fname) {
    if (a === 0) return;
    const al = heapBlocks.find((b) => b.addr === a);
    if (!al) {
      const inside = heapBlocks.find((b) => a > b.addr && a < b.addr + b.size);
      if (inside) rerr(curLine, fname + '() must get the exact address that malloc returned, not an address in the middle of the block (' + (a - inside.addr) + ' bytes in).');
      const any = findAlloc(a, true);
      rerr(curLine, fname + '() can only release memory from malloc/calloc/realloc. ' + (any ? any.name + ' lives on the ' + (any.kind === 'stack' ? 'stack' : 'data section') + ' and is cleaned up automatically.' : hex(a) + ' is not a heap block.'));
    }
    if (!al.alive) rerr(curLine, 'double free: this heap block was already released with free(). Set the pointer to NULL after you free it.');
    al.alive = false; al.freedLine = curLine;
    if (al.size) { mark(a, al.size, 3); u8.fill(0xDD, a, a + al.size); }
  }

  // FILE objects
  const FILEA = { stdin: FILES, stdout: FILES + 32, stderr: FILES + 64 };
  mark(FILES, 96, 2);

  /* ---- value helpers ---- */
  function norm(t, v) {
    switch (t.k) {
      case 'int':
        if (t.isBool) return v ? 1 : 0;
        if (typeof v !== 'number') v = Number(v);
        if (!isFinite(v)) v = 0;
        v = Math.trunc(v);
        if (t.size === 4) return t.signed ? v | 0 : v >>> 0;
        if (t.size === 1) return t.signed ? (v << 24) >> 24 : v & 0xFF;
        if (t.size === 2) return t.signed ? (v << 16) >> 16 : v & 0xFFFF;
        return Number(t.signed ? BigInt.asIntN(64, BigInt(v)) : BigInt.asUintN(64, BigInt(v)));
      case 'float': return t.size === 4 ? Math.fround(v) : +v;
      case 'ptr': return Math.trunc(v) >>> 0;
    }
    return v;
  }
  const V = (t, v) => ({ t, v });
  function promote(t) { if (t.k === 'int' && t.size < 4) return T.int; return unconst(t); }
  function common(a, b) {
    if (a.k === 'float' || b.k === 'float') return (a.size === 8 && a.k === 'float') || (b.size === 8 && b.k === 'float') ? T.double : (a.k === 'float' && b.k === 'float') ? T.float : (a.k === 'float' ? (a.size === 8 ? T.double : T.float) : (b.size === 8 ? T.double : T.float));
    a = promote(a); b = promote(b);
    if (a.size === 8 || b.size === 8) return ((a.size === 8 && !a.signed) || (b.size === 8 && !b.signed)) ? T.ullong : T.llong;
    if (!a.signed || !b.signed) return T.uint;
    return T.int;
  }
  function convert(val, t, line, ctx) {
    const f = val.t;
    if (t.k === 'void') return V(T.void, 0);
    if (t.k === 'struct') {
      if (f.k !== 'struct' || f.id !== t.id) rerr(line, 'cannot use ' + aT(f) + ' where ' + aT(t) + ' is expected');
      return val;
    }
    if (t.k === 'ptr') {
      if (f.k === 'ptr' || f.k === 'int') return V(t, norm(t, val.v));
      if (f.k === 'float') rerr(line, 'cannot convert ' + aT(f) + ' into a pointer');
      rerr(line, 'cannot convert ' + typeName(f) + ' to ' + typeName(t));
    }
    if (t.k === 'int' || t.k === 'float') {
      if (f.k === 'struct') rerr(line, 'cannot use a whole struct as a number' + (ctx ? ' (' + ctx + ')' : '') + '. Pick a member with . or ->');
      if (f.k === 'void') rerr(line, 'a void expression has no value');
      if (t.k === 'int' && f.k === 'float') { if (t.isBool) return V(t, val.v ? 1 : 0); return V(t, norm(t, Math.trunc(val.v))); }
      return V(t, norm(t, val.v));
    }
    rerr(line, 'cannot convert ' + typeName(f) + ' to ' + typeName(t));
  }
  const truthy = (val) => val.t.k === 'struct' ? rerr(curLine, 'a struct cannot be used as a condition') : val.v !== 0;

  /* ---- program setup ---- */
  let prog;
  try {
    const lexed = lex(source);
    const pp = preprocess(lexed);
    prog = parse(pp.toks, pp.included);
  } catch (e) {
    if (e instanceof CError) { result.error = { kind: e.kind, line: e.line, msg: e.message }; return result; }
    throw e;
  }

  const funcs = new Map();
  const funcByAddr = new Map();
  let fnAddr = TEXT;
  for (const f of prog.funcs) {
    if (funcs.has(f.name)) { result.error = { kind: 'compile', line: f.line, msg: 'the function ' + f.name + ' is defined twice' }; return result; }
    f.addr = fnAddr; fnAddr += 0x30; funcs.set(f.name, f); funcByAddr.set(f.addr, f);
  }
  const builtinAddr = new Map();
  function builtinFnAddr(name) { if (!builtinAddr.has(name)) { const a = fnAddr; fnAddr += 0x10; builtinAddr.set(name, a); funcByAddr.set(a, { builtin: name }); } return builtinAddr.get(name); }
  const protos = new Map();
  for (const g of prog.globals) if (g.n === 'proto') protos.set(g.name, g);
  for (const [nm, p] of protos) if (!funcs.has(nm) && !BUILTINS[nm]) { /* prototype without definition: only an error if called */ }

  const globalsScope = new Map();
  const callStack = [];
  let frame = null;

  function lookup(name, line) {
    if (frame) for (let i = frame.scopes.length - 1; i >= 0; i--) { const b = frame.scopes[i].get(name); if (b) return b; }
    const g = globalsScope.get(name);
    if (g) return g;
    if (funcs.has(name)) return { kind: 'fn', f: funcs.get(name) };
    if (protos.has(name)) return { kind: 'proto', p: protos.get(name) };
    if (BUILTINS[name]) return { kind: 'builtin', name };
    rerr(line, "'" + name + "' is not declared");
  }

  /* ---- static typing for sizeof ---- */
  function typeOf(e) {
    switch (e.n) {
      case 'num': return e.fl ? (e.f32 ? T.float : T.double) : e.ch ? T.int : (e.lng >= 2 ? (e.uns ? T.ullong : T.llong) : (e.uns || (e.hex && e.v > 0x7FFFFFFF)) ? T.uint : (e.v > 0x7FFFFFFF ? T.llong : T.int));
      case 'str': return arrOf(T.char, e.bytes.length + 1);
      case 'id': { const b = lookup(e.name, e.line); if (b.kind === 'var') return b.t; if (b.kind === 'fn') return b.f.type; if (b.kind === 'proto') return b.p.type; if (b.kind === 'builtin') return ['stdin', 'stdout', 'stderr'].includes(e.name) ? ptrTo(T.void) : fnType(T.int, [], true); return T.int; }
      case 'index': { const a = decayT(typeOf(e.a)), i = decayT(typeOf(e.i)); const p = isPtr(a) ? a : i; if (!isPtr(p)) rerr(e.line, 'subscript [ ] needs an array or pointer'); return p.to; }
      case 'deref': { const a = decayT(typeOf(e.a)); if (a.k === 'ptr') return a.to; if (a.k === 'fn') return a; rerr(e.line, 'cannot dereference ' + aT(a)); }
      case 'addr': { const a = typeOf(e.a); return ptrTo(a); }
      case 'dot': { const s = typeOf(e.a); return fieldOf(s, e.f, e.line).type; }
      case 'arrow': { const p = decayT(typeOf(e.a)); if (!isPtr(p)) rerr(e.line, '-> needs a pointer to a struct'); return fieldOf(p.to, e.f, e.line).type; }
      case 'cast': return e.type;
      case 'sizeoft': case 'sizeofe': case 'offsetof': return T.uint;
      case 'call': { const ft = decayT(typeOf(e.f)); const fty = ft.k === 'ptr' ? ft.to : ft; return fty.k === 'fn' ? fty.ret : T.int; }
      case 'assign': return typeOf(e.a);
      case 'pre': case 'post': return typeOf(e.a);
      case 'comma': return typeOf(e.b);
      case 'cond': { const a = decayT(typeOf(e.a)), b = decayT(typeOf(e.b)); return isArith(a) && isArith(b) ? common(a, b) : a; }
      case 'un': { if (e.op === '!') return T.int; const a = typeOf(e.a); return isArith(a) ? promote(a) : a; }
      case 'bin': {
        if (['<', '>', '<=', '>=', '==', '!=', '&&', '||'].includes(e.op)) return T.int;
        const a = decayT(typeOf(e.a)), b = decayT(typeOf(e.b));
        if (e.op === '-' && isPtr(a) && isPtr(b)) return T.int;
        if (isPtr(a)) return a; if (isPtr(b)) return b;
        if (e.op === '<<' || e.op === '>>') return promote(a);
        return common(a, b);
      }
    }
    return T.int;
  }
  function decayT(t) { if (t.k === 'arr') return ptrTo(t.of); if (t.k === 'fn') return ptrTo(t); return t; }
  function fieldOf(st, f, line) {
    if (st.k !== 'struct') rerr(line, '"' + f + '" is used as a member, but the value is ' + aT(st) + ', not a struct' + (st.k === 'ptr' && st.to.k === 'struct' ? '. Use -> for a pointer to a struct' : ''));
    if (!st.complete) rerr(line, typeName(st) + ' is incomplete here');
    const fl = st.fields.find((x) => x.name === f);
    if (!fl) rerr(line, typeName(st) + ' has no member named ' + f + '. Its members are: ' + st.fields.map((x) => x.name).join(', '));
    return fl;
  }
  function resolveType(t) {
    if (t.k === 'arr') {
      let len = t.len;
      if (t.lenExpr) { const v = rval(t.lenExpr); len = v.v; if (len <= 0) rerr(curLine, 'array size must be positive, got ' + len); }
      const of = resolveType(t.of);
      if (len === t.len && of === t.of) return t;
      const r = arrOf(of, len); if (t.cnst) r.cnst = true; return r;
    }
    return t;
  }

  /* ---- lvalues and rvalues ---- */
  function lval(e) {
    curLine = e.line;
    switch (e.n) {
      case 'id': {
        const b = lookup(e.name, e.line);
        if (b.kind === 'var') return { t: b.t, a: b.addr, name: e.name };
        if (b.kind === 'fn' || b.kind === 'proto') return { t: b.kind === 'fn' ? b.f.type : b.p.type, fn: e.name };
        if (b.kind === 'enum') rerr(e.line, e.name + ' is a constant and cannot be changed');
        rerr(e.line, e.name + ' cannot be used here');
      }
      case 'deref': {
        const p = rval(e.a);
        if (p.t.k === 'ptr') {
          if (p.t.to.k === 'void') rerr(e.line, 'you cannot dereference a void *: the compiler does not know what type lives there. Cast it first, for example *(int *)ptr');
          if (p.t.to.k === 'fn') return { t: p.t.to, fnaddr: p.v };
          if (p.t.to.k === 'struct' && !p.t.to.complete) rerr(e.line, 'cannot dereference a pointer to an incomplete struct');
          return { t: p.t.to, a: p.v };
        }
        if (p.t.k === 'fn') return { t: p.t, fnaddr: p.v };
        rerr(e.line, 'the * operator needs a pointer, but this is ' + aT(p.t) + '. Did you mean to use a pointer variable here?');
      }
      case 'index': {
        let a = rval(e.a), i = rval(e.i);
        if (!isPtr(a.t) && isPtr(i.t)) { const tmp = a; a = i; i = tmp; }
        if (!isPtr(a.t)) rerr(e.line, '[ ] needs an array or a pointer on the left, but this is ' + aT(a.t));
        if (!isInt(i.t)) rerr(e.line, 'an array index must be a whole number, but this is ' + aT(i.t));
        if (a.t.to.k === 'void') rerr(e.line, 'you cannot index a void *. Cast it to a real pointer type first');
        const addr = (a.v + i.v * a.t.to.size) >>> 0;
        const al = findAlloc(a.v, true);
        if (al && al.kind !== 'string' && (addr < al.addr || addr + a.t.to.size > al.addr + al.size)) {
          const nEl = Math.floor(al.size / a.t.to.size);
          const ix = Math.round((addr - al.addr) / a.t.to.size);
          const start = al.type && al.type.k === 'arr' && a.v === al.addr;
          rerr(e.line, 'out of bounds: ' + exprText(e) + ' uses index ' + (start ? ix : i.v) + ', but ' + (al.kind === 'heap' ? 'this heap block' : al.name) + ' only holds ' + nEl + ' element' + (nEl === 1 ? '' : 's') + ' (valid indexes 0 to ' + (nEl - 1) + ')' + (start ? '' : ' from where the pointer starts') + '. C does not check array bounds, so in a real program this silently reads or overwrites other memory (a buffer overflow).');
        }
        return { t: a.t.to, a: addr };
      }
      case 'dot': {
        const base = lval(e.a);
        const fl = fieldOf(base.t, e.f, e.line);
        let t = fl.type; if (base.t.cnst) t = constOf(t);
        if (base.tmp) return { t, a: null, tmpBytes: base.tmpBytes.slice(fl.off, fl.off + t.size) };
        return { t, a: base.a + fl.off };
      }
      case 'arrow': {
        const p = rval(e.a);
        if (!isPtr(p.t)) rerr(e.line, '-> needs a pointer to a struct on the left, but this is ' + aT(p.t) + (p.t.k === 'struct' ? '. Use . for a struct variable' : ''));
        const fl = fieldOf(p.t.to, e.f, e.line);
        let t = fl.type; if (p.t.to.cnst) t = constOf(t);
        if (p.v === 0) rerr(e.line, 'NULL pointer dereference: ' + exprText(e.a) + ' is NULL, so ' + exprText(e.a) + '->' + e.f + ' has nothing to read.');
        return { t, a: (p.v + fl.off) >>> 0 };
      }
      case 'str': { const a = strLit(e.bytes); return { t: arrOf(T.char, e.bytes.length + 1), a }; }
      case 'call': {
        const v = rval(e);
        if (v.t.k === 'struct') return { t: v.t, tmp: true, tmpBytes: v.v };
        break;
      }
      case 'cast': rerr(e.line, 'the result of a cast is a value, not a variable, so it cannot be assigned to');
    }
    if (e.n === 'addr') rerr(e.line, '&x gives an address (a value). You cannot store something into an address expression like &i.');
    if (e.n === 'post' || e.n === 'pre') rerr(e.line, 'the result of ++ or -- is a value, not a variable');
    rerr(e.line, 'this expression is a value, not a variable you can store into');
  }
  function exprText(e) {
    switch (e.n) {
      case 'id': return e.name; case 'num': return String(e.v);
      case 'deref': return '*' + exprText(e.a); case 'addr': return '&' + exprText(e.a);
      case 'index': return exprText(e.a) + '[' + exprText(e.i) + ']';
      case 'dot': return exprText(e.a) + '.' + e.f; case 'arrow': return exprText(e.a) + '->' + e.f;
      case 'call': return exprText(e.f) + '(...)';
    }
    return 'the pointer';
  }
  function readL(l) {
    if (l.fn) { const f = funcs.get(l.fn); return V(ptrTo(l.t), f ? f.addr : builtinFnAddr(l.fn)); }
    if (l.fnaddr !== undefined) return V(ptrTo(l.t), l.fnaddr);
    if (l.tmpBytes) { const t = l.t; if (t.k === 'struct') return V(t, l.tmpBytes); const d = new DataView(l.tmpBytes.buffer, l.tmpBytes.byteOffset); return V(t, t.k === 'float' ? (t.size === 4 ? d.getFloat32(0, true) : d.getFloat64(0, true)) : t.k === 'ptr' ? d.getUint32(0, true) : t.size === 1 ? (t.signed ? d.getInt8(0) : d.getUint8(0)) : t.size === 2 ? (t.signed ? d.getInt16(0, true) : d.getUint16(0, true)) : (t.signed ? d.getInt32(0, true) : d.getUint32(0, true))); }
    if (l.t.k === 'arr') return V(ptrTo(l.t.of), l.a); // decay
    if (l.t.k === 'fn') return V(ptrTo(l.t), l.a);
    return V(unconst(l.t), load(l.a, l.t));
  }
  function writeL(l, val, e, op) {
    if (l.fn || l.fnaddr !== undefined) rerr(e.line, 'a function name cannot be assigned to');
    if (l.t.k === 'arr') rerr(e.line, 'an array name cannot be changed or assigned to' + (op === '++' || op === '--' ? ' (arr' + op + ' is not allowed). Use a separate pointer: int *p = arr; p' + op + ';' : '. To copy arrays, copy element by element (or memcpy; strcpy for strings).'));
    if (l.tmpBytes) rerr(e.line, 'cannot assign to a temporary value');
    if (l.t.cnst) rerr(e.line, exprText(e.a || e) + ' is read-only (const), so it cannot be changed' + (e.a && (e.a.n === 'deref' || e.a.n === 'arrow' || e.a.n === 'index') ? ' through this pointer to const' : '') + '.');
    const v = convert(val, unconst(l.t), e.line);
    store(l.a, l.t, v.v);
    return v;
  }

  function rval(e) {
    curLine = e.line;
    switch (e.n) {
      case 'num': {
        const t = typeOf(e);
        return V(t, e.fl ? (e.f32 ? Math.fround(e.v) : e.v) : norm(t, e.v));
      }
      case 'str': return V(ptrTo(T.char), strLit(e.bytes));
      case 'id': {
        const b = lookup(e.name, e.line);
        if (b.kind === 'var') return readL({ t: b.t, a: b.addr });
        if (b.kind === 'enum') return V(T.int, b.v);
        if (b.kind === 'fn') return V(ptrTo(b.f.type), b.f.addr);
        if (b.kind === 'proto') { const f = funcs.get(e.name); if (!f) rerr(e.line, 'the function ' + e.name + ' is declared but never defined'); return V(ptrTo(f.type), f.addr); }
        if (b.kind === 'builtin') { if (FILEA[e.name]) return V(ptrTo(T.void), FILEA[e.name]); return V(ptrTo(fnType(T.int, [], true)), builtinFnAddr(e.name)); }
        break;
      }
      case 'index': case 'deref': case 'dot': case 'arrow': return readL(lval(e));
      case 'addr': {
        if (e.a.n === 'deref') { const p = rval(e.a.a); return p; }
        const l = lval(e.a);
        if (l.fn) return readL(l);
        if (l.tmpBytes) rerr(e.line, 'cannot take the address of a temporary value');
        if (e.a.n === 'id' && l.t.k === 'arr') return V(ptrTo(l.t), l.a);
        return V(ptrTo(l.t), l.a);
      }
      case 'sizeoft': return V(T.uint, sizeOfTypeR(resolveType(e.type), e.line));
      case 'sizeofe': { const t = e.a.n === 'id' ? lookupType(e.a) : typeOf(e.a); return V(T.uint, sizeOfTypeR(t, e.line)); }
      case 'offsetof': return V(T.uint, e.v);
      case 'cast': {
        const t = resolveType(e.type);
        const v = rval(e.a);
        if (t.k === 'void') return V(T.void, 0);
        if (v.t.k === 'float' && t.k === 'ptr') rerr(e.line, 'cannot cast a floating-point value to a pointer');
        if (t.k === 'struct' || t.k === 'arr') rerr(e.line, 'cannot cast to ' + typeName(t));
        return convert(v, unconst(t), e.line);
      }
      case 'un': {
        const v = rval(e.a);
        if (e.op === '!') return V(T.int, truthy(v) ? 0 : 1);
        if (!isArith(v.t)) rerr(e.line, 'the ' + e.op + ' operator needs a number, but this is ' + aT(v.t));
        if (e.op === '~' && v.t.k === 'float') rerr(e.line, '~ only works on whole numbers');
        const t = promote(v.t);
        if (e.op === '-') return V(t, norm(t, -v.v));
        if (e.op === '+') return V(t, norm(t, v.v));
        if (t.size === 8) return V(t, Number(t.signed ? BigInt.asIntN(64, ~BigInt(v.v)) : BigInt.asUintN(64, ~BigInt(v.v))));
        return V(t, norm(t, ~v.v));
      }
      case 'bin': return binop(e);
      case 'assign': {
        const l = lval(e.a);
        if (e.op === '=') {
          const r = rval(e.b);
          if (l.t.k === 'struct') { if (l.t.cnst) rerr(e.line, exprText(e.a) + ' is const'); if (r.t.k !== 'struct' || r.t.id !== l.t.id) rerr(e.line, 'cannot assign ' + aT(r.t) + ' to ' + aT(l.t)); store(l.a, l.t, r.v); return r; }
          if (l.t.cnst && !l.fn) writeL(l, r, e);
          checkPtrAssign(l.t, r, e);
          return writeL(l, r, e);
        }
        const cur = readL(l);
        const r = rval(e.b);
        const res = arith(e.op.slice(0, -1), cur, r, e);
        return writeL(l, res, e);
      }
      case 'pre': case 'post': {
        const l = lval(e.a);
        if (l.t.k === 'arr') writeL(l, V(T.int, 0), e, e.op);
        const cur = readL(l);
        let nv;
        if (isPtr(cur.t)) { if (cur.t.to.k === 'void') rerr(e.line, 'you cannot do ' + e.op + ' on a void * in standard C (the size of void is unknown). Cast it to char * or a real type first.'); nv = V(cur.t, norm(cur.t, cur.v + (e.op === '++' ? 1 : -1) * cur.t.to.size)); }
        else if (isArith(cur.t)) nv = V(cur.t, norm(cur.t, cur.v + (e.op === '++' ? 1 : -1)));
        else rerr(e.line, e.op + ' needs a number or a pointer');
        writeL(l, nv, e, e.op);
        return e.n === 'pre' ? nv : cur;
      }
      case 'comma': rval(e.a); return rval(e.b);
      case 'cond': {
        const c = rval(e.c);
        const which = truthy(c) ? e.a : e.b;
        const v = rval(which);
        const ta = decayT(typeOf(e.a)), tb = decayT(typeOf(e.b));
        if (isArith(ta) && isArith(tb)) return convert(v, common(ta, tb), e.line);
        return v;
      }
      case 'call': return call(e);
    }
    rerr(e.line, 'unsupported expression');
  }
  function lookupType(e) { const b = lookup(e.name, e.line); if (b.kind === 'var') return b.t; return typeOf(e); }
  function sizeOfTypeR(t, ln) {
    if (t.k === 'fn') rerr(ln, 'sizeof cannot be used on a function');
    if (t.k === 'struct' && !t.complete) rerr(ln, 'sizeof needs a complete struct type');
    if (t.k === 'void') return 1;
    return t.size;
  }
  function checkPtrAssign(lt, r, e) {
    if (lt.k === 'ptr' && r.t.k === 'int' && r.v !== 0 && e.b.n !== 'cast') rerr(e.line, 'assigning the number ' + r.v + ' to a pointer. A pointer must hold an address, such as &x. (If you really mean an address, cast it: (int *)0x1000.)');
    if (lt.k === 'int' && r.t.k === 'ptr' && e.b.n !== 'cast') rerr(e.line, 'assigning a pointer (an address) to the ' + typeName(lt) + ' ' + exprText(e.a) + '. Did you forget the * to read the value it points to?');
    if (lt.k === 'ptr' && r.t.k === 'ptr' && r.t.to.cnst && !lt.to.cnst && e.b.n !== 'cast') rerr(e.line, 'this would drop the const: the right side is a pointer to const (' + typeName(r.t) + '), but ' + exprText(e.a) + ' is ' + aT(lt) + ' that would allow changes. gcc warns: "assignment discards const qualifier".');
    if (lt.k === 'ptr' && r.t.k === 'ptr' && e.b.n !== 'cast' && lt.to.k !== 'void' && r.t.to.k !== 'void' && r.v !== 0) {
      const a = unconst(lt.to), b = unconst(r.t.to);
      const same = a === b || (a.k === b.k && a.k !== 'struct' && a.k !== 'ptr' && a.k !== 'fn' && a.size === b.size && a.signed === b.signed && a.k !== 'arr') || (a.k === 'struct' && b.k === 'struct' && a.id === b.id) || (a.k === 'ptr' && b.k === 'ptr') || (a.k === 'fn' && b.k === 'fn') || (a.k === 'arr' && b.k === 'arr');
      if (!same) rerr(e.line, 'incompatible pointer types: assigning ' + aT(r.t) + ' to ' + aT(lt) + '. They point to different types, so reading through it would misread the bytes. Use a cast only if you are sure.');
    }
  }
  function arith(op, a, b, e) {
    a = a.t.k === 'arr' ? V(ptrTo(a.t.of), a.v) : a;
    if (isPtr(a.t) || isPtr(b.t)) {
      if (op === '+' || op === '-') {
        if (isPtr(a.t) && isPtr(b.t)) {
          if (op === '+') rerr(e.line, 'two pointers cannot be added together (only subtracted)');
          const sz = a.t.to.k === 'void' ? 1 : a.t.to.size;
          return V(T.int, ((a.v - b.v) / sz) | 0);
        }
        const p = isPtr(a.t) ? a : b, n = isPtr(a.t) ? b : a;
        if (op === '-' && isPtr(b.t)) rerr(e.line, 'cannot subtract a pointer from a number');
        if (!isInt(n.t)) rerr(e.line, 'pointer arithmetic needs a whole number, not ' + aT(n.t));
        if (p.t.to.k === 'void') rerr(e.line, 'arithmetic on a void * is not allowed in standard C because void has no size. Cast it to (char *) to move byte by byte.');
        if (p.t.to.k === 'fn') rerr(e.line, 'arithmetic on a function pointer is not allowed');
        return V(p.t, norm(p.t, p.v + (op === '+' ? 1 : -1) * n.v * p.t.to.size));
      }
      if (['<', '>', '<=', '>=', '==', '!='].includes(op)) {
        const x = a.v >>> 0, y = b.v >>> 0;
        return V(T.int, +({ '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y, '==': x === y, '!=': x !== y })[op]);
      }
      if (op === '&&') return V(T.int, +(truthy(a) && truthy(b)));
      if (op === '||') return V(T.int, +(truthy(a) || truthy(b)));
      rerr(e.line, 'the ' + op + ' operator does not work on pointers');
    }
    if (!isArith(a.t) || !isArith(b.t)) rerr(e.line, 'the ' + op + ' operator needs numbers, but got ' + typeName(a.t) + ' and ' + typeName(b.t));
    if (op === '<<' || op === '>>') {
      if (a.t.k === 'float' || b.t.k === 'float') rerr(e.line, 'shifts only work on whole numbers');
      const t = promote(a.t);
      if (t.size === 8) { const x = BigInt(a.v), n = BigInt(b.v & 63); return V(t, Number(op === '<<' ? (t.signed ? BigInt.asIntN(64, x << n) : BigInt.asUintN(64, x << n)) : (t.signed ? x >> n : BigInt.asUintN(64, x) >> n))); }
      const n = b.v & 31;
      if (op === '<<') return V(t, norm(t, a.v << n));
      return V(t, t.signed ? (a.v >> n) : norm(t, (a.v >>> 0) >>> n));
    }
    const t = common(a.t, b.t);
    const x = convert(a, t, e.line).v, y = convert(b, t, e.line).v;
    if (['<', '>', '<=', '>=', '==', '!='].includes(op)) return V(T.int, +({ '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y, '==': x === y, '!=': x !== y })[op]);
    if (t.k === 'float') {
      switch (op) {
        case '+': return V(t, norm(t, x + y)); case '-': return V(t, norm(t, x - y));
        case '*': return V(t, norm(t, x * y)); case '/': return V(t, norm(t, x / y));
        case '%': rerr(e.line, '% only works on whole numbers. For decimals, use fmod() from <math.h>');
        default: rerr(e.line, 'the ' + op + ' operator only works on whole numbers, not ' + typeName(t));
      }
    }
    if ((op === '/' || op === '%') && y === 0) rerr(e.line, 'division by zero. In a real program this crashes (on x86 the div instruction raises an exception).');
    if (t.size === 8) {
      const X = BigInt(x), Y = BigInt(y); let r;
      switch (op) { case '+': r = X + Y; break; case '-': r = X - Y; break; case '*': r = X * Y; break; case '/': r = X / Y; break; case '%': r = X % Y; break; case '&': r = X & Y; break; case '|': r = X | Y; break; case '^': r = X ^ Y; break; }
      return V(t, Number(t.signed ? BigInt.asIntN(64, r) : BigInt.asUintN(64, r)));
    }
    switch (op) {
      case '+': return V(t, norm(t, x + y)); case '-': return V(t, norm(t, x - y));
      case '*': return V(t, norm(t, Math.imul(x, y)));
      case '/': return V(t, norm(t, Math.trunc(x / y)));
      case '%': return V(t, norm(t, x % y));
      case '&': return V(t, norm(t, x & y)); case '|': return V(t, norm(t, x | y)); case '^': return V(t, norm(t, x ^ y));
    }
    rerr(e.line, 'unknown operator ' + op);
  }
  function binop(e) {
    if (e.op === '&&') { const a = rval(e.a); if (!truthy(a)) return V(T.int, 0); return V(T.int, truthy(rval(e.b)) ? 1 : 0); }
    if (e.op === '||') { const a = rval(e.a); if (truthy(a)) return V(T.int, 1); return V(T.int, truthy(rval(e.b)) ? 1 : 0); }
    const a = rval(e.a), b = rval(e.b);
    curLine = e.line;
    return arith(e.op, a, b, e);
  }

  /* ---- functions ---- */
  let depth = 0;
  function callUser(f, args, line, callerName) {
    const ft = f.type;
    if (!ft.variadic && args.length !== ft.params.length && !(f.pnames.length === 0)) rerr(line, f.name + '() expects ' + ft.params.length + ' argument' + (ft.params.length === 1 ? '' : 's') + ' but got ' + args.length);
    if (++depth > 1500) rerr(line, 'stack overflow: ' + f.name + '() was called ' + depth + ' times without returning. A recursive function needs a base case that stops it.');
    const conv = args.map((a, i) => ft.params[i] ? (ft.params[i].k === 'struct' ? convert(a, ft.params[i], line) : (checkArgPtr(ft.params[i], a, line, f.name, i), convert(a, ft.params[i], line))) : a);
    const savedSp = sp;
    const fr = { name: f.name, f, scopes: [new Map()], vars: [], line: f.line, sp0: sp, ebp: 0, callLine: line };
    // push arguments right to left like cdecl
    const slots = [];
    for (let i = conv.length - 1; i >= 0; i--) {
      const t = ft.params[i] || conv[i].t;
      const sz = Math.ceil(t.size / 4) * 4;
      const al = stackAlloc(sz, 4, f.pnames[i] || 'arg' + i, t, f.name);
      al.size = t.size; mark(al.addr + t.size, sz - t.size, 0);
      slots[i] = al;
    }
    const ret = stackAlloc(4, 4, 'return address', T.uint, f.name); dv.setUint32(ret.addr, (frame ? frame.f.addr + 0x10 : 0x00401E0D) >>> 0, true); iz.fill(1, ret.addr, ret.addr + 4); mark(ret.addr, 4, 2); ret.special = 'ret';
    const ebp = stackAlloc(4, 4, 'saved EBP', T.uint, f.name); dv.setUint32(ebp.addr, frame ? frame.ebp : 0, true); iz.fill(1, ebp.addr, ebp.addr + 4); mark(ebp.addr, 4, 2); ebp.special = 'ebp';
    fr.ebp = ebp.addr; fr.special = [ret, ebp];
    for (let i = 0; i < conv.length; i++) {
      const al = slots[i]; const t = ft.params[i] || conv[i].t;
      store(al.addr, t, conv[i].v);
      if (f.pnames[i]) { fr.scopes[0].set(f.pnames[i], { kind: 'var', t, addr: al.addr, al }); fr.vars.push({ name: f.pnames[i], t, al, param: true }); }
    }
    const prev = frame; frame = fr; callStack.push(fr);
    let r;
    try {
      r = execBlock(f.body, false);
      if (r && r.ret) {
        snap(f.end, 'return');
      } else snap(f.end, 'end');
    } finally {
      callStack.pop(); frame = prev;
      for (const al of allocs) if (al.alive && al.kind === 'stack' && al.addr < savedSp && al.addr >= sp) { al.alive = false; }
      for (const s of fr.special) mark(s.addr, 4, 0);
      for (const v of fr.vars) if (!v.isStatic) mark(v.al.addr, v.al.size, 0);
      for (const al of fr.locals || []) mark(al.addr, al.size, 0);
      sp = savedSp; depth--;
      pruneDead();
    }
    const rt = ft.ret;
    if (rt.k === 'void') return V(T.void, 0);
    if (r && r.ret) {
      if (!r.val) { if (f.name === 'main') return V(T.int, 0); rerr(f.end, f.name + '() must return ' + aT(rt) + ' value'); }
      if (rt.k === 'struct') return convert(r.val, rt, f.end);
      return convert(r.val, unconst(rt), f.end);
    }
    if (f.name === 'main') return V(T.int, 0);
    return V(unconst(rt), 0);
  }
  function pruneDead() { if (allocs.length > 20000) { for (let i = allocs.length - 1; i >= 0; i--) if (!allocs[i].alive && allocs[i].kind === 'stack') allocs.splice(i, 1); } }
  function checkArgPtr(pt, a, line, fname, i) {
    if (pt.k === 'ptr' && a.t.k === 'int' && a.v !== 0) rerr(line, 'argument ' + (i + 1) + ' of ' + fname + '() must be a pointer (' + typeName(pt) + '), but you passed the number ' + a.v + '. Did you forget the & ?');
    if (pt.k === 'int' && a.t.k === 'ptr') rerr(line, 'argument ' + (i + 1) + ' of ' + fname + '() must be ' + aT(pt) + ', but you passed a pointer. Did you mean *ptr?');
    if (pt.k === 'ptr' && a.t.k === 'ptr' && a.t.to.cnst && !pt.to.cnst) rerr(line, 'argument ' + (i + 1) + ' of ' + fname + '() would drop the const of ' + aT(a.t));
  }

  function call(e) {
    let target;
    if (e.f.n === 'id') {
      const b = lookup(e.f.name, e.line);
      if (b.kind === 'builtin') return builtin(e.f.name, e.args, e.line);
      if (b.kind === 'fn') target = b.f;
      else if (b.kind === 'proto') { target = funcs.get(e.f.name); if (!target) rerr(e.line, 'the function ' + e.f.name + ' is declared but its body is never written'); }
    }
    if (!target) {
      const fv = rval(e.f);
      let ft = fv.t; if (ft.k === 'ptr') ft = ft.to;
      if (ft.k !== 'fn') rerr(e.line, exprText(e.f) + ' is not a function or a function pointer, so it cannot be called with ( )');
      if (fv.v === 0) rerr(e.line, 'calling a NULL function pointer. In a real program this jumps to address 0 and crashes.');
      const f = funcByAddr.get(fv.v);
      if (!f) rerr(e.line, 'the function pointer holds ' + hex(fv.v) + ', which is not the address of any function. In x86 this is an indirect call (call eax) to a bad address.');
      if (f.builtin) return builtin(f.builtin, e.args, e.line);
      target = f;
    }
    const args = e.args.map((a) => rval(a));
    curLine = e.line;
    snap(e.line, 'call');
    const r = callUser(target, args, e.line);
    curLine = e.line;
    return r;
  }

  /* ---- builtins ---- */
  function argv(args, line) { return args.map((a) => rval(a)); }
  function needPtr(v, fname, i, line) { if (!isPtr(v.t)) rerr(line, 'argument ' + (i + 1) + ' of ' + fname + '() must be a pointer, but it is ' + aT(v.t)); return v.v; }
  function readStdinLine() { if (inPos >= stdin.length) return null; let j = stdin.indexOf('\n', inPos); if (j < 0) j = stdin.length - 1; const s = stdin.slice(inPos, j + 1); inPos = j + 1; return s; }
  function writeBytes(a, s) { for (let i = 0; i < s.length; i++) store(a + i, T.char, s.charCodeAt(i)); }

  function format(fmt, vals, fname, startIdx) {
    let res = '', ai = 0;
    const takeArg = (spec) => {
      if (ai >= vals.length) rerr(curLine, fname + ': the format string has a ' + spec + ' but no matching argument after it. Each % conversion needs one value. (In a real program it prints garbage from the stack.)');
      return vals[ai++];
    };
    for (let i = 0; i < fmt.length; i++) {
      const c = fmt[i];
      if (c !== '%') { res += c; continue; }
      const m = /^%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d*))?(hh|h|ll|l|z|t|j|L)?([diouxXcspfFeEgGn%])/.exec(fmt.slice(i));
      if (!m) rerr(curLine, fname + ': unknown or incomplete conversion in "' + fmt.slice(i, i + 4) + '"');
      i += m[0].length - 1;
      const flags = m[1], len = m[4] || '', conv = m[5];
      if (conv === '%') { res += '%'; continue; }
      let width = m[2] === '*' ? takeArg('*').v : m[2] ? +m[2] : 0;
      let prec = m[3] === undefined ? null : m[3] === '*' ? takeArg('*').v : m[3] === '' ? 0 : +m[3];
      let left = flags.includes('-'); if (width < 0) { left = true; width = -width; }
      const spec = '%' + len + conv;
      const a = takeArg(spec);
      const argN = startIdx + ai;
      let s = '';
      const typeErr = (want) => rerr(curLine, fname + ': ' + spec + ' expects ' + want + ', but argument ' + argN + ' is ' + aT(a.t) + '.');
      if ('di'.includes(conv)) {
        if (!isInt(a.t)) { if (a.t.k === 'float') typeErr('an int (use %f for a double)'); typeErr('an int'); }
        let v = a.v;
        if (len === 'hh') v = (v << 24) >> 24; else if (len === 'h') v = (v << 16) >> 16; else if (len === 'll' || len === 'j') v = a.t.size === 8 ? v : v; else v = a.t.size === 8 ? (len === 'l' || len === 'z' || len === 't' ? v | 0 : v | 0) : v | 0;
        if (len === 'll' && a.t.size === 8) v = a.v;
        let d = Math.abs(v).toString();
        if (prec !== null) d = (prec === 0 && v === 0) ? '' : d.padStart(prec, '0');
        const sign = v < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
        s = padNum(sign, d, width, left, flags.includes('0') && prec === null);
      } else if ('ouxX'.includes(conv)) {
        if (!isInt(a.t) && !(isPtr(a.t) && conv !== 'u')) { if (isPtr(a.t)) typeErr('an unsigned int (use %p for a pointer)'); typeErr('an unsigned int'); }
        let v;
        if (len === 'll' || len === 'j') v = a.t.size === 8 ? BigInt.asUintN(64, BigInt(a.v)) : BigInt(a.v >>> 0);
        else if (len === 'hh') v = BigInt(a.v & 0xFF); else if (len === 'h') v = BigInt(a.v & 0xFFFF);
        else v = BigInt(a.v >>> 0);
        let d = v.toString(conv === 'o' ? 8 : conv === 'u' ? 10 : 16); if (conv === 'X') d = d.toUpperCase();
        if (prec !== null) d = (prec === 0 && v === 0n) ? '' : d.padStart(prec, '0');
        let pre = '';
        if (flags.includes('#') && v !== 0n) pre = conv === 'x' ? '0x' : conv === 'X' ? '0X' : conv === 'o' ? '0' : '';
        s = padNum(pre, d, width, left, flags.includes('0') && prec === null);
      } else if (conv === 'c') {
        if (!isInt(a.t)) typeErr('a char');
        s = pad(String.fromCharCode(a.v & 0xFF), width, left);
      } else if (conv === 's') {
        if (!isPtr(a.t)) typeErr('a string (a char pointer or char array)' + (isInt(a.t) ? '. A single char needs %c' : ''));
        let str = prec !== null ? cstrN(a.v, prec, fname) : cstrChecked(a.v, fname + ' %s');
        s = pad(str, width, left);
      } else if (conv === 'p') {
        if (!isPtr(a.t)) typeErr('a pointer');
        s = pad(a.v === 0 ? '(nil)' : '0x' + (a.v >>> 0).toString(16), width, left);
      } else if ('fFeEgG'.includes(conv)) {
        if (a.t.k !== 'float') typeErr('a double (use %d for an int)');
        s = fmtFloat(a.v, conv, prec === null ? 6 : prec, flags);
        const neg = s[0] === '-'; const sign = neg ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
        if (neg) s = s.slice(1);
        s = padNum(sign, s, width, left, flags.includes('0') && isFinite(a.v));
      } else if (conv === 'n') rerr(curLine, '%n is not supported (it writes to memory and is a classic exploit vector)');
      res += s;
    }
    if (ai < vals.length && opts.strictArgs) { /* extra args are allowed in C */ }
    return res;
  }
  function cstrN(a, n, fname) { let s = ''; for (let i = 0; i < n; i++) { chk(a + i, 1, false); const b = u8[a + i]; if (!b) break; s += String.fromCharCode(b); } return s; }
  function pad(s, w, left) { if (s.length >= w) return s; return left ? s + ' '.repeat(w - s.length) : ' '.repeat(w - s.length) + s; }
  function padNum(sign, d, w, left, zero) {
    const len = sign.length + d.length;
    if (len >= w) return sign + d;
    if (left) return sign + d + ' '.repeat(w - len);
    if (zero) return sign + '0'.repeat(w - len) + d;
    return ' '.repeat(w - len) + sign + d;
  }
  function fmtFloat(v, conv, prec, flags) {
    if (isNaN(v)) return conv === conv.toUpperCase() ? 'NAN' : 'nan';
    if (!isFinite(v)) return (v < 0 ? '-' : '') + (conv === conv.toUpperCase() ? 'INF' : 'inf');
    const up = conv === 'E' || conv === 'G';
    const expo = (x, p) => { let s = x.toExponential(Math.min(p, 100)); let [mant, ex] = s.split('e'); let n = parseInt(ex, 10); return mant + (up ? 'E' : 'e') + (n < 0 ? '-' : '+') + String(Math.abs(n)).padStart(2, '0'); };
    const fixed = (x, p) => { if (Math.abs(x) >= 1e21) return BigInt(Math.round(x)).toString() + (p > 0 ? '.' + '0'.repeat(p) : ''); return x.toFixed(Math.min(p, 100)); };
    if (conv === 'f' || conv === 'F') { let s = fixed(v, prec); if (prec === 0 && flags.includes('#')) s += '.'; return s; }
    if (conv === 'e' || conv === 'E') return expo(v, prec);
    let P = prec === 0 ? 1 : prec;
    if (v === 0) { let s = (Object.is(v, -0) ? '-' : '') + '0'; if (flags.includes('#')) s += '.' + '0'.repeat(P - 1); return s; }
    const ex = parseInt(v.toExponential(P - 1).split('e')[1], 10);
    let s;
    if (P > ex && ex >= -4) s = fixed(v, P - 1 - ex); else s = expo(v, P - 1);
    if (!flags.includes('#')) {
      if (s.includes('e') || s.includes('E')) { let [mant, e2] = s.split(/[eE]/); if (mant.includes('.')) mant = mant.replace(/0+$/, '').replace(/\.$/, ''); s = mant + (up ? 'E' : 'e') + e2; }
      else if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    }
    return s;
  }

  function scanInto(srcFn, fmt, ptrs, fname) {
    // srcFn: {peek(), get(), eof()}
    let count = 0, pi = 0, any = false;
    ptrs.forEach((p, k) => { if (!isPtr(p.t)) rerr(curLine, fname + ': argument ' + (k + 2) + ' must be an address. Write &variable so ' + fname + ' knows where to store the value, for example scanf("%d", &x).'); });
    const skipWs = () => { while (!srcFn.eof() && /\s/.test(srcFn.peek())) srcFn.get(); };
    for (let i = 0; i < fmt.length; i++) {
      const c = fmt[i];
      if (/\s/.test(c)) { skipWs(); continue; }
      if (c !== '%') { skipWs(); if (srcFn.eof() || srcFn.peek() !== c) return count; srcFn.get(); continue; }
      const m = /^%(\*)?(\d+)?(hh|h|ll|l|z|L)?([diuxXfeEgcs%]|\[[^\]]*\])/.exec(fmt.slice(i));
      if (!m) rerr(curLine, fname + ': unsupported conversion ' + fmt.slice(i, i + 3));
      i += m[0].length - 1;
      const skip = !!m[1], width = m[2] ? +m[2] : Infinity, len = m[3] || '', conv = m[4];
      if (conv === '%') { skipWs(); if (srcFn.peek() !== '%') return count; srcFn.get(); continue; }
      if (conv !== 'c' && conv[0] !== '[') skipWs();
      if (srcFn.eof()) return any || count ? count : -1;
      let p = null;
      if (!skip) {
        if (pi >= ptrs.length) rerr(curLine, fname + ': the format has more conversions than arguments');
        p = ptrs[pi++];
        if (!isPtr(p.t)) rerr(curLine, fname + ': argument ' + (pi + 1) + ' must be an address. Write &' + '<variable> so ' + fname + ' knows where to store the value (for example scanf("%d", &x)).');
      }
      let text = '';
      if ('diuxX'.includes(conv)) {
        const re = conv === 'x' || conv === 'X' ? /[0-9a-fA-FxX+-]/ : /[0-9+-]/;
        while (!srcFn.eof() && text.length < width && re.test(srcFn.peek()) && !((srcFn.peek() === '+' || srcFn.peek() === '-') && text.length)) text += srcFn.get();
        if (!/[0-9a-fA-F]/.test(text)) return count;
        const v = conv === 'x' || conv === 'X' ? parseInt(text, 16) : parseInt(text, 10);
        if (!skip) { const want = len === 'hh' ? T.char : len === 'h' ? T.short : len === 'll' ? T.llong : T.int; checkScanTarget(p, want, conv, fname, len); store(p.v, p.t.to, norm(p.t.to, v)); }
      } else if ('feEg'.includes(conv)) {
        while (!srcFn.eof() && text.length < width && /[0-9.eE+-]/.test(srcFn.peek())) text += srcFn.get();
        const v = parseFloat(text); if (isNaN(v)) return count;
        if (!skip) {
          if (p.t.to.k !== 'float') rerr(curLine, fname + ': %' + len + conv + ' needs the address of a ' + (len === 'l' ? 'double' : 'float') + ', but got ' + aT(p.t));
          if (len === 'l' && p.t.to.size !== 8) rerr(curLine, fname + ': %lf is for double, but the target is a float. Use %f for float.');
          if (len !== 'l' && p.t.to.size === 8) rerr(curLine, fname + ': %f with scanf is for float. For a double use %lf.');
          store(p.v, p.t.to, v);
        }
      } else if (conv === 'c') {
        const n = width === Infinity ? 1 : width;
        for (let k = 0; k < n && !srcFn.eof(); k++) text += srcFn.get();
        if (!skip) writeBytes(p.v, text);
      } else if (conv === 's') {
        while (!srcFn.eof() && text.length < width && !/\s/.test(srcFn.peek())) text += srcFn.get();
        if (!skip) { if (p.t.to.k !== 'int' || p.t.to.size !== 1) rerr(curLine, fname + ': %s needs a char array'); writeBytes(p.v, text); store(p.v + text.length, T.char, 0); }
      } else {
        const neg = conv[1] === '^'; const set = conv.slice(neg ? 2 : 1, -1);
        const inSet = (ch) => { let r = false; for (let k = 0; k < set.length; k++) { if (set[k + 1] === '-' && set[k + 2]) { if (ch >= set[k] && ch <= set[k + 2]) r = true; k += 2; } else if (set[k] === ch) r = true; } return neg ? !r : r; };
        while (!srcFn.eof() && text.length < width && inSet(srcFn.peek())) text += srcFn.get();
        if (!text) return count;
        if (!skip) { writeBytes(p.v, text); store(p.v + text.length, T.char, 0); }
      }
      any = true;
      if (!skip) count++;
    }
    return count;
  }
  function checkScanTarget(p, want, conv, fname, len) {
    const t = p.t.to;
    if (t.k !== 'int' || t.size !== want.size) rerr(curLine, fname + ': %' + len + conv + ' needs the address of ' + (want.size === 4 ? 'an int' : 'a ' + want.name) + ', but got ' + aT(p.t) + '.');
  }
  const stdinSrc = { peek: () => stdin[inPos], get: () => stdin[inPos++], eof: () => inPos >= stdin.length };

  function builtin(name, args, line) {
    curLine = line;
    const a = () => argv(args, line);
    const n1 = (vs, i) => { if (!isArith(vs[i].t)) rerr(line, name + '() needs a number'); return vs[i].v; };
    switch (name) {
      case 'printf': case 'fprintf': case 'sprintf': case 'snprintf': {
        const vs = a();
        let fi = 0, dst = null, cap = Infinity;
        if (name === 'fprintf') { fi = 1; }
        if (name === 'sprintf') { dst = needPtr(vs[0], name, 0, line); fi = 1; }
        if (name === 'snprintf') { dst = needPtr(vs[0], name, 0, line); cap = vs[1].v; fi = 2; }
        if (!vs[fi] || !isPtr(vs[fi].t)) rerr(line, name + '() needs a format string in quotes as argument ' + (fi + 1));
        const s = format(cstrChecked(vs[fi].v, name), vs.slice(fi + 1), name, fi + 1);
        if (dst !== null) {
          const k = Math.min(s.length, Math.max(cap - 1, 0));
          if (cap > 0) { writeBytes(dst, s.slice(0, k)); store(dst + k, T.char, 0); }
          return V(T.int, s.length);
        }
        out += s; return V(T.int, s.length);
      }
      case 'puts': { const vs = a(); const s = cstrChecked(needPtr(vs[0], name, 0, line), 'puts'); out += s + '\n'; return V(T.int, 1); }
      case 'fputs': { const vs = a(); out += cstrChecked(needPtr(vs[0], name, 0, line), 'fputs'); return V(T.int, 1); }
      case 'putchar': case 'fputc': { const vs = a(); out += String.fromCharCode(vs[0].v & 0xFF); return V(T.int, vs[0].v & 0xFF); }
      case 'perror': { const vs = a(); out += cstrChecked(vs[0].v, 'perror') + ': error\n'; return V(T.void, 0); }
      case 'fflush': a(); return V(T.int, 0);
      case 'getchar': { if (inPos >= stdin.length) return V(T.int, -1); return V(T.int, stdin.charCodeAt(inPos++) & 0xFF); }
      case 'scanf': {
        const vs = a(); if (!vs.length || !isPtr(vs[0].t)) rerr(line, 'scanf needs a format string such as "%d"');
        return V(T.int, scanInto(stdinSrc, cstrChecked(vs[0].v, 'scanf'), vs.slice(1), 'scanf'));
      }
      case 'sscanf': {
        const vs = a(); const src = cstrChecked(needPtr(vs[0], name, 0, line), 'sscanf'); let k = 0;
        return V(T.int, scanInto({ peek: () => src[k], get: () => src[k++], eof: () => k >= src.length }, cstrChecked(vs[1].v, 'sscanf'), vs.slice(2), 'sscanf'));
      }
      case 'fgets': {
        const vs = a(); const dst = needPtr(vs[0], name, 0, line); const n = vs[1].v;
        if (n <= 0) return V(ptrTo(T.char), 0);
        if (inPos >= stdin.length) return V(ptrTo(T.char), 0);
        let s = '';
        while (inPos < stdin.length && s.length < n - 1) { const ch = stdin[inPos++]; s += ch; if (ch === '\n') break; }
        writeBytes(dst, s); store(dst + s.length, T.char, 0);
        return V(ptrTo(T.char), dst);
      }
      case 'malloc': { const vs = a(); const sz = n1(vs, 0) >>> 0; return V(ptrTo(T.void), heapAlloc(sz, line, 'malloc(' + sz + ')')); }
      case 'calloc': { const vs = a(); const sz = (n1(vs, 0) * n1(vs, 1)) >>> 0; const p = heapAlloc(sz, line, 'calloc(' + vs[0].v + ', ' + vs[1].v + ')'); if (p) { u8.fill(0, p, p + sz); iz.fill(1, p, p + sz); } return V(ptrTo(T.void), p); }
      case 'realloc': {
        const vs = a(); const old = needPtr(vs[0], name, 0, line); const sz = vs[1].v >>> 0;
        if (old === 0) return V(ptrTo(T.void), heapAlloc(sz, line, 'realloc(NULL, ' + sz + ')'));
        const blk = heapBlocks.find((b) => b.addr === old);
        if (!blk || !blk.alive) heapFree(old, 'realloc');
        const p = heapAlloc(sz, line, 'realloc(' + sz + ')');
        if (!p) return V(ptrTo(T.void), 0);
        const k = Math.min(sz, blk.size); u8.copyWithin(p, old, old + k); iz.set(iz.slice(old, old + k), p);
        heapFree(old, 'realloc');
        return V(ptrTo(T.void), p);
      }
      case 'free': { const vs = a(); if (vs[0] && !isPtr(vs[0].t)) rerr(line, 'free() needs a pointer'); heapFree(vs[0].v, 'free'); return V(T.void, 0); }
      case 'exit': { const vs = a(); throw new ExitSignal(vs[0] ? vs[0].v | 0 : 0); }
      case 'abort': throw new CError('runtime', line, 'abort() was called: the program stopped on purpose');
      case 'assert': { const vs = a(); if (!truthy(vs[0])) throw new CError('runtime', line, 'assertion failed: ' + exprText(args[0])); return V(T.void, 0); }
      case 'abs': case 'labs': { const vs = a(); return V(T.int, Math.abs(vs[0].v) | 0); }
      case 'atoi': case 'atol': { const vs = a(); const v = parseInt(cstrChecked(vs[0].v, name).trim(), 10); return V(T.int, isNaN(v) ? 0 : v | 0); }
      case 'atof': { const vs = a(); const v = parseFloat(cstrChecked(vs[0].v, name)); return V(T.double, isNaN(v) ? 0 : v); }
      case 'strtol': case 'strtoul': {
        const vs = a(); const s = cstrChecked(vs[0].v, name); const base = vs[2] ? vs[2].v : 10;
        const m = s.match(/^\s*[+-]?(0[xX])?[0-9a-zA-Z]*/); let txt = m ? m[0] : '';
        let v = parseInt(txt, base || 10); if (isNaN(v)) { v = 0; txt = ''; }
        if (vs[1] && vs[1].v) store(vs[1].v, ptrTo(T.char), vs[0].v + txt.length);
        return V(name === 'strtol' ? T.long : T.ulong, norm(name === 'strtol' ? T.long : T.ulong, v));
      }
      case 'rand': { seed = (Math.imul(seed, 214013) + 2531011) >>> 0; return V(T.int, (seed >>> 16) & 0x7FFF); }
      case 'srand': { const vs = a(); seed = vs[0].v >>> 0; return V(T.void, 0); }
      case 'time': { const vs = a(); const t = Math.floor(Date.now() / 1000); if (vs[0] && vs[0].v) store(vs[0].v, T.long, t); return V(T.long, t | 0); }
      case 'clock': return V(T.long, steps);
      case 'strlen': { const vs = a(); return V(T.uint, cstrChecked(needPtr(vs[0], name, 0, line), 'strlen').length); }
      case 'strcpy': case 'strncpy': {
        const vs = a(); const d = needPtr(vs[0], name, 0, line); let s = cstrChecked(needPtr(vs[1], name, 1, line), name);
        if (name === 'strncpy') { const n = vs[2].v; const bytes = s.slice(0, n); writeBytes(d, bytes); for (let i = bytes.length; i < n; i++) store(d + i, T.char, 0); return V(vs[0].t, d); }
        checkFits(d, s.length + 1, name, 'destination');
        writeBytes(d, s); store(d + s.length, T.char, 0); return V(vs[0].t, d);
      }
      case 'strcat': case 'strncat': {
        const vs = a(); const d = needPtr(vs[0], name, 0, line); const cur = cstrChecked(d, name); let s = cstrChecked(needPtr(vs[1], name, 1, line), name);
        if (name === 'strncat') s = s.slice(0, vs[2].v);
        checkFits(d, cur.length + s.length + 1, name, 'destination');
        writeBytes(d + cur.length, s); store(d + cur.length + s.length, T.char, 0); return V(vs[0].t, d);
      }
      case 'strcmp': case 'strncmp': {
        const vs = a(); let x = cstrChecked(needPtr(vs[0], name, 0, line), name), y = cstrChecked(needPtr(vs[1], name, 1, line), name);
        if (name === 'strncmp') { x = x.slice(0, vs[2].v); y = y.slice(0, vs[2].v); }
        for (let i = 0; ; i++) { const p = i < x.length ? x.charCodeAt(i) : 0, q = i < y.length ? y.charCodeAt(i) : 0; if (p !== q) return V(T.int, p < q ? -1 : 1); if (!p) return V(T.int, 0); }
      }
      case 'strchr': case 'strrchr': {
        const vs = a(); const p = needPtr(vs[0], name, 0, line); const s = cstrChecked(p, name); const ch = vs[1].v & 0xFF;
        if (ch === 0) return V(ptrTo(T.char), p + s.length);
        const i = name === 'strchr' ? s.indexOf(String.fromCharCode(ch)) : s.lastIndexOf(String.fromCharCode(ch));
        return V(ptrTo(T.char), i < 0 ? 0 : p + i);
      }
      case 'strstr': { const vs = a(); const p = needPtr(vs[0], name, 0, line); const i = cstrChecked(p, name).indexOf(cstrChecked(vs[1].v, name)); return V(ptrTo(T.char), i < 0 ? 0 : p + i); }
      case 'strcspn': case 'strspn': {
        const vs = a(); const s = cstrChecked(needPtr(vs[0], name, 0, line), name), set = cstrChecked(needPtr(vs[1], name, 1, line), name);
        let i = 0; while (i < s.length && (set.includes(s[i]) === (name === 'strspn'))) i++;
        return V(T.uint, i);
      }
      case 'strdup': { const vs = a(); const s = cstrChecked(vs[0].v, name); const p = heapAlloc(s.length + 1, line, 'strdup'); writeBytes(p, s); store(p + s.length, T.char, 0); return V(ptrTo(T.char), p); }
      case 'memcpy': case 'memmove': {
        const vs = a(); const d = needPtr(vs[0], name, 0, line), s = needPtr(vs[1], name, 1, line), n = vs[2].v >>> 0;
        chk(s, n, false); checkFits(d, n, name, 'destination'); chk(d, n, true);
        u8.copyWithin(d, s, s + n); iz.fill(1, d, d + n); return V(vs[0].t, d);
      }
      case 'memset': { const vs = a(); const d = needPtr(vs[0], name, 0, line), n = vs[2].v >>> 0; checkFits(d, n, name, 'destination'); chk(d, n, true); u8.fill(vs[1].v & 0xFF, d, d + n); iz.fill(1, d, d + n); return V(vs[0].t, d); }
      case 'memcmp': { const vs = a(); const x = vs[0].v, y = vs[1].v, n = vs[2].v; chk(x, n, false); chk(y, n, false); for (let i = 0; i < n; i++) if (u8[x + i] !== u8[y + i]) return V(T.int, u8[x + i] < u8[y + i] ? -1 : 1); return V(T.int, 0); }
      case 'toupper': case 'tolower': { const vs = a(); const c = vs[0].v; const ch = String.fromCharCode(c & 0xFF); return V(T.int, c < 0 || c > 127 ? c : (name === 'toupper' ? ch.toUpperCase() : ch.toLowerCase()).charCodeAt(0)); }
      case 'isalpha': case 'isdigit': case 'isalnum': case 'isspace': case 'isupper': case 'islower': case 'ispunct': case 'isxdigit': case 'isprint': {
        const vs = a(); const c = vs[0].v; if (c < 0 || c > 127) return V(T.int, 0); const ch = String.fromCharCode(c);
        const re = { isalpha: /[A-Za-z]/, isdigit: /[0-9]/, isalnum: /[A-Za-z0-9]/, isspace: /[ \t\n\r\f\v]/, isupper: /[A-Z]/, islower: /[a-z]/, ispunct: /[!-\/:-@\[-`{-~]/, isxdigit: /[0-9A-Fa-f]/, isprint: /[ -~]/ }[name];
        return V(T.int, re.test(ch) ? 1 : 0);
      }
      case 'sqrt': case 'fabs': case 'floor': case 'ceil': case 'round': case 'sin': case 'cos': case 'log': case 'exp': { const vs = a(); const f = { sqrt: Math.sqrt, fabs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: (x) => (x < 0 ? -Math.round(-x) : Math.round(x)), sin: Math.sin, cos: Math.cos, log: Math.log, exp: Math.exp }[name]; return V(T.double, f(n1(vs, 0))); }
      case 'pow': { const vs = a(); return V(T.double, Math.pow(n1(vs, 0), n1(vs, 1))); }
      case 'fmod': { const vs = a(); return V(T.double, n1(vs, 0) % n1(vs, 1)); }
      case 'qsort': rerr(line, 'qsort is not supported by this runner');
    }
    if (FILEA[name]) return V(ptrTo(T.void), FILEA[name]);
    rerr(line, name + ' cannot be called here');
  }
  let seed = 1;
  function checkFits(d, n, fname, what) {
    const al = findAlloc(d, true);
    if (al && al.kind !== 'string' && d + n > al.addr + al.size) rerr(curLine, 'buffer overflow: ' + fname + '() needs ' + n + ' bytes at the ' + what + ', but ' + al.name + ' only has ' + (al.addr + al.size - d) + ' bytes from there. This is exactly how classic overflow bugs (and exploits) happen.');
  }

  /* ---- declarations ---- */
  function zero(a, size) { chk(a, size, true); u8.fill(0, a, a + size); iz.fill(1, a, a + size); }
  function initObj(a, t, init, line) {
    if (init.n === 'ilist') {
      if (t.k === 'arr') {
        let idx = 0;
        for (const it of init.items) {
          if (it.des && it.des.i !== undefined) idx = it.des.i;
          if (idx >= t.len) rerr(line, 'too many values in the { } list for an array of ' + t.len);
          initObj(a + idx * t.of.size, t.of, it.v, line); idx++;
        }
      } else if (t.k === 'struct') {
        let fi = 0;
        for (const it of init.items) {
          if (it.des && it.des.f) { fi = t.fields.findIndex((f) => f.name === it.des.f); if (fi < 0) rerr(line, typeName(t) + ' has no member ' + it.des.f); }
          if (fi >= t.fields.length) rerr(line, 'too many values in the { } list for ' + typeName(t));
          const f = t.fields[fi];
          initObj(a + f.off, f.type, it.v, line); fi++;
          if (t.union) break;
        }
      } else {
        if (init.items.length !== 1) rerr(line, 'a single value needs one item in { }');
        initObj(a, t, init.items[0].v, line);
      }
      return;
    }
    if (t.k === 'arr' && init.n === 'str' && t.of.k === 'int' && t.of.size === 1) {
      const b = init.bytes;
      if (b.length > t.len) rerr(line, 'the string "' + String.fromCharCode(...b) + '" (' + b.length + ' characters) is too long for char[' + t.len + ']');
      u8.set(b, a); if (b.length < t.len) u8[a + b.length] = 0;
      iz.fill(1, a, a + t.len);
      return;
    }
    if (t.k === 'arr') rerr(line, 'an array must be initialized with { ... }' + (init.n === 'str' ? '' : ''));
    const v = rval(init);
    curLine = line;
    if (t.k === 'struct') { if (v.t.k !== 'struct' || v.t.id !== t.id) rerr(line, 'cannot initialize ' + aT(t) + ' with ' + aT(v.t)); u8.set(v.v, a); iz.fill(1, a, a + t.size); return; }
    checkPtrAssign(t, v, { line, b: init, a: { n: 'id', name: '' } });
    const cv = convert(v, unconst(t), line);
    const cnst = t.cnst; if (cnst) t = unconst(t);
    store(a, t, cv.v);
  }
  function inferLen(t, init) {
    if (t.k === 'arr' && t.len == null) {
      if (!init) rerr(curLine, 'an array declared with [] needs a size or an initializer');
      const len = init.n === 'str' ? init.bytes.length + 1 : init.n === 'ilist' ? init.items.reduce((m, it, i) => Math.max(m, (it.des && it.des.i !== undefined ? it.des.i : i) + 1), 0) : null;
      if (len == null) rerr(curLine, 'cannot work out the array size from this initializer');
      const r = arrOf(t.of, len); if (t.cnst) r.cnst = true; return r;
    }
    return t;
  }
  const staticDone = new Map();
  function declare(d) {
    curLine = d.line;
    let t = inferLen(resolveType(d.type), d.init);
    if (t.k === 'struct' && !t.complete) rerr(d.line, d.name + ' has an incomplete type ' + typeName(t));
    const scope = frame.scopes[frame.scopes.length - 1];
    if (scope.has(d.name) && !frame.scopes[0].get(d.name)?.param) rerr(d.line, d.name + ' is declared twice in the same block');
    if (d.storage === 'static' || d.storage === 'extern') {
      let al = staticDone.get(d);
      if (!al) { al = dataAlloc(t.size, t.align, d.name, t); al.fn = frame.name; zero(al.addr, t.size); if (d.init) initObj(al.addr, t, d.init, d.line); staticDone.set(d, al); }
      scope.set(d.name, { kind: 'var', t, addr: al.addr, al });
      frame.vars.push({ name: d.name, t, al, isStatic: true });
      return;
    }
    if (t.k === 'arr') { sp -= 4; } // a 4-byte guard gap above arrays catches off-by-one reads and writes
    const al = stackAlloc(t.size, t.align, d.name, t, frame.name);
    (frame.locals = frame.locals || []).push(al);
    scope.set(d.name, { kind: 'var', t, addr: al.addr, al });
    frame.vars.push({ name: d.name, t, al, depth: frame.scopes.length });
    if (d.init) {
      if (isAggr(t) && !(t.k === 'arr' && d.init.n === 'str')) zero(al.addr, t.size);
      initObj(al.addr, t, d.init, d.line);
    }
  }

  /* ---- statements ---- */
  function snap(line, why) {
    if (!trace) return;
    if (snaps.length >= maxSnaps) { truncated = true; return; }
    snaps.push(takeSnapshot(line, why));
  }
  function tick(line) {
    if (++steps > maxSteps) throw new CError('runtime', line, 'stopped after ' + maxSteps.toLocaleString('en-US') + ' steps. The program is probably stuck in an endless loop (check that the loop condition can become false).');
    curLine = line;
    if (frame) frame.line = line;
  }
  function execBlock(b, newScope) {
    if (newScope !== false) frame.scopes.push(new Map());
    const mark0 = sp;
    const nvars = frame.vars.length;
    try {
      for (const s of b.body) { const r = exec(s); if (r) return r; }
    } finally {
      if (newScope !== false) {
        frame.scopes.pop();
        const dying = frame.vars.splice(nvars).filter((v) => !v.isStatic);
        for (const v of dying) { v.al.alive = false; mark(v.al.addr, v.al.size, 0); }
        sp = mark0;
        if (allocs.length > 4000) { for (let i = allocs.length - 1; i >= 0 && allocs.length > 2000; i--) if (!allocs[i].alive && allocs[i].kind === 'stack') allocs.splice(i, 1); }
      }
    }
    return null;
  }
  function exec(s) {
    switch (s.n) {
      case 'block': return execBlock(s);
      case 'empty': return null;
      case 'expr': tick(s.line); snap(s.line, 'stmt'); rval(s.e); return null;
      case 'decls': for (const d of s.list) { if (d.n === 'proto') continue; tick(d.line); snap(d.line, 'decl'); declare(d); } return null;
      case 'if': tick(s.line); snap(s.line, 'if'); if (truthy(rval(s.c))) return exec(s.a); if (s.b) return exec(s.b); return null;
      case 'while':
        for (;;) {
          tick(s.line); snap(s.line, 'loop');
          if (!truthy(rval(s.c))) return null;
          const r = exec(s.body);
          if (r) { if (r.brk) return null; if (r.cont) continue; return r; }
        }
      case 'do':
        for (;;) {
          const r = exec(s.body);
          if (r) { if (r.brk) return null; if (!r.cont) return r; }
          tick(s.cline); snap(s.cline, 'loop');
          if (!truthy(rval(s.c))) return null;
        }
      case 'for': {
        frame.scopes.push(new Map()); const mark0 = sp, nvars = frame.vars.length;
        try {
          if (s.init) { if (s.init.n === 'decls') { for (const d of s.init.list) { tick(s.line); snap(s.line, 'decl'); declare(d); } } else { tick(s.line); snap(s.line, 'stmt'); rval(s.init.e); } }
          for (;;) {
            if (s.c) { tick(s.line); snap(s.line, 'loop'); if (!truthy(rval(s.c))) return null; }
            const r = exec(s.body);
            if (r) { if (r.brk) return null; if (!r.cont) return r; }
            if (s.step) { tick(s.line); rval(s.step); }
          }
        } finally {
          frame.scopes.pop();
          const dying = frame.vars.splice(nvars).filter((v) => !v.isStatic);
          for (const v of dying) { v.al.alive = false; mark(v.al.addr, v.al.size, 0); }
          sp = mark0;
        }
      }
      case 'switch': {
        tick(s.line); snap(s.line, 'if');
        const v = rval(s.c);
        if (!isInt(v.t)) rerr(s.line, 'switch needs a whole number (int or char), not ' + aT(v.t));
        const body = s.body.n === 'block' ? s.body.body : [s.body];
        let start = body.findIndex((x) => x.n === 'case' && x.v === v.v);
        if (start < 0) start = body.findIndex((x) => x.n === 'default');
        if (start < 0) return null;
        frame.scopes.push(new Map()); const mark0 = sp, nvars = frame.vars.length;
        try {
          for (let i = start; i < body.length; i++) {
            const st = body[i]; if (st.n === 'case' || st.n === 'default') continue;
            const r = exec(st);
            if (r) { if (r.brk) return null; return r; }
          }
        } finally {
          frame.scopes.pop();
          const dying = frame.vars.splice(nvars).filter((x) => !x.isStatic);
          for (const x of dying) { x.al.alive = false; mark(x.al.addr, x.al.size, 0); }
          sp = mark0;
        }
        return null;
      }
      case 'case': case 'default': rerr(s.line, 'case/default must be inside a switch');
      case 'break': tick(s.line); return { brk: true };
      case 'continue': tick(s.line); return { cont: true };
      case 'return': {
        tick(s.line); snap(s.line, 'stmt');
        const val = s.e ? rval(s.e) : null;
        if (val && frame.f.type.ret.k === 'void') rerr(s.line, frame.name + '() is void, so it cannot return a value');
        if (val && val.t.k !== 'struct' && frame.f.type.ret.k !== 'struct') { const rt = frame.f.type.ret; if (rt.k === 'int' && val.t.k === 'ptr') rerr(s.line, frame.name + '() returns ' + typeName(rt) + ' but this returns a pointer'); }
        if (val && val.t.k === 'ptr' && frame.f.type.ret.k === 'ptr') { const al = findAlloc(val.v, true); if (al && al.kind === 'stack' && al.fn === frame.name && callStack.length && al.addr < frame.ebp) { result.warnings = result.warnings || []; result.warnings.push({ line: s.line, msg: frame.name + '() returns the address of its local variable ' + al.name + ', which disappears when the function returns.' }); } }
        return { ret: true, val };
      }
    }
    rerr(s.line, 'unsupported statement');
  }

  /* ---- snapshots for the visualiser ---- */
  function render(a, t, depthLeft) {
    depthLeft = depthLeft == null ? 2 : depthLeft;
    try {
      for (let i = 0; i < t.size; i++) if (sh[a + i] !== 1 && sh[a + i] !== 2) return { text: '?', dead: true };
      switch (t.k) {
        case 'int': {
          let un = true; for (let i = 0; i < t.size; i++) if (iz[a + i]) un = false;
          const v = load(a, t);
          if (un) return { text: (t.size === 1 ? hex(v & 0xFF, 2) : hex(v >>> 0, t.size * 2)) + ' (garbage)', uninit: true, v };
          if (t.size === 1 && t.name.indexOf('char') >= 0) return { text: v >= 32 && v < 127 ? "'" + String.fromCharCode(v) + "' " + v : v === 0 ? "'\\0' 0" : v === 10 ? "'\\n' 10" : String(v), v };
          return { text: String(v), v };
        }
        case 'float': { let un = true; for (let i = 0; i < t.size; i++) if (iz[a + i]) un = false; const v = load(a, t); if (un) return { text: '(garbage)', uninit: true }; return { text: fmtFloat(v, 'g', 6, '') + (Number.isInteger(v) && Math.abs(v) < 1e15 ? '.0' : ''), v }; }
        case 'ptr': {
          let un = true; for (let i = 0; i < 4; i++) if (iz[a + i]) un = false;
          const v = load(a, t);
          if (un) return { text: hex(v) + ' (garbage)', uninit: true, v, ptr: true };
          if (v === 0) return { text: 'NULL', v, ptr: true };
          const fnx = funcByAddr.get(v);
          if (fnx) return { text: hex(v) + ' → ' + (fnx.builtin || fnx.name) + '()', v, ptr: true, target: fnx.builtin || fnx.name, fn: true };
          const tg = findAlloc(v, true);
          let target = null, ttext = '';
          if (tg) {
            const off = v - tg.addr;
            if (tg.kind === 'string') ttext = '"' + cstr(tg.addr, 24).replace(/\n/g, '\\n') + '"' + (off ? ' + ' + off : '');
            else if (tg.type && tg.type.k === 'arr' && tg.type.of.size && off % tg.type.of.size === 0) ttext = tg.name + '[' + off / tg.type.of.size + ']';
            else if (tg.kind === 'heap') ttext = 'heap block' + (off ? ' + ' + off : '');
            else if (tg.type && tg.type.k === 'struct' && off) { const f = tg.type.fields.find((x) => x.off === off); ttext = tg.name + (f ? '.' + f.name : ' + ' + off); }
            else ttext = tg.name + (off ? ' + ' + off : '');
            target = tg.addr;
          } else {
            const dead = findAlloc(v, false);
            if (dead && !dead.alive) ttext = dead.kind === 'heap' ? 'freed heap memory (dangling)' : dead.name + ' (gone, dangling)';
            else { const nb = nearest(v); ttext = nb ? 'just past ' + nb.name + ' (out of bounds)' : 'nothing valid'; }
          }
          return { text: hex(v) + ' → ' + ttext, v, ptr: true, target: v, bad: !tg };
        }
        case 'arr': {
          if (depthLeft <= 0) return { text: '[...]' };
          if (t.of.k === 'int' && t.of.size === 1) {
            let s = '', end = false, garbage = true;
            for (let i = 0; i < t.len; i++) { const b = u8[a + i]; if (iz[a + i]) garbage = false; if (b === 0) { s += '\\0'; end = true; if (i < t.len - 1) s += '…'; break; } s += b >= 32 && b < 127 ? String.fromCharCode(b) : '\\x' + b.toString(16).padStart(2, '0'); }
            if (garbage) return { text: '(garbage)', uninit: true, arr: true };
            return { text: '"' + s + '"', arr: true, str: true };
          }
          const n = Math.min(t.len, 12);
          const items = [];
          for (let i = 0; i < n; i++) items.push(render(a + i * t.of.size, t.of, depthLeft - 1).text.replace(' (garbage)', '?'));
          return { text: '{' + items.join(', ') + (t.len > n ? ', …' : '') + '}', arr: true, items, len: t.len };
        }
        case 'struct': {
          if (depthLeft <= 0) return { text: '{...}' };
          return { text: '{' + t.fields.map((f) => f.name + ': ' + render(a + f.off, f.type, depthLeft - 1).text.replace(' (garbage)', '?')).join(', ') + '}', fields: t.fields.map((f) => ({ name: f.name, off: f.off, type: typeName(f.type), text: render(a + f.off, f.type, depthLeft - 1).text })) };
        }
      }
    } catch (e) { return { text: '?' }; }
    return { text: '' };
  }
  function bytesOf(a, n) { const r = []; for (let i = 0; i < n; i++) r.push(sh[a + i] ? u8[a + i] : null); return r; }
  function takeSnapshot(line, why) {
    const frames = callStack.map((fr, idx) => {
      const rows = [];
      const seen = new Set();
      for (const v of fr.vars) {
        if (!v.al.alive && !v.isStatic) continue;
        if (seen.has(v.al)) continue; seen.add(v.al);
        const r = render(v.al.addr, v.t);
        rows.push({ name: v.name, type: typeName(v.t), addr: v.al.addr, size: v.t.size, text: r.text, uninit: !!r.uninit, ptr: r.ptr ? r.v : null, bad: !!r.bad, param: !!v.param, isStatic: !!v.isStatic, ebpOff: v.isStatic ? null : v.al.addr - fr.ebp, fields: r.fields || null, items: r.items || null, bytes: bytesOf(v.al.addr, Math.min(v.t.size, 32)) });
      }
      for (const s of fr.special) rows.push({ name: s.special === 'ret' ? 'return address' : 'saved EBP', special: s.special, type: 'DWORD', addr: s.addr, size: 4, text: hex(dv.getUint32(s.addr, true)), ebpOff: s.addr - fr.ebp, bytes: bytesOf(s.addr, 4) });
      rows.sort((x, y) => y.addr - x.addr);
      return { fn: fr.name, line: idx === callStack.length - 1 ? line : fr.callLineInner || fr.line, ebp: fr.ebp, rows };
    });
    for (let i = 0; i < callStack.length - 1; i++) frames[i].line = callStack[i + 1].callLine;
    // work out a type for each live heap block from the pointers that point to it
    const htype = new Map();
    const blockAt = (a) => heapBlocks.find((b) => b.alive && a >= b.addr && a < b.addr + Math.max(b.size, 1));
    const consider = (pv, t) => { if (!t || t.k === 'void' || !t.size) return; const b = blockAt(pv); if (b && b.addr === pv && !htype.has(b.addr)) htype.set(b.addr, t); };
    const scanPtrs = (a, t, depth) => {
      if (depth > 3) return;
      try {
        if (t.k === 'ptr') { if (sh[a] && iz[a]) consider(dv.getUint32(a, true), t.to); }
        else if (t.k === 'struct') { for (const f of t.fields) scanPtrs(a + f.off, f.type, depth + 1); }
        else if (t.k === 'arr' && (t.of.k === 'ptr' || t.of.k === 'struct')) { for (let i = 0; i < Math.min(t.len, 64); i++) scanPtrs(a + i * t.of.size, t.of, depth + 1); }
      } catch (e) { /* ignore */ }
    };
    for (const fr of callStack) for (const v of fr.vars) if (v.al.alive || v.isStatic) scanPtrs(v.al.addr, v.t, 0);
    for (const [, g] of globalsScope) if (g.kind === 'var') scanPtrs(g.addr, g.t, 0);
    for (let round = 0; round < 64; round++) {
      const before = htype.size;
      for (const [addr, t] of Array.from(htype)) { const b = blockAt(addr); const n = Math.max(1, Math.floor(b.size / t.size)); for (let i = 0; i < Math.min(n, 64); i++) scanPtrs(addr + i * t.size, t, 0); }
      if (htype.size === before) break;
    }
    const heap = heapBlocks.map((b) => {
      let view = null;
      const pt = b.alive ? htype.get(b.addr) : null;
      if (pt && pt.size && b.size >= pt.size) {
        const n = Math.floor(b.size / pt.size);
        view = n === 1 ? render(b.addr, pt).text : render(b.addr, arrOf(pt, Math.min(n, 12)), 2).text;
        view = typeName(pt) + (n > 1 ? '[' + n + ']' : '') + ': ' + view;
      }
      return { addr: b.addr, size: b.size, alive: b.alive, how: b.how, line: b.line, freedLine: b.freedLine, view, bytes: b.alive ? bytesOf(b.addr, Math.min(b.size, 24)) : null };
    });
    const globals = [];
    for (const [nm, g] of globalsScope) if (g.kind === 'var') { const r = render(g.addr, g.t); globals.push({ name: nm, type: typeName(g.t), addr: g.addr, size: g.t.size, text: r.text, ptr: r.ptr ? r.v : null, bytes: bytesOf(g.addr, Math.min(g.t.size, 32)) }); }
    let dump = null;
    if (callStack.length) {
      const top = callStack[callStack.length - 1];
      const start = sp, end = Math.min(top.sp0, sp + 256);
      const marks = [];
      for (const v of top.vars) if (!v.isStatic && v.al.alive) marks.push({ name: v.name, addr: v.al.addr, size: v.t.size });
      for (const sx of top.special) marks.push({ name: sx.special === 'ret' ? 'ret' : 'ebp', addr: sx.addr, size: 4 });
      dump = { start, bytes: bytesOf(start, end - start), init: Array.from(iz.slice(start, end)), marks };
    }
    return { line, why, frames, heap, globals, outLen: out.length, step: steps, esp: sp, dump };
  }

  /* ---- run ---- */
  let exitCode = null;
  try {
    // globals
    frame = null;
    const gframe = { name: '(globals)', scopes: [globalsScope], vars: [], f: { type: fnType(T.int, [], false) }, special: [] };
    for (const g of prog.globals) {
      if (g.n === 'proto') continue;
      curLine = g.line;
      let t = inferLen(g.type, g.init);
      if (t.k === 'arr' && t.lenExpr) rerr(g.line, 'a global array needs a constant size');
      if (globalsScope.has(g.name)) { if (!g.init) continue; rerr(g.line, g.name + ' is defined twice'); }
      const al = dataAlloc(t.size, t.align, g.name, t);
      zero(al.addr, t.size);
      globalsScope.set(g.name, { kind: 'var', t, addr: al.addr, al });
      if (g.init) { frame = gframe; initObj(al.addr, t, g.init, g.line); frame = null; }
    }
    const main = funcs.get('main');
    if (!main) throw new CError('compile', 1, 'there is no main() function. Every C program starts running at int main(void) { ... }');
    const mt = main.type;
    let args = [];
    if (main.pnames.length >= 1) {
      const name = strLit(Array.from('program.exe').map((c) => c.charCodeAt(0)));
      const av = dataAlloc(8, 4, 'argv', arrOf(ptrTo(T.char), 2)); dv.setUint32(av.addr, name, true); dv.setUint32(av.addr + 4, 0, true);
      args = [V(T.int, 1), V(ptrTo(ptrTo(T.char)), av.addr)];
      if (mt.params.length !== 2 || !isInt(mt.params[0])) throw new CError('compile', main.line, 'main must be int main(void) or int main(int argc, char *argv[])');
    }
    curLine = main.line;
    const r = callUser(main, args, main.line);
    exitCode = r.v | 0;
  } catch (e) {
    if (e instanceof ExitSignal) exitCode = e.code;
    else if (e instanceof CError) { result.error = { kind: e.kind, line: e.line, msg: e.message }; if (trace) { truncated = false; snaps.push(Object.assign(takeSnapshotSafe(e.line), { why: 'error', error: e.message })); } }
    else if (e instanceof RangeError) { result.error = { kind: 'runtime', line: curLine, msg: 'stack overflow: too many nested function calls (endless recursion?)' }; }
    else throw e;
  }
  function takeSnapshotSafe(line) { try { return takeSnapshot(line, 'error'); } catch (x) { return { line, frames: [], heap: [], globals: [], outLen: out.length }; } }
  if (trace && !result.error) snaps.push(Object.assign(takeSnapshot(curLine, 'exit'), { frames: [], why: 'exit' }));
  result.out = out; result.exitCode = exitCode; result.steps = steps; result.truncated = truncated;
  result.leaks = heapBlocks.filter((b) => b.alive).map((b) => ({ addr: b.addr, size: b.size, line: b.line, how: b.how }));
  return result;
}

const CVM = { run, version: '1.0.0', hex };
if (typeof module !== 'undefined' && module.exports) module.exports = CVM; else root.CVM = CVM;
})(__cvmRoot);
export default __cvmRoot.CVM;
