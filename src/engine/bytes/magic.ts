/**
 * File signatures ("magic numbers"). `identify` looks at the start of a buffer,
 * `scanEmbedded` finds signatures deeper inside (an embedded PE, PNG, ZIP...).
 */

export interface MagicSignature {
  id: string;
  name: string;
  extension: string;
  description: string;
  /** Offset of the signature bytes from the start of the file. */
  offset: number;
  bytes: number[];
  /**
   * Short or common signatures are "weak": they match by chance in random data.
   * A weak signature is only reported by scanEmbedded when its validator passes.
   */
  weak?: boolean;
  /** Extra structural check; `base` is the offset where the file would start. */
  validate?: (data: Uint8Array, base: number) => boolean;
}

export interface MagicMatch {
  id: string;
  name: string;
  extension: string;
  description: string;
  /** Offset where the identified file starts. */
  offset: number;
  /** Offset where the signature bytes themselves were found. */
  signatureOffset: number;
  confidence: 'high' | 'low';
}

const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));
const u16le = (d: Uint8Array, o: number) => (o + 2 <= d.length ? d[o] | (d[o + 1] << 8) : -1);
const u32le = (d: Uint8Array, o: number) =>
  o + 4 <= d.length ? (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0 : -1;
const u16be = (d: Uint8Array, o: number) => (o + 2 <= d.length ? (d[o] << 8) | d[o + 1] : -1);
const u32be = (d: Uint8Array, o: number) =>
  o + 4 <= d.length ? ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0 : -1;

function bytesAt(d: Uint8Array, o: number, b: number[]): boolean {
  if (o < 0 || o + b.length > d.length) return false;
  for (let i = 0; i < b.length; i++) if (d[o + i] !== b[i]) return false;
  return true;
}

/** MZ followed by a PE signature at e_lfanew. */
function hasPeSignature(d: Uint8Array, base: number): boolean {
  const lfanew = u32le(d, base + 0x3c);
  if (lfanew < 0x40 || lfanew > 0x10000000) return false;
  return bytesAt(d, base + lfanew, [0x50, 0x45, 0, 0]);
}

export const MAGIC_SIGNATURES: MagicSignature[] = [
  { id: 'pe', name: 'Windows PE executable', extension: 'exe/dll', offset: 0, bytes: [0x4d, 0x5a],
    description: 'MZ header with a valid PE signature at e_lfanew: a Windows EXE, DLL, SYS or similar.',
    validate: hasPeSignature },
  { id: 'mz', name: 'MZ (DOS) executable', extension: 'exe', offset: 0, bytes: [0x4d, 0x5a], weak: true,
    description: 'Starts with "MZ", the DOS executable header. Without a PE signature it is a plain DOS program or a damaged PE.' },
  { id: 'elf', name: 'ELF executable', extension: 'elf/so', offset: 0, bytes: [0x7f, 0x45, 0x4c, 0x46],
    description: 'Linux and Unix executable or shared library (Executable and Linkable Format).' },
  { id: 'macho32', name: 'Mach-O 32-bit (little-endian)', extension: 'macho', offset: 0, bytes: [0xce, 0xfa, 0xed, 0xfe],
    description: 'macOS/iOS 32-bit executable, little-endian (MH_MAGIC stored LE).' },
  { id: 'macho64', name: 'Mach-O 64-bit (little-endian)', extension: 'macho', offset: 0, bytes: [0xcf, 0xfa, 0xed, 0xfe],
    description: 'macOS/iOS 64-bit executable, little-endian (MH_MAGIC_64 stored LE).' },
  { id: 'macho32be', name: 'Mach-O 32-bit (big-endian)', extension: 'macho', offset: 0, bytes: [0xfe, 0xed, 0xfa, 0xce],
    description: 'Mach-O 32-bit, big-endian (older PowerPC Macs).' },
  { id: 'macho64be', name: 'Mach-O 64-bit (big-endian)', extension: 'macho', offset: 0, bytes: [0xfe, 0xed, 0xfa, 0xcf],
    description: 'Mach-O 64-bit, big-endian.' },
  { id: 'machofat', name: 'Mach-O universal (fat) binary', extension: 'macho', offset: 0, bytes: [0xca, 0xfe, 0xba, 0xbe],
    description: 'Several Mach-O binaries for different CPUs in one file. Shares CAFEBABE with Java class files; a small architecture count tells them apart.',
    validate: (d, b) => { const n = u32be(d, b + 4); return n >= 1 && n <= 30; } },
  { id: 'javaclass', name: 'Java class file', extension: 'class', offset: 0, bytes: [0xca, 0xfe, 0xba, 0xbe],
    description: 'Compiled Java bytecode. The major version after CAFEBABE is 45 or higher.',
    validate: (d, b) => u16be(d, b + 6) >= 45 && u16be(d, b + 6) < 100 },
  { id: 'wasm', name: 'WebAssembly module', extension: 'wasm', offset: 0, bytes: [0x00, 0x61, 0x73, 0x6d],
    description: 'Binary WebAssembly module ("\\0asm").',
    validate: (d, b) => u32le(d, b + 4) === 1 },
  { id: 'png', name: 'PNG image', extension: 'png', offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    description: 'Portable Network Graphics image.' },
  { id: 'jpeg', name: 'JPEG image', extension: 'jpg', offset: 0, bytes: [0xff, 0xd8, 0xff],
    description: 'JPEG image (starts with the SOI marker FF D8 followed by another marker).' },
  { id: 'gif87a', name: 'GIF image (87a)', extension: 'gif', offset: 0, bytes: ascii('GIF87a'),
    description: 'Graphics Interchange Format, version 87a.' },
  { id: 'gif89a', name: 'GIF image (89a)', extension: 'gif', offset: 0, bytes: ascii('GIF89a'),
    description: 'Graphics Interchange Format, version 89a.' },
  { id: 'bmp', name: 'BMP image', extension: 'bmp', offset: 0, bytes: ascii('BM'), weak: true,
    description: 'Windows bitmap. "BM" is short, so the header (reserved fields zero, known DIB header size) is checked too.',
    validate: (d, b) => {
      const reserved = u32le(d, b + 6);
      const dib = u32le(d, b + 14);
      return reserved === 0 && [12, 40, 52, 56, 64, 108, 124].includes(dib);
    } },
  { id: 'ico', name: 'Windows icon', extension: 'ico', offset: 0, bytes: [0x00, 0x00, 0x01, 0x00], weak: true,
    description: 'Windows ICO file (reserved 0, type 1). Checked by the image count and entry sizes.',
    validate: (d, b) => { const n = u16le(d, b + 4); return n >= 1 && n <= 64 && d[b + 6 + 3] === 0; } },
  { id: 'pdf', name: 'PDF document', extension: 'pdf', offset: 0, bytes: ascii('%PDF-'),
    description: 'Portable Document Format. Can carry JavaScript and embedded files.' },
  { id: 'ooxml', name: 'Office Open XML (docx/xlsx/pptx)', extension: 'docx/xlsx/pptx', offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04],
    description: 'A ZIP whose first entry is [Content_Types].xml: a modern Office document.',
    validate: (d, b) => { const n = u16le(d, b + 26); return n === 19 && bytesAt(d, b + 30, ascii('[Content_Types].xml')); } },
  { id: 'zip', name: 'ZIP archive', extension: 'zip', offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04],
    description: 'ZIP archive (local file header "PK\\3\\4"). Also JAR, APK, OOXML and many others.' },
  { id: 'zipempty', name: 'ZIP archive (empty)', extension: 'zip', offset: 0, bytes: [0x50, 0x4b, 0x05, 0x06],
    description: 'ZIP end-of-central-directory record at the start: an empty archive.' },
  { id: 'rar4', name: 'RAR archive (v1.5-4.x)', extension: 'rar', offset: 0, bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00],
    description: 'RAR archive, older format.' },
  { id: 'rar5', name: 'RAR archive (v5)', extension: 'rar', offset: 0, bytes: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00],
    description: 'RAR archive, version 5 format.' },
  { id: '7z', name: '7-Zip archive', extension: '7z', offset: 0, bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
    description: '7-Zip archive.' },
  { id: 'gzip', name: 'GZIP compressed data', extension: 'gz', offset: 0, bytes: [0x1f, 0x8b, 0x08],
    description: 'GZIP stream using DEFLATE.' },
  { id: 'bzip2', name: 'BZIP2 compressed data', extension: 'bz2', offset: 0, bytes: ascii('BZh'),
    description: 'BZIP2 stream; the 4th byte is the block size digit 1-9.',
    validate: (d, b) => d[b + 3] >= 0x31 && d[b + 3] <= 0x39 },
  { id: 'xz', name: 'XZ compressed data', extension: 'xz', offset: 0, bytes: [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00],
    description: 'XZ (LZMA2) stream.' },
  { id: 'cab', name: 'Microsoft Cabinet', extension: 'cab', offset: 0, bytes: ascii('MSCF'),
    description: 'Microsoft cabinet archive (used by installers and updates).',
    validate: (d, b) => u32le(d, b + 4) === 0 },
  { id: 'ole2', name: 'OLE2 Compound File', extension: 'doc/xls/msi', offset: 0, bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
    description: 'Compound File Binary: old Office documents (doc, xls, ppt), MSI installers. May contain VBA macros.' },
  { id: 'rtf', name: 'Rich Text Format', extension: 'rtf', offset: 0, bytes: ascii('{\\rtf'),
    description: 'RTF document. Can embed OLE objects.' },
  { id: 'sqlite', name: 'SQLite database', extension: 'sqlite/db', offset: 0, bytes: ascii('SQLite format 3\0'),
    description: 'SQLite 3 database (browser history, app data).' },
  { id: 'mp3id3', name: 'MP3 with ID3 tag', extension: 'mp3', offset: 0, bytes: ascii('ID3'),
    description: 'Audio file starting with an ID3v2 tag.',
    validate: (d, b) => d[b + 3] >= 2 && d[b + 3] <= 4 },
  { id: 'pcap', name: 'PCAP capture (little-endian)', extension: 'pcap', offset: 0, bytes: [0xd4, 0xc3, 0xb2, 0xa1],
    description: 'libpcap network capture, microsecond timestamps, little-endian.' },
  { id: 'pcapbe', name: 'PCAP capture (big-endian)', extension: 'pcap', offset: 0, bytes: [0xa1, 0xb2, 0xc3, 0xd4],
    description: 'libpcap network capture, big-endian.' },
  { id: 'pcapns', name: 'PCAP capture (nanosecond)', extension: 'pcap', offset: 0, bytes: [0x4d, 0x3c, 0xb2, 0xa1],
    description: 'libpcap network capture with nanosecond timestamps.' },
  { id: 'pcapng', name: 'PCAPNG capture', extension: 'pcapng', offset: 0, bytes: [0x0a, 0x0d, 0x0d, 0x0a],
    description: 'PCAP Next Generation capture (Section Header Block).',
    validate: (d, b) => { const m = u32le(d, b + 8); return m === 0x1a2b3c4d || m === 0x4d3c2b1a; } },
  { id: 'lnk', name: 'Windows shortcut (LNK)', extension: 'lnk', offset: 0,
    bytes: [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    description: 'Shell link: header size 0x4C and the shell link CLSID. Often used to start scripts.' },
  { id: 'regf', name: 'Windows registry hive', extension: 'dat/hive', offset: 0, bytes: ascii('regf'),
    description: 'Registry hive file (NTUSER.DAT, SYSTEM, SOFTWARE).' },
  { id: 'evtx', name: 'Windows event log (EVTX)', extension: 'evtx', offset: 0, bytes: ascii('ElfFile\0'),
    description: 'Windows XML event log file.' },
  { id: 'iso', name: 'ISO 9660 disc image', extension: 'iso', offset: 0x8001, bytes: ascii('CD001'),
    description: 'CD/DVD image; "CD001" is at offset 0x8001 (first volume descriptor).' },
  { id: 'tar', name: 'TAR archive (ustar)', extension: 'tar', offset: 257, bytes: ascii('ustar'),
    description: 'POSIX tar archive; "ustar" is at offset 257 of the first header.' },
  { id: 'script', name: 'Script with shebang', extension: 'sh/py', offset: 0, bytes: ascii('#!'), weak: true,
    description: 'Text script starting with "#!" and an interpreter path.',
    validate: (d, b) => d[b + 2] === 0x2f || (d[b + 2] === 0x20 && d[b + 3] === 0x2f) },
];

