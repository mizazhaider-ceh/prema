/** Lightweight syntax highlighter. Returns tokens with a class name; the UI renders them as spans. */
export interface Tok { text: string; cls?: string }

type Rule = [cls: string, re: string];

const MNEMONICS = "mov|movzx|movsx|movsxd|movs[bwdq]?|lea|xchg|add|sub|adc|sbb|inc|dec|neg|not|and|or|xor|test|cmp|shl|sal|shr|sar|rol|ror|rcl|rcr|mul|imul|div|idiv|cdq|cwd|cwde|cbw|cdqe|push|pop|pushad|popad|pushfd|popfd|pushf|popf|call|ret|retn|leave|enter|nop|hlt|int|int3|syscall|sysenter|iret|jmp|j[a-z]{1,4}|loop|loopn?[ez]|set[a-z]{1,3}|cmov[a-z]{1,3}|clc|stc|cmc|cld|std|cli|sti|rep|repe|repne|repz|repnz|stos[bwdq]?|lods[bwdq]?|scas[bwdq]?|cmps[bwdq]?|bt|bts|btr|btc|bsf|bsr|bswap|xadd|cmpxchg|lock|cpuid|rdtsc|ud2";
const REGS = "e?[abcd]x|[abcd][lh]|e?(?:si|di|bp|sp|ip)|r[abcd]x|r[sd]i|r[sb]p|rip|r(?:8|9|1[0-5])[dwb]?|[cdefgs]s|eflags|xmm\\d+|st\\d?";

const LANGS: Record<string, Rule[]> = {
  asm: [
    ["c", ";.*"],
    ["s", "\"[^\"\\n]*\"|'[^'\\n]*'|`[^`\\n]*`"],
    ["l", "^[ \\t]*[A-Za-z_.$?@][\\w.$?@]*:"],
    ["p", "\\b(?:section|segment|db|dw|dd|dq|times|equ|resb|resw|resd|align|ptr|byte|word|dword|qword|offset|short|near|far|global|extern|bits|proc|endp)\\b"],
    ["k", `\\b(?:${MNEMONICS})\\b`],
    ["r", `\\b(?:${REGS})\\b`],
    ["n", "\\b(?:0x[0-9a-fA-F]+|[0-9][0-9a-fA-F]*[hH]|[01]+b|\\d+)\\b"],
  ],
  c: [
    ["c", "//.*|/\\*[\\s\\S]*?\\*/"],
    ["p", "^[ \\t]*#[ \\t]*\\w+.*"],
    ["s", "\"(?:\\\\.|[^\"\\\\\\n])*\"|'(?:\\\\.|[^'\\\\\\n])+'"],
    ["k", "\\b(?:if|else|for|while|do|switch|case|default|break|continue|return|goto|sizeof|typedef|struct|union|enum|static|extern|const|volatile|register|inline|auto|NULL|true|false|class|public|private|protected|new|delete|namespace|using|template|this|nullptr)\\b"],
    ["t", "\\b(?:void|char|short|int|long|float|double|signed|unsigned|bool|size_t|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|int64_t|DWORD|WORD|BYTE|BOOL|HANDLE|HMODULE|LPVOID|LPCSTR|LPSTR|LPCWSTR|HKEY|FARPROC|SIZE_T|ULONG|LONG|UINT|PVOID|WINAPI)\\b"],
    ["n", "\\b(?:0x[0-9a-fA-F]+[uUlL]*|\\d+(?:\\.\\d+)?[uUlLfF]*)\\b"],
    ["f", "\\b[A-Za-z_]\\w*(?=\\s*\\()"],
  ],
  csharp: [
    ["c", "//.*|/\\*[\\s\\S]*?\\*/"],
    ["s", "@?\"(?:\\\\.|[^\"\\\\\\n])*\"|'(?:\\\\.|[^'\\\\\\n])+'"],
    ["k", "\\b(?:using|namespace|class|struct|interface|public|private|protected|internal|static|readonly|const|new|return|if|else|for|foreach|in|while|do|switch|case|default|break|continue|try|catch|finally|throw|var|this|base|null|true|false|async|await|override|virtual|abstract|sealed|void)\\b"],
    ["t", "\\b(?:int|uint|long|ulong|short|byte|sbyte|char|bool|string|object|double|float|decimal|Byte|String|Int32)\\b"],
    ["n", "\\b(?:0x[0-9a-fA-F]+|\\d+(?:\\.\\d+)?[fFdDmMuUlL]*)\\b"],
    ["f", "\\b[A-Za-z_]\\w*(?=\\s*\\()"],
  ],
  python: [
    ["c", "#.*"],
    ["s", "[rbf]?\"\"\"[\\s\\S]*?\"\"\"|[rbf]?'''[\\s\\S]*?'''|[rbf]?\"(?:\\\\.|[^\"\\\\\\n])*\"|[rbf]?'(?:\\\\.|[^'\\\\\\n])*'"],
    ["k", "\\b(?:def|class|return|if|elif|else|for|while|in|not|and|or|is|import|from|as|with|try|except|finally|raise|lambda|yield|pass|break|continue|None|True|False|global|nonlocal)\\b"],
    ["n", "\\b(?:0x[0-9a-fA-F]+|0b[01]+|\\d+(?:\\.\\d+)?)\\b"],
    ["f", "\\b[A-Za-z_]\\w*(?=\\s*\\()"],
  ],
  shell: [
    ["c", "(?:^|\\s)(?:#|REM\\b|::).*"],
    ["s", "\"[^\"\\n]*\"|'[^'\\n]*'"],
    ["r", "\\$[A-Za-z_][\\w:]*|%[A-Za-z_]\\w*%|\\$env:\\w+"],
    ["p", "(?:^|(?<=\\s))-{1,2}[A-Za-z][\\w-]*|(?:^|(?<=\\s))/[A-Za-z?]\\w*"],
    ["k", "^[ \\t]*(?:[A-Za-z][\\w.-]*)"],
    ["n", "\\b\\d+\\b"],
  ],
  hex: [
    ["l", "^[ \\t]*[0-9A-Fa-f]{4,16}:?(?=\\s)"],
    ["c", "\\|.*\\|?$|;.*"],
    ["n", "\\b[0-9A-Fa-f]{2}\\b"],
  ],
  json: [
    ["l", "\"(?:\\\\.|[^\"\\\\\\n])*\"(?=\\s*:)"],
    ["s", "\"(?:\\\\.|[^\"\\\\\\n])*\""],
    ["k", "\\b(?:true|false|null)\\b"],
    ["n", "-?\\b\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?\\b"],
  ],
};

