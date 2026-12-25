/** Conditional jumps on x86 (Intel manual, Jcc). Short form: one opcode byte + 8-bit offset. Near form: 0F xx + 32-bit offset. */
export interface JccRef {
  mnemonic: string;
  aliases: string[];
  condition: string;
  flags: string;
  kind: "signed" | "unsigned" | "flag" | "register";
  short: string;
  near: string;
  /** supported by the MIHx01 simulators */
  simulated: boolean;
  /** the jump with the opposite condition */
  opposite: string;
}

export const JCC: JccRef[] = [
  { mnemonic: "je", aliases: ["jz"], condition: "Equal / zero", flags: "ZF = 1", kind: "flag", short: "74", near: "0F 84", simulated: true, opposite: "jne" },
  { mnemonic: "jne", aliases: ["jnz"], condition: "Not equal / not zero", flags: "ZF = 0", kind: "flag", short: "75", near: "0F 85", simulated: true, opposite: "je" },
  { mnemonic: "ja", aliases: ["jnbe"], condition: "Above (unsigned >)", flags: "CF = 0 and ZF = 0", kind: "unsigned", short: "77", near: "0F 87", simulated: true, opposite: "jbe" },
  { mnemonic: "jae", aliases: ["jnb", "jnc"], condition: "Above or equal (unsigned >=)", flags: "CF = 0", kind: "unsigned", short: "73", near: "0F 83", simulated: true, opposite: "jb" },
  { mnemonic: "jb", aliases: ["jnae", "jc"], condition: "Below (unsigned <)", flags: "CF = 1", kind: "unsigned", short: "72", near: "0F 82", simulated: true, opposite: "jae" },
  { mnemonic: "jbe", aliases: ["jna"], condition: "Below or equal (unsigned <=)", flags: "CF = 1 or ZF = 1", kind: "unsigned", short: "76", near: "0F 86", simulated: true, opposite: "ja" },
  { mnemonic: "jg", aliases: ["jnle"], condition: "Greater (signed >)", flags: "ZF = 0 and SF = OF", kind: "signed", short: "7F", near: "0F 8F", simulated: true, opposite: "jle" },
  { mnemonic: "jge", aliases: ["jnl"], condition: "Greater or equal (signed >=)", flags: "SF = OF", kind: "signed", short: "7D", near: "0F 8D", simulated: true, opposite: "jl" },
  { mnemonic: "jl", aliases: ["jnge"], condition: "Less (signed <)", flags: "SF != OF", kind: "signed", short: "7C", near: "0F 8C", simulated: true, opposite: "jge" },
  { mnemonic: "jle", aliases: ["jng"], condition: "Less or equal (signed <=)", flags: "ZF = 1 or SF != OF", kind: "signed", short: "7E", near: "0F 8E", simulated: true, opposite: "jg" },
  { mnemonic: "js", aliases: [], condition: "Sign (negative)", flags: "SF = 1", kind: "flag", short: "78", near: "0F 88", simulated: true, opposite: "jns" },
  { mnemonic: "jns", aliases: [], condition: "No sign (zero or positive)", flags: "SF = 0", kind: "flag", short: "79", near: "0F 89", simulated: true, opposite: "js" },
  { mnemonic: "jo", aliases: [], condition: "Overflow", flags: "OF = 1", kind: "flag", short: "70", near: "0F 80", simulated: true, opposite: "jno" },
  { mnemonic: "jno", aliases: [], condition: "No overflow", flags: "OF = 0", kind: "flag", short: "71", near: "0F 81", simulated: true, opposite: "jo" },
  { mnemonic: "jp", aliases: ["jpe"], condition: "Parity even", flags: "PF = 1", kind: "flag", short: "7A", near: "0F 8A", simulated: false, opposite: "jnp" },
  { mnemonic: "jnp", aliases: ["jpo"], condition: "Parity odd", flags: "PF = 0", kind: "flag", short: "7B", near: "0F 8B", simulated: false, opposite: "jp" },
  { mnemonic: "jecxz", aliases: [], condition: "ECX is zero", flags: "ECX = 0 (no flags read)", kind: "register", short: "E3", near: "none", simulated: true, opposite: "" },
];

/** After `cmp a, b`: which jump to use for each C comparison. */
export const CMP_GUIDE: { c: string; signed: string; unsigned: string }[] = [
  { c: "a == b", signed: "je", unsigned: "je" },
  { c: "a != b", signed: "jne", unsigned: "jne" },
  { c: "a > b", signed: "jg", unsigned: "ja" },
  { c: "a >= b", signed: "jge", unsigned: "jae" },
  { c: "a < b", signed: "jl", unsigned: "jb" },
  { c: "a <= b", signed: "jle", unsigned: "jbe" },
];
