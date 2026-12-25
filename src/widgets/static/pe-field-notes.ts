/**
 * Field notes for the PE explorer detail card: what a header field is, how the Windows loader
 * uses it, why analysts look at it, and common mistakes. Written for MIHx01 in plain English.
 *
 * Keys are `${group}.${fieldName}` where group is DOS, NT, COFF, OPT, DD (data directory entry)
 * or SEC (section header). Field names match the engine's Field.name values.
 */

export interface FieldNote {
  /** Display name, usually the official field name. */
  name: string;
  /** Size in plain words, e.g. "4 bytes (DWORD)". */
  size: string;
  /** What the field is. */
  meaning: string;
  /** How the Windows loader uses it (or that it ignores it). */
  loader: string;
  /** Why an analyst looks at it. */
  why: string;
  /** Common mistakes learners make. */
  mistakes: string;
}

type N = Omit<FieldNote, 'name'>;
const W = '2 bytes (WORD)';
const D = '4 bytes (DWORD)';
const B = '1 byte';

const DOS: Record<string, N> = {
  e_magic: {
    size: W,
    meaning: 'The file signature "MZ" (bytes 4D 5A). Read as a little-endian WORD it is 0x5A4D.',
    loader: 'Checked first. Without MZ the file is not loaded as a PE image.',
    why: 'Fastest way to spot a Windows executable, whatever its extension. A second MZ deeper in the file can be an embedded program.',
    mistakes: 'Expecting the value 0x4D5A. The bytes are 4D 5A, but the little-endian WORD value is 0x5A4D.',
  },
  e_cblp: {
    size: W,
    meaning: 'Bytes on the last 512-byte page of the old DOS program.',
    loader: 'Ignored by Windows. Only MS-DOS used it.',
    why: 'Normally 0x90. Odd values are only a curiosity, sometimes a sign of a hand-made or edited header.',
    mistakes: 'Thinking it says anything about the Windows part of the file.',
  },
  e_cp: {
    size: W,
    meaning: 'Number of 512-byte pages in the old DOS program.',
    loader: 'Ignored by Windows.',
    why: 'Normally 3. Like the other DOS fields it is filled in by the linker and rarely changes.',
    mistakes: 'Using it to compute the file size. It describes only the DOS stub.',
  },
  e_lfarlc: {
    size: W,
    meaning: 'File offset of the DOS relocation table. Usually 0x40, right after the DOS header.',
    loader: 'Ignored by Windows.',
    why: 'Old tools used e_lfarlc >= 0x40 as a hint that a "new" header (like PE) exists.',
    mistakes: 'Confusing it with PE base relocations (the .reloc section). They are unrelated.',
  },
  e_lfanew: {
    size: D,
    meaning: 'File offset of the "PE\\0\\0" signature. It is the last field of the DOS header, at offset 0x3C.',
    loader: 'Read right after MZ. The loader jumps to this offset to find the NT headers.',
    why: 'The first pointer you follow by hand in a hex editor. Strange values (very large, or pointing inside the DOS header) are an anomaly.',
    mistakes: 'Reading the 4 bytes as big-endian. 80 00 00 00 means 0x80, not 0x80000000.',
  },
};

const NT: Record<string, N> = {
  Signature: {
    size: D,
    meaning: 'The 4 bytes 50 45 00 00 ("PE" and two zero bytes). Marks the start of the NT headers.',
    loader: 'Must match exactly, otherwise the image is rejected.',
    why: 'Confirms a real PE file. "NE" or "LE" here would mean an old 16-bit or driver format.',
    mistakes: 'Looking for it at a fixed offset. It is wherever e_lfanew points.',
  },
};

