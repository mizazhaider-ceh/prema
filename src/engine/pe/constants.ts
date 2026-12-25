/** PE format constants with plain-English meanings (Microsoft PE/COFF specification names). */

export const MACHINE_NAMES: Record<number, string> = {
  0x0000: 'UNKNOWN',
  0x014c: 'I386 (x86, 32-bit)',
  0x0162: 'R3000',
  0x0166: 'R4000',
  0x0168: 'R10000',
  0x0169: 'WCEMIPSV2',
  0x0184: 'ALPHA',
  0x01a2: 'SH3',
  0x01a3: 'SH3DSP',
  0x01a6: 'SH4',
  0x01a8: 'SH5',
  0x01c0: 'ARM',
  0x01c2: 'THUMB',
  0x01c4: 'ARMNT (ARM Thumb-2)',
  0x01d3: 'AM33',
  0x01f0: 'POWERPC',
  0x01f1: 'POWERPCFP',
  0x0200: 'IA64 (Itanium)',
  0x0266: 'MIPS16',
  0x0284: 'ALPHA64',
  0x0366: 'MIPSFPU',
  0x0466: 'MIPSFPU16',
  0x0520: 'TRICORE',
  0x0ebc: 'EBC (EFI byte code)',
  0x5032: 'RISCV32',
  0x5064: 'RISCV64',
  0x5128: 'RISCV128',
  0x6232: 'LOONGARCH32',
  0x6264: 'LOONGARCH64',
  0x8664: 'AMD64 (x64, 64-bit)',
  0x9041: 'M32R',
  0xa641: 'ARM64EC',
  0xa64e: 'ARM64X',
  0xaa64: 'ARM64',
};

export const FILE_CHARACTERISTICS: [number, string, string][] = [
  [0x0001, 'RELOCS_STRIPPED', 'No base relocations: the image must load at its preferred base.'],
  [0x0002, 'EXECUTABLE_IMAGE', 'The file is a valid, linked image that can run.'],
  [0x0004, 'LINE_NUMS_STRIPPED', 'COFF line numbers removed (deprecated).'],
  [0x0008, 'LOCAL_SYMS_STRIPPED', 'COFF local symbols removed (deprecated).'],
  [0x0010, 'AGGRESSIVE_WS_TRIM', 'Obsolete working set trim flag.'],
  [0x0020, 'LARGE_ADDRESS_AWARE', 'Can handle addresses above 2 GB.'],
  [0x0040, 'RESERVED_0040', 'Reserved flag.'],
  [0x0080, 'BYTES_REVERSED_LO', 'Little-endian (deprecated).'],
  [0x0100, '32BIT_MACHINE', 'Built for a 32-bit word machine.'],
  [0x0200, 'DEBUG_STRIPPED', 'Debug information removed from the image.'],
  [0x0400, 'REMOVABLE_RUN_FROM_SWAP', 'If on removable media, copy to swap and run.'],
  [0x0800, 'NET_RUN_FROM_SWAP', 'If on the network, copy to swap and run.'],
  [0x1000, 'SYSTEM', 'A system file (for example a driver), not a user program.'],
  [0x2000, 'DLL', 'The image is a DLL: it is loaded by other programs, not started directly.'],
  [0x4000, 'UP_SYSTEM_ONLY', 'Run only on a uniprocessor machine.'],
  [0x8000, 'BYTES_REVERSED_HI', 'Big-endian (deprecated).'],
];

