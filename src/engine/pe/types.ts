/** Types for the MIHx01 PE parser. All offsets are file offsets unless named RVA or VA. */

import type { MagicMatch } from '../bytes/magic';

export type FieldValue = number | bigint | string;

/** One header field, ready to show in a table. */
export interface Field {
  name: string;
  /** File offset of the field. */
  offset: number;
  /** Size in bytes. */
  size: number;
  value: FieldValue;
  /** Value as 0x-prefixed hex (zero padded to the field size), or hex bytes for strings. */
  hex: string;
  /** One short plain-English sentence. */
  meaning: string;
  /** Decoded extra text (flag names, machine name, date...), if any. */
  decoded?: string;
}

export type Severity = 'info' | 'low' | 'medium' | 'high';

export interface Anomaly {
  id: string;
  severity: Severity;
  message: string;
  /** Where in the file (e.g. "section .text", "optional header"). */
  where?: string;
}

export interface DosStub {
  offset: number;
  size: number;
  /** The "This program cannot be run in DOS mode." text if found in the stub. */
  message: string | null;
  messageOffset: number | null;
}

export interface DosHeader {
  fields: Field[];
  e_magic: number;
  e_lfanew: number;
  stub: DosStub;
}

export interface RichEntry {
  /** Full comp id: (productId << 16) | build. */
  compId: number;
  productId: number;
  build: number;
  count: number;
  /** Offset of this entry's comp id dword. */
  offset: number;
}

export interface RichHeader {
  /** Offset of the "DanS" marker (after decoding). */
  offset: number;
  /** Offset just after the XOR key that follows "Rich". */
  end: number;
  key: number;
  entries: RichEntry[];
  /** Checksum computed from the DOS header and entries. */
  computedChecksum: number;
  /** True when the computed checksum equals the key. A mismatch suggests editing. */
  checksumValid: boolean;
}

export interface FileHeader {
  offset: number;
  fields: Field[];
  machine: number;
  machineName: string;
  numberOfSections: number;
  timeDateStamp: number;
  /** ISO 8601 UTC, or null for 0. */
  timeDateStampIso: string | null;
  pointerToSymbolTable: number;
  numberOfSymbols: number;
  sizeOfOptionalHeader: number;
  characteristics: number;
  characteristicsFlags: string[];
}

export interface OptionalHeader {
  offset: number;
  /** Size as declared by SizeOfOptionalHeader. */
  declaredSize: number;
  fields: Field[];
  magic: number;
  /** "PE32" (0x10B), "PE32+" (0x20B), "ROM" (0x107) or "unknown". */
  format: 'PE32' | 'PE32+' | 'ROM' | 'unknown';
  addressOfEntryPoint: number;
  baseOfCode: number;
  /** Only in PE32. */
  baseOfData: number | null;
  imageBase: bigint;
  sectionAlignment: number;
  fileAlignment: number;
  sizeOfImage: number;
  sizeOfHeaders: number;
  checkSum: number;
  subsystem: number;
  subsystemName: string;
  dllCharacteristics: number;
  dllCharacteristicsFlags: string[];
  numberOfRvaAndSizes: number;
}

export interface DataDirectory {
  index: number;
  name: string;
  /** Plain-English purpose of this directory. */
  meaning: string;
  /** Offset of the 8-byte directory entry inside the optional header. */
  entryOffset: number;
  /** Address field. An RVA for every directory except Security (index 4), where it is a file offset. */
  rva: number;
  size: number;
  present: boolean;
  /** Section holding the data (null if none or not applicable). */
  section: string | null;
  /** File offset of the data (for Security this is the address itself). */
  fileOffset: number | null;
}

export interface Section {
  index: number;
  name: string;
  /** Raw 8 name bytes as hex. */
  rawName: string;
  headerOffset: number;
  fields: Field[];
  virtualSize: number;
  virtualAddress: number;
  sizeOfRawData: number;
  pointerToRawData: number;
  pointerToRelocations: number;
  pointerToLinenumbers: number;
  numberOfRelocations: number;
  numberOfLinenumbers: number;
  characteristics: number;
  flags: string[];
  readable: boolean;
  writable: boolean;
  executable: boolean;
  /** Entropy of the raw data that is present in the file (bits per byte). */
  entropy: number;
  containsEntryPoint: boolean;
  /** Short anomaly messages for this section (also listed in PEFile.anomalies). */
  anomalies: string[];
}

export interface ImportFunction {
  /** Name, or null when imported by ordinal. */
  name: string | null;
  hint: number | null;
  ordinal: number | null;
  /** For ordinal imports: name from the ws2_32/wsock32/oleaut32 table, if known. */
  ordinalName: string | null;
  /** RVA of this function's IAT slot (what the code calls through). */
  iatRva: number;
  /** VA of the IAT slot (ImageBase + iatRva). */
  iatVa: bigint;
  /** RVA of the matching Import Name Table slot, or null if there is no INT. */
  intRva: number | null;
  /** Raw thunk value read from the INT (or IAT when no INT). */
  thunk: bigint;
  /** RVA of the IMAGE_IMPORT_BY_NAME (hint + name), for named imports. */
  hintNameRva: number | null;
}

export interface ImportDll {
  dll: string;
  descriptorOffset: number;
  /** OriginalFirstThunk: RVA of the Import Name Table (0 if missing). */
  intRva: number;
  /** FirstThunk: RVA of the Import Address Table. */
  iatRva: number;
  nameRva: number;
  timeDateStamp: number;
  forwarderChain: number;
  /** TimeDateStamp 0xFFFFFFFF or non-zero means the import was bound at link time. */
  bound: boolean;
  delayLoad: boolean;
  functions: ImportFunction[];
}