const COFF: Record<string, N> = {
  Machine: {
    size: W,
    meaning: 'The CPU the code is for: 0x14C is x86 (32-bit), 0x8664 is x64, 0xAA64 is ARM64.',
    loader: 'Windows refuses an image built for another CPU (an x64 image cannot load into a 32-bit process).',
    why: 'Tells you which disassembler mode and which debugger to use (x32dbg for 0x14C, x64dbg for 0x8664).',
    mistakes: 'Trusting the file name ("x86" or "64") instead of this field.',
  },
  NumberOfSections: {
    size: W,
    meaning: 'How many 40-byte section headers follow the optional header.',
    loader: 'The loader reads exactly this many section headers and maps each section.',
    why: 'Very few sections (2 or 3) with odd names can point to a packer. A count that does not match the table is an anomaly.',
    mistakes: 'Counting sections by their names in a tool that hides empty ones.',
  },
  TimeDateStamp: {
    size: D,
    meaning: 'Seconds since 1970-01-01 00:00 UTC, written by the linker when the file was built.',
    loader: 'Not used for loading. Bound imports compare it with the DLL they were bound to.',
    why: 'A rough build date to group samples. It is easy to fake, and reproducible builds store a hash instead of a time.',
    mistakes: 'Treating it as proof of when the program was written, or reading it in local time instead of UTC.',
  },
  PointerToSymbolTable: {
    size: D,
    meaning: 'File offset of a COFF symbol table. 0 in almost all executables.',
    loader: 'Ignored for images.',
    why: 'Non-zero in some MinGW builds with debug symbols: then function names may be available.',
    mistakes: 'Expecting it to point at the PDB. PDB information is in the Debug directory.',
  },
  NumberOfSymbols: {
    size: D,
    meaning: 'Number of entries in the COFF symbol table. 0 when there is no table.',
    loader: 'Ignored for images.',
    why: 'Together with PointerToSymbolTable it shows whether symbols were left in the file.',
    mistakes: 'Using it to compute where the file ends. Symbols, if any, sit near the end but are not mapped.',
  },
  SizeOfOptionalHeader: {
    size: W,
    meaning: 'Size of the optional header in bytes: 0xE0 (224) for PE32 and 0xF0 (240) for PE32+ with 16 data directories.',
    loader: 'The section table starts at: optional header start + SizeOfOptionalHeader.',
    why: 'An unusual value moves the section table. Some tools assume the standard size and then show garbage.',
    mistakes: 'Assuming the section table always starts at a fixed offset after the signature.',
  },
  Characteristics: {
    size: W,
    meaning: 'Flags for the whole file: 0x0002 executable image, 0x2000 DLL, 0x0100 32-bit, 0x0020 large address aware, 0x0001 relocations stripped.',
    loader: 'Without 0x0002 the image is not runnable. 0x2000 makes it a DLL, so DllMain is called instead of a normal entry point.',
    why: 'The fastest EXE or DLL check. A DLL renamed to .exe still has 0x2000 set.',
    mistakes: 'Mixing it up with DllCharacteristics in the optional header. Same idea (flags), different field and meanings.',
  },
};