/** Signatures that would match at offset `base` (the file starts at base). */
function matchesAt(data: Uint8Array, sig: MagicSignature, base: number): 'high' | 'low' | null {
  if (!bytesAt(data, base + sig.offset, sig.bytes)) return null;
  if (sig.validate) {
    if (!sig.validate(data, base)) return null;
    return 'high';
  }
  return sig.weak ? 'low' : 'high';
}

function toMatch(sig: MagicSignature, base: number, confidence: 'high' | 'low'): MagicMatch {
  return {
    id: sig.id, name: sig.name, extension: sig.extension, description: sig.description,
    offset: base, signatureOffset: base + sig.offset, confidence,
  };
}

/**
 * Identifies the file type from the start of the buffer. Returns all matches,
 * most specific first (for example "Windows PE" before "MZ", "OOXML" before "ZIP").
 */
export function identify(data: Uint8Array): MagicMatch[] {
  const out: MagicMatch[] = [];
  for (const sig of MAGIC_SIGNATURES) {
    const c = matchesAt(data, sig, 0);
    if (c) out.push(toMatch(sig, 0, c));
  }
  // Drop the generic entry when a more specific one with the same bytes matched.
  const ids = new Set(out.map((m) => m.id));
  return out.filter((m) => !(m.id === 'mz' && ids.has('pe')) && !(m.id === 'zip' && ids.has('ooxml')));
}