export const DLL_CHARACTERISTICS: [number, string, string][] = [
  [0x0001, 'RESERVED_0001', 'Reserved.'],
  [0x0002, 'RESERVED_0002', 'Reserved.'],
  [0x0004, 'RESERVED_0004', 'Reserved.'],
  [0x0008, 'RESERVED_0008', 'Reserved.'],
  [0x0020, 'HIGH_ENTROPY_VA', 'Supports 64-bit high-entropy ASLR.'],
  [0x0040, 'DYNAMIC_BASE', 'ASLR: the image can be loaded at a random base address.'],
  [0x0080, 'FORCE_INTEGRITY', 'Code integrity checks (signature) are enforced.'],
  [0x0100, 'NX_COMPAT', 'DEP: data pages are not executable.'],
  [0x0200, 'NO_ISOLATION', 'Isolation aware, but do not isolate the image.'],
  [0x0400, 'NO_SEH', 'Does not use structured exception handling.'],
  [0x0800, 'NO_BIND', 'Do not bind the image.'],
  [0x1000, 'APPCONTAINER', 'Must run in an AppContainer.'],
  [0x2000, 'WDM_DRIVER', 'A WDM driver.'],
  [0x4000, 'GUARD_CF', 'Control Flow Guard is supported.'],
  [0x8000, 'TERMINAL_SERVER_AWARE', 'Terminal Server aware.'],
];

export const SUBSYSTEMS: Record<number, string> = {
  0: 'UNKNOWN',
  1: 'NATIVE (driver or native process)',
  2: 'WINDOWS_GUI (graphical program)',
  3: 'WINDOWS_CUI (console program)',
  5: 'OS2_CUI',
  7: 'POSIX_CUI',
  8: 'NATIVE_WINDOWS',
  9: 'WINDOWS_CE_GUI',
  10: 'EFI_APPLICATION',
  11: 'EFI_BOOT_SERVICE_DRIVER',
  12: 'EFI_RUNTIME_DRIVER',
  13: 'EFI_ROM',
  14: 'XBOX',
  16: 'WINDOWS_BOOT_APPLICATION',
};

export const SECTION_FLAGS: [number, string][] = [
  [0x00000008, 'TYPE_NO_PAD'],
  [0x00000020, 'CNT_CODE'],
  [0x00000040, 'CNT_INITIALIZED_DATA'],
  [0x00000080, 'CNT_UNINITIALIZED_DATA'],
  [0x00000100, 'LNK_OTHER'],
  [0x00000200, 'LNK_INFO'],
  [0x00000800, 'LNK_REMOVE'],
  [0x00001000, 'LNK_COMDAT'],
  [0x00004000, 'NO_DEFER_SPEC_EXC'],
  [0x00008000, 'GPREL'],
  [0x00020000, 'MEM_PURGEABLE'],
  [0x00040000, 'MEM_LOCKED'],
  [0x00080000, 'MEM_PRELOAD'],
  [0x01000000, 'LNK_NRELOC_OVFL'],
  [0x02000000, 'MEM_DISCARDABLE'],
  [0x04000000, 'MEM_NOT_CACHED'],
  [0x08000000, 'MEM_NOT_PAGED'],
  [0x10000000, 'MEM_SHARED'],
  [0x20000000, 'MEM_EXECUTE'],
  [0x40000000, 'MEM_READ'],
  [0x80000000, 'MEM_WRITE'],
];

export const SCN_MEM_EXECUTE = 0x20000000;
export const SCN_MEM_READ = 0x40000000;
export const SCN_MEM_WRITE = 0x80000000;
export const SCN_CNT_CODE = 0x20;
export const SCN_CNT_UNINITIALIZED_DATA = 0x80;

/** Decodes the alignment nibble (bits 20-23) of section characteristics (object files only). */
export function sectionAlignFlag(ch: number): string | null {
  const n = (ch >>> 20) & 0xf;
  if (n === 0 || n > 14) return null;
  return `ALIGN_${1 << (n - 1)}BYTES`;
}

