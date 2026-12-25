/** PE format quick reference (32-bit PE32 unless noted). Offsets are hex. */
export interface FieldRef { offset: string; size: string; name: string; note: string }

export const DOS_HEADER: FieldRef[] = [
  { offset: "0x00", size: "WORD", name: "e_magic", note: "\"MZ\" (4D 5A). Every PE file starts with it." },
  { offset: "0x02", size: "WORD", name: "e_cblp", note: "Bytes on the last 512-byte page (old DOS field)." },
  { offset: "0x04", size: "WORD", name: "e_cp", note: "Pages in the file (old DOS field)." },
  { offset: "0x18", size: "WORD", name: "e_lfarlc", note: "Offset of the DOS relocation table, usually 0x40." },
  { offset: "0x1C", size: "8 bytes", name: "e_res", note: "Reserved." },
  { offset: "0x3C", size: "DWORD", name: "e_lfanew", note: "File offset of the NT headers (\"PE\\0\\0\"). Often 0x80 to 0x100." },
];

export const NT_SIGNATURE: FieldRef = { offset: "e_lfanew + 0x00", size: "DWORD", name: "Signature", note: "\"PE\\0\\0\" (50 45 00 00)." };

/** Offsets from the start of the COFF file header (e_lfanew + 4). */
export const FILE_HEADER: FieldRef[] = [
  { offset: "0x00", size: "WORD", name: "Machine", note: "0x014C = x86 (i386), 0x8664 = x64, 0xAA64 = ARM64." },
  { offset: "0x02", size: "WORD", name: "NumberOfSections", note: "Entries in the section table." },
  { offset: "0x04", size: "DWORD", name: "TimeDateStamp", note: "Link time, seconds since 1970-01-01 UTC. Easy to fake." },
  { offset: "0x08", size: "DWORD", name: "PointerToSymbolTable", note: "Usually 0 for images." },
  { offset: "0x0C", size: "DWORD", name: "NumberOfSymbols", note: "Usually 0 for images." },
  { offset: "0x10", size: "WORD", name: "SizeOfOptionalHeader", note: "0xE0 for PE32, 0xF0 for PE32+." },
  { offset: "0x12", size: "WORD", name: "Characteristics", note: "File flags, see below. 0x2000 means DLL." },
];

/** Offsets from the start of the optional header (e_lfanew + 0x18). PE32. */
export const OPTIONAL_HEADER: FieldRef[] = [
  { offset: "0x00", size: "WORD", name: "Magic", note: "0x10B = PE32 (32-bit), 0x20B = PE32+ (64-bit)." },
  { offset: "0x02", size: "BYTE", name: "MajorLinkerVersion", note: "Linker version, a weak toolchain hint." },
  { offset: "0x04", size: "DWORD", name: "SizeOfCode", note: "Total size of code sections." },
  { offset: "0x10", size: "DWORD", name: "AddressOfEntryPoint", note: "RVA of the first instruction run. 0 is allowed for a DLL." },
  { offset: "0x14", size: "DWORD", name: "BaseOfCode", note: "RVA of the start of code." },
  { offset: "0x18", size: "DWORD", name: "BaseOfData", note: "PE32 only. Not present in PE32+." },
  { offset: "0x1C", size: "DWORD", name: "ImageBase", note: "Preferred load address. 0x00400000 for EXEs, 0x10000000 for DLLs (defaults). PE32+: QWORD at 0x18." },
  { offset: "0x20", size: "DWORD", name: "SectionAlignment", note: "Section alignment in memory, usually 0x1000." },
  { offset: "0x24", size: "DWORD", name: "FileAlignment", note: "Section alignment in the file, usually 0x200." },
  { offset: "0x30", size: "WORD", name: "MajorSubsystemVersion", note: "Minimum Windows version (6 = Vista and later)." },
  { offset: "0x38", size: "DWORD", name: "SizeOfImage", note: "Size in memory, a multiple of SectionAlignment." },
  { offset: "0x3C", size: "DWORD", name: "SizeOfHeaders", note: "Size of all headers in the file, a multiple of FileAlignment." },
  { offset: "0x40", size: "DWORD", name: "CheckSum", note: "Checked only for drivers and some system files." },
  { offset: "0x44", size: "WORD", name: "Subsystem", note: "2 = Windows GUI, 3 = Windows console." },
  { offset: "0x46", size: "WORD", name: "DllCharacteristics", note: "Security flags such as ASLR and DEP, see below." },
  { offset: "0x48", size: "DWORD", name: "SizeOfStackReserve", note: "PE32+ uses QWORDs from here, so later offsets move by 0x10." },
  { offset: "0x5C", size: "DWORD", name: "NumberOfRvaAndSizes", note: "Number of data directories, normally 16." },
  { offset: "0x60", size: "16 x 8 bytes", name: "DataDirectory[16]", note: "RVA + Size pairs. PE32+: starts at 0x70." },
];