const OPT: Record<string, N> = {
  Magic: {
    size: W,
    meaning: '0x10B means PE32 (32-bit layout). 0x20B means PE32+ (64-bit layout).',
    loader: 'Decides the layout of every field after it (for example ImageBase is 4 or 8 bytes).',
    why: 'Pick the right tools and read the right offsets. A PE32+ file has no BaseOfData field.',
    mistakes: 'Using the Machine field alone. Magic is what decides the optional header layout.',
  },
  MajorLinkerVersion: {
    size: B,
    meaning: 'Major version of the linker that built the file (for example 14 for recent Visual Studio, 2 for many MinGW builds).',
    loader: 'Ignored.',
    why: 'A hint about the build tool chain, together with the Rich header and section names.',
    mistakes: 'Treating it as reliable. It is a single byte anyone can edit.',
  },
  SizeOfCode: {
    size: D,
    meaning: 'Sum of the raw sizes of the sections marked as code.',
    loader: 'Not needed for loading.',
    why: 'A packed file may show a small or zero value while the real code hides in a data section.',
    mistakes: 'Assuming it equals the size of .text exactly. It is rounded and may cover several sections.',
  },
  SizeOfInitializedData: {
    size: D,
    meaning: 'Sum of the raw sizes of sections with initialised data.',
    loader: 'Not needed for loading.',
    why: 'Only a consistency check. Large differences from the section table hint at a hand-edited file.',
    mistakes: 'Using it to find where data starts. Use the section table instead.',
  },
  SizeOfUninitializedData: {
    size: D,
    meaning: 'Sum of the sizes of uninitialised data (.bss), which takes no space in the file.',
    loader: 'Not needed for loading. The section VirtualSize values decide what is reserved.',
    why: 'A large value in a packed file can mean space reserved for unpacked code.',
    mistakes: 'Looking for these bytes in the file. Uninitialised data exists only in memory.',
  },
  AddressOfEntryPoint: {
    size: D,
    meaning: 'RVA of the first instruction that runs (for an EXE, the C runtime start code, not main).',
    loader: 'After mapping and resolving imports, the loader starts the main thread at ImageBase + this RVA. TLS callbacks run before it.',
    why: 'Where you start reading code and where a debugger first stops. An entry point in the last section or in a writable section often means a packer.',
    mistakes: 'Using it as a file offset. Convert the RVA to an offset with the section table first.',
  },
  BaseOfCode: {
    size: D,
    meaning: 'RVA where the first code section starts.',
    loader: 'Not needed for loading.',
    why: 'Usually 0x1000. A mismatch with the real code section is a small anomaly.',
    mistakes: 'Assuming the entry point equals BaseOfCode.',
  },
  BaseOfData: {
    size: D,
    meaning: 'RVA where the first data section starts. Only in PE32; PE32+ has no such field.',
    loader: 'Not needed for loading.',
    why: 'Little value for analysis. It explains why PE32 and PE32+ field offsets differ after this point.',
    mistakes: 'Looking for it in a 64-bit file.',
  },
  ImageBase: {
    size: '4 bytes in PE32, 8 bytes in PE32+',
    meaning: 'The preferred address where the image is loaded: 0x00400000 for most 32-bit EXEs, 0x10000000 for many 32-bit DLLs, 0x140000000 for x64 EXEs.',
    loader: 'The loader tries this address. With ASLR or a clash, it picks another one and applies base relocations.',
    why: 'VA = ImageBase + RVA. Disassemblers show addresses based on it, a debugger shows the real base after ASLR.',
    mistakes: 'Expecting the debugger to show the same addresses as IDA or Ghidra when ASLR moved the image.',
  },
  SectionAlignment: {
    size: D,
    meaning: 'Alignment of sections in memory, usually 0x1000 (one 4 KB page).',
    loader: 'Each section starts at a multiple of this value in memory.',
    why: 'Explains the gaps between section RVAs. Values below 0x1000 make RVA equal file offset everywhere.',
    mistakes: 'Using it for file offsets. File positions use FileAlignment.',
  },
  FileAlignment: {
    size: D,
    meaning: 'Alignment of section data in the file, usually 0x200 (512 bytes).',
    loader: 'Raw data positions and sizes are multiples of it. The loader rounds PointerToRawData down to 0x200.',
    why: 'Explains the zero padding at the end of each section in a hex editor.',
    mistakes: 'Confusing it with SectionAlignment when converting addresses.',
  },
  MajorOperatingSystemVersion: {
    size: W,
    meaning: 'Minimum Windows version the program says it needs (major part).',
    loader: 'Mostly informational. MajorSubsystemVersion is the one that matters for starting.',
    why: 'A rough hint about the build era and tool chain.',
    mistakes: 'Treating it as the version the program was tested on.',
  },
  MajorSubsystemVersion: {
    size: W,
    meaning: 'Minimum subsystem version, for example 5 (with minor 1) for Windows XP or 6 for Vista and later.',
    loader: 'Windows refuses to start an image that asks for a newer version than the system.',
    why: 'Shows which Windows versions the sample targets.',
    mistakes: 'Mixing it up with the image version, which is the program\'s own version number.',
  },
  Win32VersionValue: {
    size: D,
    meaning: 'Reserved field. Must be 0.',
    loader: 'Normal files leave it at 0.',
    why: 'A non-zero value is unusual and worth a note.',
    mistakes: 'Thinking it holds the program version. That is in the version resource.',
  },
  SizeOfImage: {
    size: D,
    meaning: 'Total size of the image in memory, from ImageBase to the end of the last section, rounded up to SectionAlignment.',
    loader: 'The loader reserves this much virtual memory for the image.',
    why: 'Compare with the file size: a much bigger image than file often means a packer that unpacks into empty space.',
    mistakes: 'Expecting it to equal the file size. Memory layout and file layout differ.',
  },
  SizeOfHeaders: {
    size: D,
    meaning: 'Size of all headers (DOS header, stub, NT headers, section table) rounded up to FileAlignment.',
    loader: 'This many bytes from the start of the file are mapped at ImageBase. In this range RVA equals file offset.',
    why: 'The first section\'s raw data normally starts right here.',
    mistakes: 'Converting header addresses with the section table. Headers are not in any section.',
  },
  CheckSum: {
    size: D,
    meaning: 'A checksum of the whole file. 0 is common for normal programs.',
    loader: 'Checked only for drivers, boot-time DLLs and some system DLLs.',
    why: 'A wrong checksum in a driver is a strong sign of editing. In a normal EXE a 0 means nothing.',
    mistakes: 'Flagging CheckSum 0 as suspicious in a normal user program.',
  },
  Subsystem: {
    size: W,
    meaning: 'Which environment runs the program: 2 is Windows GUI, 3 is console, 1 is native (drivers, boot programs).',
    loader: 'Console programs get a console window. GUI programs do not.',
    why: 'A "GUI" program with no visible window can be a background tool. Native means kernel or early-boot code.',
    mistakes: 'Assuming GUI means the program shows a window. It only means no console is created.',
  },
  DllCharacteristics: {
    size: W,
    meaning: 'Security and loading flags: 0x0040 DYNAMIC_BASE (ASLR), 0x0100 NX_COMPAT (DEP), 0x4000 GUARD_CF (CFG), 0x0020 HIGH_ENTROPY_VA, 0x0400 NO_SEH.',
    loader: 'DYNAMIC_BASE lets the loader move the image. NX_COMPAT turns on DEP for the process. GUARD_CF turns on Control Flow Guard checks.',
    why: 'Missing ASLR or DEP means weaker protection, typical of old or hand-built programs and some packers.',
    mistakes: 'Confusing 0x2000 here (WDM_DRIVER) with 0x2000 in the COFF Characteristics (DLL).',
  },
  SizeOfStackReserve: {
    size: '4 bytes in PE32, 8 bytes in PE32+',
    meaning: 'Virtual memory reserved for the main thread stack, usually 0x100000 (1 MB).',
    loader: 'Reserved when the main thread is created. Pages are committed as the stack grows.',
    why: 'Unusual values hint at deep recursion or hand-tuned builds. Rarely important.',
    mistakes: 'Confusing reserve (address space) with commit (memory actually backed).',
  },
  SizeOfStackCommit: {
    size: '4 bytes in PE32, 8 bytes in PE32+',
    meaning: 'Stack memory committed at the start, usually 0x1000 (one page).',
    loader: 'Committed when the main thread starts. A guard page makes the stack grow on demand.',
    why: 'Rarely interesting on its own.',
    mistakes: 'Thinking the stack can never be bigger than this value.',
  },
  SizeOfHeapReserve: {
    size: '4 bytes in PE32, 8 bytes in PE32+',
    meaning: 'Size reserved for the default process heap, usually 0x100000.',
    loader: 'Used when the default heap is created.',
    why: 'Rarely interesting. Program allocations can still grow past it.',
    mistakes: 'Using it to judge how much memory the program will use.',
  },
  LoaderFlags: {
    size: D,
    meaning: 'Reserved field. Must be 0.',
    loader: 'Not used by current Windows.',
    why: 'A non-zero value is a curiosity worth noting, sometimes left by tools that edit headers.',
    mistakes: 'Thinking it controls how the loader behaves.',
  },
  NumberOfRvaAndSizes: {
    size: D,
    meaning: 'Number of data directory entries that follow, normally 16.',
    loader: 'The loader reads only this many directories. A smaller value hides later ones.',
    why: 'A value other than 16 is rare and can make some tools miss directories such as TLS or CLR.',
    mistakes: 'Assuming 16 directories are always present.',
  },
};