export const DATA_DIRECTORY_NAMES: [string, string][] = [
  ['EXPORT', 'Functions and data this image offers to other modules.'],
  ['IMPORT', 'DLLs and functions this image needs (import descriptors).'],
  ['RESOURCE', 'Resource tree: icons, version info, manifest, dialogs, embedded data.'],
  ['EXCEPTION', 'Exception handler tables (x64/ARM unwind info, .pdata).'],
  ['SECURITY', 'Authenticode certificate table. Its address is a FILE OFFSET, not an RVA, and it is not loaded into memory.'],
  ['BASERELOC', 'Base relocations: addresses to patch when the image loads somewhere other than its preferred base.'],
  ['DEBUG', 'Debug directory: PDB path and other debug records.'],
  ['ARCHITECTURE', 'Reserved, must be zero.'],
  ['GLOBALPTR', 'Global pointer register value (some RISC CPUs).'],
  ['TLS', 'Thread Local Storage directory, including TLS callbacks that run before the entry point.'],
  ['LOAD_CONFIG', 'Load configuration: security cookie, SafeSEH and Control Flow Guard tables.'],
  ['BOUND_IMPORT', 'Pre-bound import addresses (an old load-time optimisation).'],
  ['IAT', 'Import Address Table: the slots the loader fills with real function addresses.'],
  ['DELAY_IMPORT', 'Delay-load imports: DLLs loaded on first use instead of at start-up.'],
  ['CLR_RUNTIME', 'CLR header: present in .NET assemblies.'],
  ['RESERVED', 'Reserved, must be zero.'],
];

export const RESOURCE_TYPES: Record<number, string> = {
  1: 'RT_CURSOR',
  2: 'RT_BITMAP',
  3: 'RT_ICON',
  4: 'RT_MENU',
  5: 'RT_DIALOG',
  6: 'RT_STRING',
  7: 'RT_FONTDIR',
  8: 'RT_FONT',
  9: 'RT_ACCELERATOR',
  10: 'RT_RCDATA',
  11: 'RT_MESSAGETABLE',
  12: 'RT_GROUP_CURSOR',
  14: 'RT_GROUP_ICON',
  16: 'RT_VERSION',
  17: 'RT_DLGINCLUDE',
  19: 'RT_PLUGPLAY',
  20: 'RT_VXD',
  21: 'RT_ANICURSOR',
  22: 'RT_ANIICON',
  23: 'RT_HTML',
  24: 'RT_MANIFEST',
};

export const DEBUG_TYPES: Record<number, string> = {
  0: 'UNKNOWN',
  1: 'COFF',
  2: 'CODEVIEW',
  3: 'FPO',
  4: 'MISC',
  5: 'EXCEPTION',
  6: 'FIXUP',
  7: 'OMAP_TO_SRC',
  8: 'OMAP_FROM_SRC',
  9: 'BORLAND',
  10: 'RESERVED10',
  11: 'CLSID',
  12: 'VC_FEATURE',
  13: 'POGO',
  14: 'ILTCG',
  15: 'MPX',
  16: 'REPRO',
  17: 'EMBEDDED_PORTABLE_PDB',
  19: 'PDBCHECKSUM',
  20: 'EX_DLLCHARACTERISTICS',
};

export const RELOCATION_TYPES: Record<number, string> = {
  0: 'ABSOLUTE',
  1: 'HIGH',
  2: 'LOW',
  3: 'HIGHLOW',
  4: 'HIGHADJ',
  5: 'MIPS_JMPADDR/ARM_MOV32',
  7: 'THUMB_MOV32',
  9: 'MIPS_JMPADDR16',
  10: 'DIR64',
};

export const CERTIFICATE_TYPES: Record<number, string> = {
  1: 'X509',
  2: 'PKCS_SIGNED_DATA (Authenticode)',
  3: 'RESERVED_1',
  4: 'TS_STACK_SIGNED',
};

export const COMIMAGE_FLAGS: [number, string][] = [
  [0x1, 'ILONLY'],
  [0x2, '32BITREQUIRED'],
  [0x4, 'IL_LIBRARY'],
  [0x8, 'STRONGNAMESIGNED'],
  [0x10, 'NATIVE_ENTRYPOINT'],
  [0x10000, 'TRACKDEBUGDATA'],
  [0x20000, '32BITPREFERRED'],
];