export interface ScanOptions {
  /** Report weak, unvalidated signatures too (noisy). Default false. */
  includeWeak?: boolean;
  /** Only search from this offset (default 1: skip the file's own header). */
  from?: number;
  /** Maximum matches (default 1000). */
  max?: number;
  /** Restrict to these signature ids. */
  ids?: string[];
}

/** Finds file signatures at offsets greater than 0 (embedded files). */
export function scanEmbedded(data: Uint8Array, opts: ScanOptions = {}): MagicMatch[] {
  const from = Math.max(1, opts.from ?? 1);
  const max = opts.max ?? 1000;
  const sigs = MAGIC_SIGNATURES.filter((s) => !opts.ids || opts.ids.includes(s.id));
  const out: MagicMatch[] = [];
  for (const sig of sigs) {
    const first = sig.bytes[0];
    const startPos = from + sig.offset;
    for (let p = startPos; p + sig.bytes.length <= data.length; p++) {
      if (data[p] !== first) continue;
      const base = p - sig.offset;
      const c = matchesAt(data, sig, base);
      if (!c) continue;
      if (c === 'low' && !opts.includeWeak) continue;
      out.push(toMatch(sig, base, c));
      if (out.length >= max * 4) break;
    }
  }
  out.sort((a, b) => a.offset - b.offset);
  // Remove generic duplicates at the same offset.
  const res: MagicMatch[] = [];
  for (const m of out) {
    const dupe = out.some(
      (o) => o.offset === m.offset && ((m.id === 'mz' && o.id === 'pe') || (m.id === 'zip' && o.id === 'ooxml')),
    );
    if (!dupe) res.push(m);
    if (res.length >= max) break;
  }
  return res;
}