const DD: Record<string, N> = {
  VirtualAddress: {
    size: D,
    meaning: 'Where this directory\'s data starts. An RVA for every directory except Security (index 4), where it is a file offset.',
    loader: 'Used to find imports, relocations, TLS, resources and more after mapping.',
    why: 'Follow it to the data: convert the RVA to a file offset, then read the structure in the hex view.',
    mistakes: 'Treating the Security directory address as an RVA. It is a file offset, and the data is not loaded.',
  },
  Size: {
    size: D,
    meaning: 'Size in bytes of this directory\'s data. 0 with address 0 means "not present".',
    loader: 'Used as the limit when reading the data. Some directories (imports) are read until a zero entry instead.',
    why: 'A present TLS, CLR or Security directory immediately tells you something about the file.',
    mistakes: 'Assuming the size covers everything the directory points to (import names live elsewhere).',
  },
};

const SEC: Record<string, N> = {
  Name: {
    size: '8 bytes',
    meaning: 'Section name, padded with zero bytes. Names longer than 8 characters are cut in images.',
    loader: 'Ignored. The loader uses only the addresses, sizes and flags.',
    why: 'Names hint at the tool chain (.text, .rdata) or a packer (UPX0, .aspack). They are free text and can lie.',
    mistakes: 'Trusting the name. A section called .text can hold data, and code can live in .data.',
  },
  VirtualSize: {
    size: D,
    meaning: 'Size of the section in memory, before rounding to SectionAlignment.',
    loader: 'If larger than SizeOfRawData, the extra part is filled with zeros.',
    why: 'Much larger than the raw size means space prepared for data written at run time, typical of packers.',
    mistakes: 'Expecting VirtualSize to equal SizeOfRawData. Raw size is rounded to FileAlignment.',
  },
  VirtualAddress: {
    size: D,
    meaning: 'RVA where the section starts in memory. A multiple of SectionAlignment.',
    loader: 'The section is mapped at ImageBase + VirtualAddress.',
    why: 'The key number in RVA to offset conversion: offset = RVA - VirtualAddress + PointerToRawData.',
    mistakes: 'Using it as a file position. That is PointerToRawData.',
  },
  SizeOfRawData: {
    size: D,
    meaning: 'Size of the section data in the file, a multiple of FileAlignment.',
    loader: 'This many bytes are copied from the file into memory.',
    why: '0 for an executable section means its code must be written at run time (unpacking).',
    mistakes: 'Using it as the size in memory. Use VirtualSize for that.',
  },
  PointerToRawData: {
    size: D,
    meaning: 'File offset where the section data starts. A multiple of FileAlignment.',
    loader: 'The loader reads the section bytes from here (it rounds the value down to 0x200).',
    why: 'Where you jump in a hex editor to see a section\'s bytes.',
    mistakes: 'Adding it to an RVA directly. First subtract the section VirtualAddress.',
  },
  PointerToRelocations: {
    size: D,
    meaning: 'File offset of COFF relocations. Used only in object files; 0 in executables.',
    loader: 'Ignored for images. Image relocations are in the base relocation directory (.reloc).',
    why: 'Non-zero in an EXE or DLL is unusual.',
    mistakes: 'Confusing it with the .reloc section.',
  },
  PointerToLinenumbers: {
    size: D,
    meaning: 'File offset of old COFF line numbers. Normally 0.',
    loader: 'Ignored.',
    why: 'Almost always 0. Non-zero only in very old builds.',
    mistakes: 'Expecting source line information here. Modern builds use a PDB.',
  },
  NumberOfRelocations: {
    size: W,
    meaning: 'Number of COFF relocations for this section. 0 in executables.',
    loader: 'Ignored for images.',
    why: 'Non-zero values in an image are an anomaly.',
    mistakes: 'Thinking it counts the base relocations used by ASLR.',
  },
  Characteristics: {
    size: D,
    meaning: 'Section flags: 0x20 code, 0x40 initialised data, 0x80 uninitialised data, 0x20000000 execute, 0x40000000 read, 0x80000000 write, 0x02000000 discardable.',
    loader: 'Sets the memory protection of the section pages (for example read + execute for .text).',
    why: 'Writable and executable together (RWX) is typical of packers and self-modifying code.',
    mistakes: 'Reading the flags as decimal, or forgetting that 0x60000020 is code + execute + read.',
  },
};

function build(group: string, rec: Record<string, N>): [string, FieldNote][] {
  return Object.entries(rec).map(([name, n]) => [`${group}.${name}`, { name, ...n }]);
}

export const PE_FIELD_NOTES: Record<string, FieldNote> = Object.fromEntries([
  ...build('DOS', DOS),
  ...build('NT', NT),
  ...build('COFF', COFF),
  ...build('OPT', OPT),
  ...build('DD', DD),
  ...build('SEC', SEC),
]);

/** Note for a field, or null when there is none. */
export function fieldNote(group: string, name: string): FieldNote | null {
  return PE_FIELD_NOTES[`${group}.${name}`] ?? null;
}