/** Section names that standard toolchains (MSVC, MinGW, Delphi, Go...) produce. */
export const KNOWN_SECTION_NAMES = new Set([
  '.text', '.code', 'CODE', '.data', 'DATA', '.rdata', '.idata', '.edata', '.pdata', '.xdata',
  '.rsrc', '.reloc', '.tls', '.bss', 'BSS', '.CRT', '.debug', '.didat', '.gfids', '.00cfg',
  '.textbss', '.sdata', '.sbss', '.srdata', '.orpc', '.cormeta', '.buildid', '.eh_fram', '.eh_frame',
  '.voltbl', '.retplne', '.fptable', '.giats', '.gljmp', '.symtab', '.ndata', '.itext', '.tls$',
  'INIT', 'PAGE', '.edata', '.drectve', '.idata$2', '.rodata', '.init', '.fini', '.ctors', '.dtors',
  '/4', '/14', '/29', '/41', '/55', '/67', '/80', '/91', '/102',
]);

/** Known packer section names, mapped to a hint. */
export const PACKER_SECTION_NAMES: Record<string, string> = {
  UPX0: 'UPX', UPX1: 'UPX', UPX2: 'UPX', 'UPX!': 'UPX', '.UPX0': 'UPX', '.UPX1': 'UPX',
  '.aspack': 'ASPack', '.adata': 'ASPack', ASPack: 'ASPack',
  '.MPRESS1': 'MPRESS', '.MPRESS2': 'MPRESS',
  '.petite': 'Petite', '.packed': 'generic packer', '.nsp0': 'NsPack', '.nsp1': 'NsPack', '.nsp2': 'NsPack',
  '.themida': 'Themida', '.vmp0': 'VMProtect', '.vmp1': 'VMProtect', '.vmp2': 'VMProtect',
  '.enigma1': 'Enigma', '.enigma2': 'Enigma', FSG: 'FSG', MEW: 'MEW', '.yP': 'Y0da', '.y0da': 'Y0da',
  PEC2: 'PECompact', pec1: 'PECompact', '.pec': 'PECompact', '.kkrunchy': 'kkrunchy',
};

// ---------------------------------------------------------------- field meanings
export const DOS_FIELDS: [string, number, string][] = [
  ['e_magic', 2, 'Signature "MZ" (0x5A4D). Every PE file starts with it.'],
  ['e_cblp', 2, 'Bytes used on the last 512-byte page of the DOS program.'],
  ['e_cp', 2, 'Number of 512-byte pages of the DOS program.'],
  ['e_crlc', 2, 'Number of DOS relocation entries.'],
  ['e_cparhdr', 2, 'Size of the DOS header in 16-byte paragraphs.'],
  ['e_minalloc', 2, 'Minimum extra memory (paragraphs) the DOS program needs.'],
  ['e_maxalloc', 2, 'Maximum extra memory (paragraphs) the DOS program wants.'],
  ['e_ss', 2, 'Initial DOS stack segment (relative).'],
  ['e_sp', 2, 'Initial DOS stack pointer.'],
  ['e_csum', 2, 'DOS checksum, usually 0 and never checked.'],
  ['e_ip', 2, 'Initial DOS instruction pointer.'],
  ['e_cs', 2, 'Initial DOS code segment (relative).'],
  ['e_lfarlc', 2, 'File offset of the DOS relocation table.'],
  ['e_ovno', 2, 'DOS overlay number, usually 0.'],
  ['e_res', 8, 'Reserved words (4 x 2 bytes), usually zero.'],
  ['e_oemid', 2, 'OEM identifier, usually 0.'],
  ['e_oeminfo', 2, 'OEM-specific information, usually 0.'],
  ['e_res2', 20, 'Reserved words (10 x 2 bytes), usually zero.'],
  ['e_lfanew', 4, 'File offset of the PE signature "PE\\0\\0". Windows jumps here to find the real headers.'],
];

