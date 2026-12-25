// Light syntax highlighting for the asm and C editors (one line at a time).
import type { ReactNode } from "react";
import { MNEMONICS } from "../../engine/x86";

const REGS = new Set(
  "eax ebx ecx edx esi edi ebp esp eip ax bx cx dx si di bp sp al ah bl bh cl ch dl dh".split(" "),
);
const ASM_DIRECTIVES = new Set(
  "section segment db dw dd dq times equ resb resw resd align bits global extern org byte word dword ptr short near offset .data .text .bss .rdata".split(" "),
);
const MN = new Set<string>(Array.from(MNEMONICS as Iterable<string>));

const C_KEYWORDS = new Set(
  "if else for while do return break continue switch case default goto sizeof struct union enum typedef static extern const volatile register auto inline".split(" "),
);
const C_TYPES = new Set(
  "int char short long unsigned signed void float double size_t _Bool bool uint8_t uint16_t uint32_t int8_t int16_t int32_t uintptr_t FILE".split(" "),
);
const C_CONST = new Set("NULL EOF true false".split(" "));

type Tok = [cls: string, text: string];

function asmTokens(line: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let sawMnemonic = false;
  while (i < line.length) {
    const ch = line[i];
    if (ch === ";") {
      out.push(["c", line.slice(i)]);
      break;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) j += line[j] === "\\" && ch === "`" ? 2 : 1;
      out.push(["s", line.slice(i, j + 1)]);
      i = j + 1;
      continue;
    }
    const w = /^[A-Za-z_.$?@][\w.$?@]*/.exec(line.slice(i));
    if (w) {
      const word = w[0];
      const low = word.toLowerCase();
      const after = line.slice(i + word.length);
      if (after.startsWith(":") && !sawMnemonic) {
        out.push(["l", word + ":"]);
        i += word.length + 1;
        continue;
      }
      let cls = "";
      if (REGS.has(low)) cls = "r";
      else if (ASM_DIRECTIVES.has(low)) cls = "d";
      else if (!sawMnemonic && MN.has(low)) {
        cls = "k";
        sawMnemonic = true;
      } else if (/^[0-9a-f]+h$/i.test(word) && /^[0-9]/.test(word)) cls = "n";
      else if (sawMnemonic) cls = "i";
      out.push([cls, word]);
      i += word.length;
      continue;
    }
    const n = /^(0x[0-9a-f]+|0b[01]+|[0-9][0-9a-f]*h|[01]+b|[0-9]+)/i.exec(line.slice(i));
    if (n) {
      out.push(["n", n[0]]);
      i += n[0].length;
      continue;
    }
    out.push(["", ch]);
    i++;
  }
  return out;
}

function cTokens(line: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  if (/^\s*#/.test(line)) return [["d", line]];
  while (i < line.length) {
    const rest = line.slice(i);
    if (rest.startsWith("//")) {
      out.push(["c", rest]);
      break;
    }
    if (rest.startsWith("/*")) {
      const e = rest.indexOf("*/", 2);
      const t = e < 0 ? rest : rest.slice(0, e + 2);
      out.push(["c", t]);
      i += t.length;
      continue;
    }
    const ch = line[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
      out.push(["s", line.slice(i, j + 1)]);
      i = j + 1;
      continue;
    }
    const w = /^[A-Za-z_]\w*/.exec(rest);
    if (w) {
      const word = w[0];
      out.push([C_KEYWORDS.has(word) ? "k" : C_TYPES.has(word) ? "t" : C_CONST.has(word) ? "n" : /^\s*\(/.test(line.slice(i + word.length)) ? "f" : "", word]);
      i += word.length;
      continue;
    }
    const n = /^(0x[0-9a-f]+|[0-9]+[uUlL]*)/i.exec(rest);
    if (n) {
      out.push(["n", n[0]]);
      i += n[0].length;
      continue;
    }
    out.push(["", ch]);
    i++;
  }
  return out;
}

export function highlightLine(line: string, lang: "asm" | "c"): ReactNode {
  const toks = lang === "asm" ? asmTokens(line) : cTokens(line);
  if (!toks.length) return "\u200b";
  return toks.map(([cls, t], k) => (cls ? <span key={k} className={"tk-" + cls}>{t}</span> : t));
}