export interface BoundImport {
  dll: string;
  timeDateStamp: number;
  forwarderRefs: { dll: string; timeDateStamp: number }[];
}

export interface ExportFunction {
  /** Biased ordinal (Base + index). */
  ordinal: number;
  name: string | null;
  /** Index into AddressOfNames, or null if exported by ordinal only. */
  nameIndex: number | null;
  rva: number;
  /** "OTHERDLL.Function" when the RVA points inside the export directory. */
  forwarder: string | null;
  section: string | null;
}

export interface ExportInfo {
  offset: number;
  fields: Field[];
  dllName: string | null;
  base: number;
  numberOfFunctions: number;
  numberOfNames: number;
  timeDateStamp: number;
  functions: ExportFunction[];
}

export interface ResourceDataEntry {
  /** Path: type / name / language. */
  type: number | string;
  typeName: string;
  name: number | string;
  language: number;
  codePage: number;
  dataRva: number;
  size: number;
  fileOffset: number | null;
  entropy: number;
  magic: MagicMatch[];
}

export interface ResourceNode {
  /** Numeric id or name string. */
  id: number | string;
  /** For the type level: RT_ name when standard. */
  label: string;
  /** File offset of the directory entry (8 bytes) pointing here. */
  entryOffset: number;
  children: ResourceNode[];
  data: ResourceDataEntry | null;
}

export interface VersionInfo {
  fixed: {
    fileVersion: string;
    productVersion: string;
    fileFlags: number;
    fileOS: number;
    fileType: number;
    fileSubtype: number;
  } | null;
  /** String table entries, e.g. CompanyName -> "MIHx01 Training". */
  strings: Record<string, string>;
  /** Language/codepage keys like "040904b0". */
  stringTables: { key: string; entries: Record<string, string> }[];
  translations: { language: number; codePage: number }[];
}

export interface ResourceInfo {
  offset: number;
  tree: ResourceNode[];
  entries: ResourceDataEntry[];
  versionInfo: VersionInfo | null;
  manifest: string | null;
}

export interface RelocationInfo {
  blockCount: number;
  entryCount: number;
  /** Count by type name, e.g. { HIGHLOW: 812, ABSOLUTE: 9 }. */
  types: Record<string, number>;
  blocks: { pageRva: number; size: number; entries: number }[];
}

export interface TlsInfo {
  offset: number;
  fields: Field[];
  startAddressOfRawData: bigint;
  endAddressOfRawData: bigint;
  addressOfIndex: bigint;
  /** VA of the callback pointer array (0 = none). */
  addressOfCallBacks: bigint;
  /** Callback VAs (array read until a zero pointer, at most 64). */
  callbacks: bigint[];
  /** Callback RVAs (VA - ImageBase). */
  callbackRvas: number[];
}

export interface DebugEntry {
  offset: number;
  characteristics: number;
  timeDateStamp: number;
  majorVersion: number;
  minorVersion: number;
  type: number;
  typeName: string;
  sizeOfData: number;
  addressOfRawData: number;
  pointerToRawData: number;
  codeView: {
    signature: 'RSDS' | 'NB10' | string;
    /** {XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX} for RSDS; null for NB10. */
    guid: string | null;
    age: number;
    pdbPath: string;
    /** Symbol server id: GUID without dashes + age in hex (RSDS), or timestamp + age (NB10). */
    symbolId: string;
  } | null;
}

export interface CertificateInfo {
  /** The directory address is a FILE OFFSET, not an RVA. */
  fileOffset: number;
  size: number;
  /** True when offset + size fits in the file. */
  inFile: boolean;
  entries: { offset: number; length: number; revision: number; type: number; typeName: string }[];
}

export interface OverlayInfo {
  /** Same as pefile.get_overlay_data_start_offset(). */
  offset: number;
  size: number;
  entropy: number;
  magic: MagicMatch[];
  /** The certificate table lies inside the overlay range. */
  containsCertificate: boolean;
  /** Bytes in the overlay that are not the certificate table. */
  nonCertificateSize: number;
}

export interface ClrInfo {
  offset: number;
  cb: number;
  runtimeVersion: string;
  metadataRva: number;
  metadataSize: number;
  flags: number;
  flagNames: string[];
  entryPointToken: number;
  /** Version string from the metadata root ("v4.0.30319"), if readable. */
  metadataVersion: string | null;
}

export interface EntryPoint {
  rva: number;
  va: bigint;
  section: string | null;
  fileOffset: number | null;
}

export interface PEFile {
  size: number;
  /** MZ, PE signature and a file header were found. */
  isPE: boolean;
  is64: boolean;
  isDll: boolean;
  errors: string[];
  anomalies: Anomaly[];
  dos: DosHeader | null;
  rich: RichHeader | null;
  ntSignature: { offset: number; value: number; valid: boolean } | null;
  fileHeader: FileHeader | null;
  optionalHeader: OptionalHeader | null;
  dataDirectories: DataDirectory[];
  sections: Section[];
  entryPoint: EntryPoint | null;
  imports: ImportDll[];
  delayImports: ImportDll[];
  boundImports: BoundImport[];
  exports: ExportInfo | null;
  resources: ResourceInfo | null;
  relocations: RelocationInfo | null;
  tls: TlsInfo | null;
  debug: DebugEntry[];
  certificate: CertificateInfo | null;
  overlay: OverlayInfo | null;
  clr: ClrInfo | null;
  /** pefile-compatible imphash ('' when there are no imports). */
  imphash: string;
  /** The comma-joined list the imphash is the MD5 of. */
  imphashInput: string;
  /** The parsed bytes (kept so address helpers can read data). */
  bytes: Uint8Array;
}