export const COFF_MEANINGS: Record<string, string> = {
  Machine: 'The CPU type the code is built for.',
  NumberOfSections: 'How many entries the section table has.',
  TimeDateStamp: 'Link time as seconds since 1970-01-01 UTC. Easy to fake; reproducible builds use a hash.',
  PointerToSymbolTable: 'File offset of the COFF symbol table, normally 0 in images.',
  NumberOfSymbols: 'Number of COFF symbols, normally 0 in images.',
  SizeOfOptionalHeader: 'Size of the optional header that follows (224 for PE32, 240 for PE32+).',
  Characteristics: 'Flags describing the file: EXE or DLL, relocations stripped, 32-bit and more.',
};

export const OPTIONAL_MEANINGS: Record<string, string> = {
  Magic: 'Format: 0x10B means PE32 (32-bit), 0x20B means PE32+ (64-bit).',
  MajorLinkerVersion: 'Major version of the linker that built the file.',
  MinorLinkerVersion: 'Minor version of the linker that built the file.',
  SizeOfCode: 'Total size of all code sections, as the linker reports it.',
  SizeOfInitializedData: 'Total size of initialized data sections.',
  SizeOfUninitializedData: 'Total size of uninitialized data (.bss) sections.',
  AddressOfEntryPoint: 'RVA where execution starts (for a DLL: DllMain via the CRT). 0 for some DLLs.',
  BaseOfCode: 'RVA of the start of the code section.',
  BaseOfData: 'RVA of the start of the data section (PE32 only).',
  ImageBase: 'Preferred load address. With ASLR the real address changes each boot.',
  SectionAlignment: 'Section alignment in memory (usually 0x1000, one page).',
  FileAlignment: 'Section alignment in the file (usually 0x200).',
  MajorOperatingSystemVersion: 'Major version of the minimum required OS.',
  MinorOperatingSystemVersion: 'Minor version of the minimum required OS.',
  MajorImageVersion: 'Major version of this image (set by the developer).',
  MinorImageVersion: 'Minor version of this image.',
  MajorSubsystemVersion: 'Major version of the minimum subsystem version.',
  MinorSubsystemVersion: 'Minor version of the minimum subsystem version.',
  Win32VersionValue: 'Reserved, must be 0.',
  SizeOfImage: 'Size of the whole image in memory, a multiple of SectionAlignment.',
  SizeOfHeaders: 'Size of all headers in the file, rounded up to FileAlignment.',
  CheckSum: 'Image checksum. Only checked for drivers and some system DLLs; 0 is common.',
  Subsystem: 'Which Windows subsystem runs it: GUI, console, native, EFI...',
  DllCharacteristics: 'Security and loader flags: ASLR, DEP, CFG and more.',
  SizeOfStackReserve: 'Stack size to reserve for the main thread.',
  SizeOfStackCommit: 'Stack size to commit at start.',
  SizeOfHeapReserve: 'Default process heap size to reserve.',
  SizeOfHeapCommit: 'Default process heap size to commit at start.',
  LoaderFlags: 'Reserved, must be 0.',
  NumberOfRvaAndSizes: 'Number of data directory entries that follow (normally 16).',
};

export const SECTION_MEANINGS: Record<string, string> = {
  Name: 'Section name, up to 8 bytes. Only a label: the loader ignores it.',
  VirtualSize: 'Size of the section in memory. If bigger than the raw size, the rest is zero-filled.',
  VirtualAddress: 'RVA where the section starts in memory.',
  SizeOfRawData: 'Size of the section data in the file (a multiple of FileAlignment).',
  PointerToRawData: 'File offset where the section data starts.',
  PointerToRelocations: 'File offset of COFF relocations, 0 in images.',
  PointerToLinenumbers: 'File offset of COFF line numbers, 0 in images (deprecated).',
  NumberOfRelocations: 'Number of COFF relocations, 0 in images.',
  NumberOfLinenumbers: 'Number of COFF line numbers, 0 in images.',
  Characteristics: 'Flags: code or data, and the memory permissions read, write, execute.',
};

export function decodeFlags(value: number, table: [number, string, string?][]): string[] {
  const out: string[] = [];
  for (const [bit, name] of table) if ((value & bit) >>> 0 === bit && bit !== 0) out.push(name);
  return out;
}
