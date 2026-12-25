import { md5, sha256, utf8Encode } from "../../engine/bytes";
import HashLab, { hashDiff } from "../../widgets/static/HashLab";
import { lazy, numEq } from "../shared/check";
import { sample } from "../shared/data";
import { defineLab } from "../shared/define";

const hexHash = (v: string, want: string) => {
  const t = v.trim().toLowerCase().replace(/[^0-9a-f]/g, "");
  if (!t) return { ok: false as const, msg: "Paste the hash: hex digits only." };
  if (t === want) return true;
  if (t.length !== want.length) return { ok: false as const, msg: `This hash has ${want.length} hex digits; yours has ${t.length}. Check you copied the right algorithm.` };
  return false;
};

const T_SHA = lazy(() => sha256(sample("trainer01.exe")));
const T_MD5 = lazy(() => md5(sample("trainer01.exe")));
/** the avalanche case the Hash lab opens with: text "MIHx01", flip bit 0 of the last byte */
export const AVALANCHE = lazy(() => {
  const a = utf8Encode("MIHx01");
  const b = a.slice();
  b[b.length - 1] ^= 1;
  const d = hashDiff(sha256(a), sha256(b));
  return { from: "MIHx01", to: new TextDecoder().decode(b), digits: d.digits, bits: d.bits };
});

function Environment() {
  return <HashLab config={{ sample: "trainer01.exe" }} />;
}

export default defineLab({
  id: "lab-hashing",
  title: "Hashes as fingerprints",
  level: "beginner",
  track: "static",
  minutes: 20,
  summary: "Compute the SHA-256 and MD5 of a sample, prove that a new name keeps the hash, and see the avalanche effect.",
  lessons: ["hashing", "safe-lab", "detection-iocs-yara"],
  concepts: ["hash", "sha256", "md5", "ioc"],
  objective: "Fingerprint a sample with its hashes and understand what a hash proves and what it does not.",
  knowledge: [
    { lesson: "hashing", why: "MD5, SHA-1, SHA-256 and the avalanche effect." },
    { lesson: "safe-lab", why: "Hash a sample first, so you can always prove which file you studied." },
    { lesson: "detection-iocs-yara", why: "File hashes are indicators of compromise." },
  ],
  scenario: {
    file: "trainer01.exe",
    story: [
      "A colleague sends you `trainer01.exe` and asks: is this the same file that was reported last week?",
      "Before you open it in any tool, you record its hashes. Hashes depend only on the bytes, never on the name.",
    ],
  },
  layout: "split",
  Environment,
  tasks: [
    {
      id: "sha256",
      kind: "text",
      prompt: "In File mode with `trainer01.exe`, copy its SHA-256.",
      label: "SHA-256 (64 hex digits)",
      hints: ["The widget opens in File mode with trainer01.exe. Use the copy button next to SHA-256.", "SHA-256 has 64 hex digits. MD5 has 32."],
      explain: "This SHA-256 is the file's fingerprint in reports and threat intelligence searches. The widget's badge also shows that it matches the published value of the training file.",
      check: (v) => hexHash(v, T_SHA()),
      answer: () => T_SHA(),
      wrong: "0".repeat(64),
    },
    {
      id: "md5",
      kind: "text",
      prompt: "Now copy its MD5.",
      label: "MD5 (32 hex digits)",
      hints: ["The MD5 row is above SHA-1 and SHA-256.", "MD5 is short: 32 hex digits."],
      explain: "MD5 is still used to look files up, but people can make two different files with the same MD5 on purpose. Report SHA-256 as the main fingerprint.",
      check: (v) => hexHash(v, T_MD5()),
      answer: () => T_MD5(),
      wrong: "0".repeat(32),
    },
    {
      id: "rename",
      kind: "choice",
      prompt: "Someone renames the file to `invoice_2026.pdf.exe`. What happens to its SHA-256?",
      options: ["It changes, because the name is different.", "It stays the same, because the bytes are the same.", "Only the first digits change."],
      why: ["The name is stored by the file system, not inside the file's bytes.", "", "A hash never changes in part: it is the same or completely different."],
      hints: ["What does a hash function read as its input?", "The widget has a rename check that shows the hash with a new name."],
      explain: "The hash is computed over the content only. A new name, date or folder does not change it, so a renamed copy is still found by its hash.",
      correct: () => (sha256(sample("trainer01.exe").slice()) === T_SHA() ? 1 : 0),
    },
    {
      id: "avalanche",
      kind: "text",
      prompt: () => `Switch to Text mode and keep the text \`${"MIHx01"}\`. Flip bit 0 of the last byte. How many of the 64 SHA-256 hex digits change?`,
      label: "Changed hex digits",
      hints: ["The avalanche part of the widget starts on the last byte, bit 0. Read the Changed column of the SHA-256 row.", `Flipping bit 0 of "1" (0x31) gives "0" (0x30): one bit of input changes.`],
      explain: () => `${AVALANCHE().digits} of 64 hex digits (${AVALANCHE().bits} of 256 bits) change when "${AVALANCHE().from}" becomes "${AVALANCHE().to}". One tiny change gives a completely new hash, so a hash cannot find "similar" files.`,
      check: (v) => numEq(v, AVALANCHE().digits),
      answer: () => String(AVALANCHE().digits),
      wrong: "1",
    },
    {
      id: "overlay",
      kind: "choice",
      prompt: "`overlay.exe` is `trainer01.exe` with 4 KB added at the end. Will a hash search for trainer01.exe's SHA-256 find overlay.exe?",
      options: ["Yes, most of the bytes are the same.", "No: every extra byte changes the whole hash."],
      hints: ["Pick overlay.exe in File mode and compare its SHA-256 with the one you copied.", "Think of the avalanche you just saw."],
      explain: "Adding one byte, or 4096, gives a new SHA-256. This is why analysts also use fuzzy or structural fingerprints (imphash, ssdeep, rules on strings) to find related files.",
      correct: () => (sha256(sample("overlay.exe")) === T_SHA() ? 0 : 1),
    },
  ],
  solution: () => [
    `File mode, trainer01.exe: SHA-256 ${T_SHA()}.`,
    `MD5 ${T_MD5()}.`,
    "A new name keeps every byte, so the hash stays the same.",
    `Text "${AVALANCHE().from}" to "${AVALANCHE().to}": ${AVALANCHE().digits} of 64 SHA-256 hex digits change.`,
    `overlay.exe has SHA-256 ${sha256(sample("overlay.exe"))}: a different file for every hash search.`,
  ],
  explore: [
    "Type the same word in the Hash lab as UTF-8 and think of it as UTF-16LE: the bytes differ, so the hashes differ. Which form would a YARA rule need?",
    "In the `pe-explorer` widget, find the imphash of trainer01.exe and overlay.exe. Are they the same? Why?",
    "Write a one-line IOC entry for trainer01.exe: name, size, SHA-256 and where you found it.",
  ],
});