export const DATA_DIRECTORIES: { index: number; name: string; note: string }[] = [
  { index: 0, name: "Export", note: "Functions this file offers (DLLs)." },
  { index: 1, name: "Import", note: "DLLs and functions this file needs." },
  { index: 2, name: "Resource", note: "The .rsrc tree: icons, dialogs, version info, embedded files." },
  { index: 3, name: "Exception", note: "Unwind data (mainly x64)." },
  { index: 4, name: "Certificate (Security)", note: "Authenticode signature. Its address is a FILE OFFSET, not an RVA." },
  { index: 5, name: "Base relocation", note: "The .reloc table, used when the image cannot load at ImageBase." },
  { index: 6, name: "Debug", note: "Debug directory, often with a PDB path." },
  { index: 7, name: "Architecture", note: "Reserved, must be 0." },
  { index: 8, name: "Global pointer", note: "Not used on x86." },
  { index: 9, name: "TLS", note: "Thread local storage. TLS callbacks run before the entry point." },
  { index: 10, name: "Load config", note: "Security cookie, SafeSEH table, CFG data." },
  { index: 11, name: "Bound import", note: "Pre-bound import addresses (old optimisation)." },
  { index: 12, name: "IAT", note: "Import address table, filled by the loader." },
  { index: 13, name: "Delay import", note: "Imports loaded on first use." },
  { index: 14, name: "CLR runtime header", note: "Present in .NET assemblies." },
  { index: 15, name: "Reserved", note: "Must be 0." },
];

export interface FlagRef { value: string; name: string; note: string }

export const FILE_CHARACTERISTICS: FlagRef[] = [
  { value: "0x0001", name: "RELOCS_STRIPPED", note: "No relocations: the image can only load at ImageBase." },
  { value: "0x0002", name: "EXECUTABLE_IMAGE", note: "A valid image that can run." },
  { value: "0x0020", name: "LARGE_ADDRESS_AWARE", note: "Can use addresses above 2 GB." },
  { value: "0x0100", name: "32BIT_MACHINE", note: "Built for a 32-bit machine." },
  { value: "0x0200", name: "DEBUG_STRIPPED", note: "Debug information removed." },
  { value: "0x1000", name: "SYSTEM", note: "A system file such as a driver." },
  { value: "0x2000", name: "DLL", note: "The file is a DLL." },
];

export const DLL_CHARACTERISTICS: FlagRef[] = [
  { value: "0x0020", name: "HIGH_ENTROPY_VA", note: "64-bit ASLR with a large address space." },
  { value: "0x0040", name: "DYNAMIC_BASE", note: "ASLR: the image may load at a random base." },
  { value: "0x0080", name: "FORCE_INTEGRITY", note: "Code signature checks are enforced." },
  { value: "0x0100", name: "NX_COMPAT", note: "DEP: data pages are not executable." },
  { value: "0x0200", name: "NO_ISOLATION", note: "Do not use side-by-side manifests." },
  { value: "0x0400", name: "NO_SEH", note: "No structured exception handlers in this image." },
  { value: "0x0800", name: "NO_BIND", note: "Do not bind the image." },
  { value: "0x1000", name: "APPCONTAINER", note: "Must run in an AppContainer." },
  { value: "0x2000", name: "WDM_DRIVER", note: "A WDM driver." },
  { value: "0x4000", name: "GUARD_CF", note: "Control Flow Guard is on." },
  { value: "0x8000", name: "TERMINAL_SERVER_AWARE", note: "Aware of Remote Desktop sessions." },
];

/** Offsets inside one 40-byte section header. */
export const SECTION_HEADER: FieldRef[] = [
  { offset: "0x00", size: "8 bytes", name: "Name", note: "Padded with zeros, not always zero-terminated." },
  { offset: "0x08", size: "DWORD", name: "VirtualSize", note: "Size in memory." },
  { offset: "0x0C", size: "DWORD", name: "VirtualAddress", note: "RVA where the section starts in memory." },
  { offset: "0x10", size: "DWORD", name: "SizeOfRawData", note: "Size in the file, a multiple of FileAlignment." },
  { offset: "0x14", size: "DWORD", name: "PointerToRawData", note: "File offset where the section starts." },
  { offset: "0x18", size: "DWORD", name: "PointerToRelocations", note: "0 for images." },
  { offset: "0x1C", size: "DWORD", name: "PointerToLinenumbers", note: "0 for images." },
  { offset: "0x20", size: "WORD", name: "NumberOfRelocations", note: "0 for images." },
  { offset: "0x22", size: "WORD", name: "NumberOfLinenumbers", note: "0 for images." },
  { offset: "0x24", size: "DWORD", name: "Characteristics", note: "Section flags, see below." },
];

export const SECTION_FLAGS: FlagRef[] = [
  { value: "0x00000020", name: "CNT_CODE", note: "Contains code." },
  { value: "0x00000040", name: "CNT_INITIALIZED_DATA", note: "Contains initialised data." },
  { value: "0x00000080", name: "CNT_UNINITIALIZED_DATA", note: "Contains zero-filled data (.bss)." },
  { value: "0x02000000", name: "MEM_DISCARDABLE", note: "Can be dropped after loading (.reloc)." },
  { value: "0x10000000", name: "MEM_SHARED", note: "Shared between processes." },
  { value: "0x20000000", name: "MEM_EXECUTE", note: "Can run as code." },
  { value: "0x40000000", name: "MEM_READ", note: "Can be read." },
  { value: "0x80000000", name: "MEM_WRITE", note: "Can be written." },
];

export const COMMON_SECTIONS: { name: string; flags: string; meaning: string }[] = [
  { name: ".text", flags: "0x60000020", meaning: "Code. Read and execute." },
  { name: ".rdata", flags: "0x40000040", meaning: "Read-only data: strings, import tables, constants." },
  { name: ".data", flags: "0xC0000040", meaning: "Global variables. Read and write." },
  { name: ".rsrc", flags: "0x40000040", meaning: "Resources. Read only." },
  { name: ".reloc", flags: "0x42000040", meaning: "Base relocations. Read, discardable." },
  { name: "write + execute", flags: "0xE0000020 / 0xE0000040", meaning: "Read, write and execute together: unusual, common in packed files." },
];
