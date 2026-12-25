// Owned by the static widgets work.
import type { WidgetEntry } from "../types";
import HexViewer from "./HexViewer";
import BaseConverter from "./BaseConverter";
import EncodingLab from "./EncodingLab";
import EndiannessLab from "./EndiannessLab";
import HashLab from "./HashLab";
import MagicBytes from "./MagicBytes";
import StringAnalyzer from "./StringAnalyzer";
import EntropyViewer from "./EntropyViewer";
import PeExplorer from "./PeExplorer";
import AddressConverter from "./AddressConverter";
import ImportExplorer from "./ImportExplorer";
import Triage from "./Triage";

const list: WidgetEntry[] = [
  {
    id: "hex-viewer", title: "Hex viewer", track: "static", wide: true, component: HexViewer,
    description: "Every byte of a sample in hex and text, with the PE structure in colour and a byte inspector.",
    keywords: ["hex", "bytes", "offset", "inspector", "search", "hxd", "little-endian", "structure"],
  },
  {
    id: "base-converter", title: "Base converter", track: "foundations", component: BaseConverter,
    description: "Decimal, hex, binary and octal at 8 to 64 bits, signed and unsigned, with a clickable bit grid.",
    keywords: ["hex", "binary", "decimal", "two's complement", "signed", "bits"],
  },
  {
    id: "encoding-lab", title: "Encoding lab", track: "foundations", wide: true, component: EncodingLab,
    description: "See text as ASCII, UTF-8 and UTF-16 bytes, try Base64 and single-byte XOR.",
    keywords: ["ascii", "utf-8", "utf-16le", "base64", "xor", "unicode", "null terminator"],
  },
  {
    id: "endianness-lab", title: "Endianness lab", track: "foundations", component: EndiannessLab,
    description: "A value as little-endian and big-endian bytes in memory, and bytes read back as a number.",
    keywords: ["endianness", "little-endian", "big-endian", "byte order", "memory"],
  },
  {
    id: "hash-lab", title: "Hash lab", track: "static", component: HashLab,
    description: "MD5, SHA-1, SHA-256 and CRC-32 of text or a file, with the avalanche effect.",
    keywords: ["hash", "md5", "sha1", "sha256", "crc32", "avalanche", "ioc"],
  },
  {
    id: "magic-bytes", title: "Magic bytes", track: "static", wide: true, component: MagicBytes,
    description: "Identify a file by its first bytes and find files hidden inside it.",
    keywords: ["magic", "signature", "file type", "mz", "png", "embedded", "overlay"],
  },
  {
    id: "string-analyzer", title: "String analyzer", track: "static", wide: true, component: StringAnalyzer,
    description: "ASCII and UTF-16LE strings of a sample, tagged as URLs, paths, registry keys, flags and more.",
    keywords: ["strings", "ascii", "utf-16le", "wide", "url", "registry", "flags", "ioc", "pdb"],
  },
  {
    id: "entropy-viewer", title: "Entropy viewer", track: "static", wide: true, component: EntropyViewer,
    description: "Entropy per block and per section, and a normal file next to a packed one.",
    keywords: ["entropy", "packing", "upx", "compression", "encryption", "sections"],
  },
  {
    id: "pe-explorer", title: "PE explorer", track: "static", wide: true, component: PeExplorer,
    description: "Click through the real PE headers, sections and tables of a sample, field by field.",
    keywords: ["pe", "dos header", "nt headers", "optional header", "sections", "data directories", "imports", "exports", "tls", "rich"],
  },
  {
    id: "address-converter", title: "Address converter", track: "static", wide: true, component: AddressConverter,
    description: "Convert between file offset, RVA and VA with the section table, step by step, and practise.",
    keywords: ["rva", "va", "file offset", "image base", "aslr", "section table", "conversion"],
  },
  {
    id: "import-explorer", title: "Import explorer", track: "static", wide: true, component: ImportExplorer,
    description: "Imported DLLs and functions grouped by capability, with what each one could mean.",
    keywords: ["imports", "iat", "capabilities", "api", "att&ck", "exports", "getprocaddress"],
  },
  {
    id: "triage", title: "Triage workspace", track: "static", wide: true, component: Triage,
    description: "Drop your own file for a read-only static triage and a report, all inside the browser.",
    keywords: ["triage", "report", "hashes", "imphash", "packing", "strings", "own file"],
  },
];

export const STATIC_WIDGETS: Record<string, WidgetEntry> = Object.fromEntries(list.map((w) => [w.id, w]));