const ALIASES: Record<string, string> = {
  asm: "asm", nasm: "asm", masm: "asm", x86: "asm", "asm-run": "asm",
  c: "c", h: "c", cpp: "c", "c++": "c", "c-run": "c",
  csharp: "csharp", cs: "csharp", "c#": "csharp",
  python: "python", py: "python",
  cmd: "shell", bat: "shell", powershell: "shell", ps: "shell", ps1: "shell", shell: "shell", sh: "shell", bash: "shell", console: "shell",
  hex: "hex", hexdump: "hex",
  json: "json",
};

export function languageOf(lang: string): string | null {
  return ALIASES[lang.toLowerCase()] ?? null;
}

const compiled = new Map<string, { re: RegExp; classes: string[] }>();

function compile(lang: string) {
  let c = compiled.get(lang);
  if (c) return c;
  const rules = LANGS[lang];
  const classes = rules.map((r) => r[0]);
  const re = new RegExp(rules.map((r) => `(${r[1]})`).join("|"), lang === "c" || lang === "csharp" || lang === "python" || lang === "json" ? "gm" : "gmi");
  c = { re, classes };
  compiled.set(lang, c);
  return c;
}

export function highlight(code: string, lang: string): Tok[] {
  const l = languageOf(lang);
  if (!l) return [{ text: code }];
  const { re, classes } = compile(l);
  const out: Tok[] = [];
  let last = 0;
  re.lastIndex = 0;
  for (const m of code.matchAll(re)) {
    const i = m.index ?? 0;
    if (!m[0]) continue;
    if (i > last) out.push({ text: code.slice(last, i) });
    let g = 1;
    while (g < m.length && m[g] === undefined) g++;
    out.push({ text: m[0], cls: classes[g - 1] });
    last = i + m[0].length;
  }
  if (last < code.length) out.push({ text: code.slice(last) });
  return out;
}

export const LANG_LABELS: Record<string, string> = {
  asm: "Assembly", c: "C", cpp: "C++", csharp: "C#", python: "Python", cmd: "Command Prompt", powershell: "PowerShell",
  hex: "Hex", json: "JSON", text: "Text", "": "Text",
};
