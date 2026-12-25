/**
 * Capability hints from imported Windows API names.
 *
 * API names follow Microsoft Learn (Win32 API reference). Descriptions are
 * MIHx01's own plain-English summaries. MITRE ATT&CK ids are given only where
 * the mapping is standard; `confidence` says how strong the link is.
 *
 * Imports show what the program CAN call, not what it DOES. Confirm with
 * cross-references in a disassembler and with dynamic analysis.
 */

import type { PEFile } from './types';

export type CapabilityCategory =
  | 'file' | 'registry' | 'process' | 'injection' | 'network' | 'download' | 'persistence' | 'service' | 'crypto'
  | 'input-capture' | 'screen-capture' | 'anti-debug' | 'anti-vm' | 'dynamic-loading' | 'privilege' | 'discovery'
  | 'execution' | 'memory' | 'sync' | 'clipboard' | 'gui';

export const CATEGORY_LABELS: Record<CapabilityCategory, string> = {
  file: 'File system',
  registry: 'Registry',
  process: 'Processes and threads',
  injection: 'Code injection',
  network: 'Network',
  download: 'Download',
  persistence: 'Persistence',
  service: 'Services',
  crypto: 'Cryptography',
  'input-capture': 'Keylogging / input capture',
  'screen-capture': 'Screen capture',
  'anti-debug': 'Anti-debugging',
  'anti-vm': 'Anti-VM / sandbox evasion',
  'dynamic-loading': 'Dynamic API loading',
  privilege: 'Privileges and tokens',
  discovery: 'System discovery',
  execution: 'Program execution',
  memory: 'Memory management',
  sync: 'Synchronisation / mutex',
  clipboard: 'Clipboard',
  gui: 'User interface',
};

export interface AttackRef {
  id: string;
  name: string;
  /** standard: a common, accepted mapping. possible: one of several uses. needs-context: only with specific arguments. */
  confidence: 'standard' | 'possible' | 'needs-context';
  note?: string;
}

export interface ApiInfo {
  /** Base name without the A/W suffix (e.g. "CreateFile" covers CreateFileA and CreateFileW). */
  name: string;
  dll: string;
  categories: CapabilityCategory[];
  description: string;
  whyCare: string;
  attack?: AttackRef[];
  /** How interesting this import is on its own. */
  interest: 'low' | 'medium' | 'high';
}

const T = (id: string, name: string, confidence: AttackRef['confidence'] = 'standard', note?: string): AttackRef =>
  note ? { id, name, confidence, note } : { id, name, confidence };

type Row = [name: string, dll: string, cats: CapabilityCategory[], interest: ApiInfo['interest'], description: string, whyCare: string, attack?: AttackRef[]];

const ROWS: Row[] = [
  // ---------------- file
  ['CreateFile', 'kernel32.dll', ['file'], 'low', 'Opens or creates a file, device, pipe or similar object and returns a handle.', 'Look at the file name argument: it tells you which file the program reads or drops.'],
  ['ReadFile', 'kernel32.dll', ['file'], 'low', 'Reads bytes from a file or device handle.', 'Combined with CreateFile, shows what data the program loads (config, payload).'],
  ['WriteFile', 'kernel32.dll', ['file'], 'low', 'Writes bytes to a file or device handle.', 'Dropping a file to disk starts with CreateFile + WriteFile; check the buffer that is written.'],
  ['CloseHandle', 'kernel32.dll', ['file'], 'low', 'Closes an open handle (file, process, thread, mutex...).', 'Almost every program imports it; useful only to see where a handle stops being used.'],
  ['DeleteFile', 'kernel32.dll', ['file'], 'medium', 'Deletes a file by name.', 'Programs that delete their own file or logs may be cleaning up traces.', [T('T1070.004', 'Indicator Removal: File Deletion', 'possible')]],
  ['CopyFile', 'kernel32.dll', ['file'], 'medium', 'Copies a file to a new name or folder.', 'Copying itself into a system or startup folder is a common install step.'],
  ['MoveFile', 'kernel32.dll', ['file'], 'medium', 'Moves or renames a file.', 'MoveFileEx can also schedule a replace or delete at the next reboot.'],
  ['MoveFileEx', 'kernel32.dll', ['file'], 'medium', 'Moves, renames or (with a flag) schedules a file operation for the next reboot.', 'MOVEFILE_DELAY_UNTIL_REBOOT is used to replace locked files or delete evidence after restart.'],
  ['FindFirstFile', 'kernel32.dll', ['file', 'discovery'], 'medium', 'Starts listing files that match a pattern in a folder.', 'Together with FindNextFile it walks folders: ransomware and stealers enumerate files this way.', [T('T1083', 'File and Directory Discovery', 'possible')]],
  ['FindNextFile', 'kernel32.dll', ['file', 'discovery'], 'medium', 'Continues a listing started with FindFirstFile.', 'A loop over FindNextFile means the program walks a directory tree.', [T('T1083', 'File and Directory Discovery', 'possible')]],
  ['GetTempPath', 'kernel32.dll', ['file'], 'medium', 'Returns the path of the user\'s temporary folder.', 'Droppers often write their next stage into %TEMP%.'],
  ['GetTempFileName', 'kernel32.dll', ['file'], 'low', 'Builds a unique temporary file name.', 'A sign that the program creates temporary files; check what goes in them.'],
  ['SetFileAttributes', 'kernel32.dll', ['file'], 'medium', 'Changes attributes such as hidden, system or read-only.', 'Setting hidden + system on a dropped file hides it from a normal folder view.', [T('T1564.001', 'Hide Artifacts: Hidden Files and Directories', 'needs-context', 'only when FILE_ATTRIBUTE_HIDDEN is set')]],
  ['GetFileAttributes', 'kernel32.dll', ['file'], 'low', 'Reads the attributes of a file or folder (or tells if it exists).', 'Often used to check whether a marker file or tool exists.'],
  ['SetFileTime', 'kernel32.dll', ['file'], 'medium', 'Sets the creation, access or write time of a file.', 'Copying timestamps from a system file onto a dropped file hides when it arrived.', [T('T1070.006', 'Indicator Removal: Timestomp', 'possible')]],
  ['GetFileSize', 'kernel32.dll', ['file'], 'low', 'Returns the size of an open file.', 'Usually paired with ReadFile to load a whole file into memory.'],
  ['SetFilePointer', 'kernel32.dll', ['file'], 'low', 'Moves the read/write position inside an open file.', 'Reading its own file at a fixed position can mean the program loads an overlay payload.'],
  ['CreateDirectory', 'kernel32.dll', ['file'], 'low', 'Creates a folder.', 'Check the path: a new folder under AppData or ProgramData is a common install location.'],
  ['RemoveDirectory', 'kernel32.dll', ['file'], 'low', 'Deletes an empty folder.', 'Can be part of cleanup after an install or an uninstall.'],
  ['GetModuleFileName', 'kernel32.dll', ['file', 'discovery'], 'low', 'Returns the full path of a loaded module (with NULL: the program\'s own path).', 'Programs that copy or delete themselves first ask for their own path.'],
  ['GetWindowsDirectory', 'kernel32.dll', ['discovery', 'file'], 'low', 'Returns the Windows folder path (for example C:\\Windows).', 'Used to build paths to system folders where files may be dropped.'],
  ['GetSystemDirectory', 'kernel32.dll', ['discovery', 'file'], 'low', 'Returns the system folder path (for example C:\\Windows\\System32).', 'Used to build paths to system binaries or to drop files beside them.'],
  ['SHGetFolderPath', 'shell32.dll', ['discovery', 'file'], 'medium', 'Returns a special folder path from a CSIDL id (AppData, Startup, Desktop...).', 'The CSIDL argument matters: CSIDL_STARTUP points to a persistence location.'],
  ['SHGetSpecialFolderPath', 'shell32.dll', ['discovery', 'file'], 'medium', 'Older way to get a special folder path from a CSIDL id.', 'Same as SHGetFolderPath: check which folder is requested.'],
  ['SHFileOperation', 'shell32.dll', ['file'], 'medium', 'Copies, moves, renames or deletes files with one shell call.', 'Can delete whole folders silently with the right flags.'],
  // ---------------- registry
  ['RegOpenKeyEx', 'advapi32.dll', ['registry'], 'low', 'Opens an existing registry key and returns a handle.', 'The key path tells you which settings the program reads or changes.'],
  ['RegOpenKey', 'advapi32.dll', ['registry'], 'low', 'Older function that opens a registry key.', 'Same as RegOpenKeyEx: look at the key path.'],
  ['RegCreateKeyEx', 'advapi32.dll', ['registry'], 'medium', 'Creates a registry key, or opens it if it exists.', 'Creating keys under Software\\Classes or services can change how Windows starts things.'],
  ['RegCreateKey', 'advapi32.dll', ['registry'], 'medium', 'Older function that creates or opens a registry key.', 'Same as RegCreateKeyEx.'],
  ['RegSetValueEx', 'advapi32.dll', ['registry', 'persistence'], 'medium', 'Writes a value (name + data) under an open registry key.', 'Writing to a Run or RunOnce key makes a program start at every log-on. You need the key path to know.', [T('T1547.001', 'Boot or Logon Autostart Execution: Registry Run Keys / Startup Folder', 'needs-context', 'only when the key is ...\\CurrentVersion\\Run or RunOnce; check the RegOpenKeyEx/RegCreateKeyEx path')]],
  ['RegSetValue', 'advapi32.dll', ['registry', 'persistence'], 'medium', 'Older function that sets the default value of a key.', 'Same idea as RegSetValueEx: the key path decides if it is persistence.', [T('T1547.001', 'Boot or Logon Autostart Execution: Registry Run Keys / Startup Folder', 'needs-context', 'only with a Run/RunOnce key')]],
  ['RegSetKeyValue', 'advapi32.dll', ['registry', 'persistence'], 'medium', 'Sets a value in a key or subkey in one call.', 'Check the subkey path for Run, RunOnce, Winlogon or services.', [T('T1547.001', 'Boot or Logon Autostart Execution: Registry Run Keys / Startup Folder', 'needs-context', 'only with a Run/RunOnce key')]],
  ['RegQueryValueEx', 'advapi32.dll', ['registry', 'discovery'], 'low', 'Reads the type and data of a registry value.', 'Programs read settings, installed software and machine ids this way.', [T('T1012', 'Query Registry', 'possible')]],
  ['RegGetValue', 'advapi32.dll', ['registry', 'discovery'], 'low', 'Reads a registry value, optionally from a subkey, in one call.', 'Same as RegQueryValueEx.', [T('T1012', 'Query Registry', 'possible')]],
  ['RegEnumKeyEx', 'advapi32.dll', ['registry', 'discovery'], 'low', 'Lists the subkeys of a registry key one by one.', 'Enumerating Uninstall or services keys reveals installed software.', [T('T1012', 'Query Registry', 'possible')]],
  ['RegEnumValue', 'advapi32.dll', ['registry', 'discovery'], 'low', 'Lists the values of a registry key one by one.', 'Can be used to read every autostart entry or saved setting.', [T('T1012', 'Query Registry', 'possible')]],
  ['RegDeleteKey', 'advapi32.dll', ['registry'], 'medium', 'Deletes a registry key.', 'Deleting keys can remove traces or break security tools\' settings.'],
  ['RegDeleteValue', 'advapi32.dll', ['registry'], 'medium', 'Deletes a value from a registry key.', 'Can remove an autostart entry or a policy value.'],
  ['RegCloseKey', 'advapi32.dll', ['registry'], 'low', 'Closes a registry key handle.', 'Only shows that registry code exists.'],
  // ---------------- process / thread
  ['CreateProcess', 'kernel32.dll', ['execution', 'process'], 'medium', 'Starts a new program (and its first thread).', 'Shows the program launches something; the command line argument tells you what. CREATE_SUSPENDED is a hollowing warning sign.'],
  ['CreateProcessAsUser', 'advapi32.dll', ['execution', 'privilege'], 'medium', 'Starts a program with another user\'s token.', 'Used by services and by code that runs things as a different user.'],
  ['CreateProcessWithToken', 'advapi32.dll', ['execution', 'privilege'], 'high', 'Starts a program using a duplicated access token.', 'A classic step after stealing a token from another process.', [T('T1134.002', 'Access Token Manipulation: Create Process with Token')]],
  ['CreateProcessWithLogon', 'advapi32.dll', ['execution', 'privilege'], 'medium', 'Starts a program after logging on with a user name and password.', 'Look for embedded credentials near the call.'],
  ['OpenProcess', 'kernel32.dll', ['process'], 'medium', 'Opens a handle to another running process by its id.', 'The first step before reading, writing or injecting into another process.'],
  ['TerminateProcess', 'kernel32.dll', ['process'], 'medium', 'Stops a process immediately.', 'Killing security or analysis tools by name is a common evasion trick.'],
  ['ExitProcess', 'kernel32.dll', ['process'], 'low', 'Ends the calling process.', 'Normal; but an early exit after a check can mean the program noticed the analysis environment.'],
  ['CreateThread', 'kernel32.dll', ['process'], 'low', 'Starts a new thread in the current process.', 'The start address argument is worth following in the disassembler.'],
  ['ResumeThread', 'kernel32.dll', ['process', 'injection'], 'medium', 'Lets a suspended thread run again.', 'After CreateProcess(CREATE_SUSPENDED) + memory writes, this starts the injected code.', [T('T1055', 'Process Injection', 'possible')]],
  ['SuspendThread', 'kernel32.dll', ['process', 'injection'], 'medium', 'Pauses a thread.', 'Pausing a thread in another process is a step in thread hijacking.', [T('T1055.003', 'Process Injection: Thread Execution Hijacking', 'possible')]],
  ['OpenThread', 'kernel32.dll', ['process'], 'medium', 'Opens a handle to an existing thread by id.', 'Needed before changing another process\'s thread context.'],
  ['CreateToolhelp32Snapshot', 'kernel32.dll', ['discovery', 'process'], 'medium', 'Takes a snapshot of running processes, threads or modules.', 'Used to find a target process for injection or to look for analysis tools.', [T('T1057', 'Process Discovery')]],
  ['Process32First', 'kernel32.dll', ['discovery', 'process'], 'medium', 'Reads the first process entry from a toolhelp snapshot.', 'A loop with Process32Next compares process names: target or blacklist.', [T('T1057', 'Process Discovery')]],
  ['Process32Next', 'kernel32.dll', ['discovery', 'process'], 'medium', 'Reads the next process entry from a toolhelp snapshot.', 'See Process32First.', [T('T1057', 'Process Discovery')]],
  ['Module32First', 'kernel32.dll', ['discovery', 'process'], 'low', 'Reads the first module (DLL) entry of a process snapshot.', 'Finds which DLLs are loaded, for example to locate a base address.'],
  ['Thread32First', 'kernel32.dll', ['discovery', 'process'], 'medium', 'Reads the first thread entry of a toolhelp snapshot.', 'Finding threads of another process is a step before APC injection or hijacking.'],
  ['EnumProcesses', 'psapi.dll', ['discovery', 'process'], 'medium', 'Returns the ids of all running processes.', 'Same purpose as the toolhelp functions: find processes by name.', [T('T1057', 'Process Discovery')]],
  ['EnumProcessModules', 'psapi.dll', ['discovery', 'process'], 'low', 'Lists the modules loaded in a process.', 'Often used to get a process name or a module base.'],
  ['GetCurrentProcess', 'kernel32.dll', ['process'], 'low', 'Returns a pseudo-handle to the current process.', 'Very common; matters only as an argument to other calls.'],
  ['GetCurrentProcessId', 'kernel32.dll', ['process'], 'low', 'Returns the id of the current process.', 'Common; sometimes used to build unique names.'],
  // ---------------- injection
  ['VirtualAllocEx', 'kernel32.dll', ['injection', 'memory'], 'high', 'Reserves or commits memory inside ANOTHER process.', 'Step 1 of classic injection: make room in the target for code or a DLL path.', [T('T1055', 'Process Injection')]],
  ['WriteProcessMemory', 'kernel32.dll', ['injection'], 'high', 'Writes bytes into another process\'s memory.', 'Step 2 of classic injection: copy the code or DLL path into the target.', [T('T1055', 'Process Injection')]],
  ['ReadProcessMemory', 'kernel32.dll', ['injection', 'process'], 'medium', 'Reads bytes from another process\'s memory.', 'Used by debuggers and by credential stealers that read another process.'],
  ['CreateRemoteThread', 'kernel32.dll', ['injection'], 'high', 'Starts a thread inside ANOTHER process at a chosen address.', 'Step 3 of classic injection: run the copied code (often LoadLibrary with a DLL path).', [T('T1055', 'Process Injection'), T('T1055.001', 'Process Injection: DLL Injection', 'possible')]],
  ['CreateRemoteThreadEx', 'kernel32.dll', ['injection'], 'high', 'Like CreateRemoteThread, with extra thread attributes.', 'Same meaning as CreateRemoteThread.', [T('T1055', 'Process Injection')]],
  ['NtCreateThreadEx', 'ntdll.dll', ['injection'], 'high', 'Undocumented native call that creates a thread, also in another process.', 'Used to avoid the more watched CreateRemoteThread.', [T('T1055', 'Process Injection')]],
  ['RtlCreateUserThread', 'ntdll.dll', ['injection'], 'high', 'Native function that creates a thread in a process.', 'Another way to start code in a remote process.', [T('T1055', 'Process Injection')]],
  ['QueueUserAPC', 'kernel32.dll', ['injection'], 'high', 'Queues a function call (APC) to run in a thread the next time it waits alertably.', 'APC injection queues the injected code to a thread of the target process.', [T('T1055.004', 'Process Injection: Asynchronous Procedure Call')]],
  ['NtQueueApcThread', 'ntdll.dll', ['injection'], 'high', 'Native call that queues an APC to a thread.', 'Lower-level form of QueueUserAPC.', [T('T1055.004', 'Process Injection: Asynchronous Procedure Call')]],
  ['GetThreadContext', 'kernel32.dll', ['injection', 'anti-debug'], 'medium', 'Reads a thread\'s registers.', 'Hollowing reads the context to find the entry point register; anti-debug code reads debug registers DR0-DR3.', [T('T1055.012', 'Process Injection: Process Hollowing', 'possible')]],
  ['SetThreadContext', 'kernel32.dll', ['injection'], 'high', 'Writes a thread\'s registers, including the instruction pointer.', 'Changing EIP/RIP of a suspended thread redirects it to injected code.', [T('T1055.003', 'Process Injection: Thread Execution Hijacking'), T('T1055.012', 'Process Injection: Process Hollowing', 'possible')]],
  ['Wow64SetThreadContext', 'kernel32.dll', ['injection'], 'high', 'Sets the registers of a 32-bit thread from a 64-bit process.', 'Same as SetThreadContext for WOW64 targets.', [T('T1055.003', 'Process Injection: Thread Execution Hijacking')]],
  ['NtUnmapViewOfSection', 'ntdll.dll', ['injection'], 'high', 'Unmaps a mapped section (for example the original image) from a process.', 'The signature step of process hollowing: remove the real program, put another in its place.', [T('T1055.012', 'Process Injection: Process Hollowing')]],
  ['ZwUnmapViewOfSection', 'ntdll.dll', ['injection'], 'high', 'Same as NtUnmapViewOfSection (Zw alias).', 'See NtUnmapViewOfSection.', [T('T1055.012', 'Process Injection: Process Hollowing')]],
  ['NtWriteVirtualMemory', 'ntdll.dll', ['injection'], 'high', 'Native call that writes into another process\'s memory.', 'Lower-level WriteProcessMemory, used to bypass hooks.', [T('T1055', 'Process Injection')]],
  ['NtMapViewOfSection', 'ntdll.dll', ['injection', 'memory'], 'high', 'Maps a section object into a process (possibly another one).', 'Mapping a shared section into a target is an injection method without WriteProcessMemory.', [T('T1055', 'Process Injection', 'possible')]],
  ['VirtualProtectEx', 'kernel32.dll', ['injection', 'memory'], 'high', 'Changes memory protection in another process.', 'Making remote memory executable after writing code to it.', [T('T1055', 'Process Injection', 'possible')]],
  ['SetWindowsHookEx', 'user32.dll', ['input-capture', 'injection'], 'high', 'Installs a hook procedure for keyboard, mouse or window messages; global hooks load a DLL into other processes.', 'WH_KEYBOARD_LL / WH_KEYBOARD hooks are the classic keylogger; global hooks also inject a DLL.', [T('T1056.001', 'Input Capture: Keylogging'), T('T1055', 'Process Injection', 'possible', 'global hooks with a DLL')]],
  // ---------------- memory
  ['VirtualAlloc', 'kernel32.dll', ['memory'], 'medium', 'Reserves or commits memory pages in the current process.', 'With PAGE_EXECUTE_READWRITE it often holds unpacked code: set a breakpoint and watch the buffer.'],
  ['VirtualProtect', 'kernel32.dll', ['memory'], 'medium', 'Changes the protection (read/write/execute) of memory pages.', 'Unpackers make a buffer executable before jumping to it.'],
  ['VirtualFree', 'kernel32.dll', ['memory'], 'low', 'Releases memory pages.', 'Can mark the end of an unpacking stage.'],
  ['VirtualQuery', 'kernel32.dll', ['memory', 'anti-debug'], 'low', 'Describes a range of memory pages.', 'Sometimes used to check for breakpoints or hooks in its own code.'],
  ['HeapAlloc', 'kernel32.dll', ['memory'], 'low', 'Allocates memory from a heap.', 'Normal; very common in any C/C++ program.'],
  ['HeapCreate', 'kernel32.dll', ['memory'], 'low', 'Creates a private heap.', 'An executable heap (HEAP_CREATE_ENABLE_EXECUTE) is a warning sign.'],
  ['CreateFileMapping', 'kernel32.dll', ['memory', 'file'], 'medium', 'Creates a file mapping (section) object, backed by a file or the page file.', 'Used to share memory between processes or to map a file image.'],
  ['MapViewOfFile', 'kernel32.dll', ['memory', 'file'], 'medium', 'Maps a view of a file mapping into memory.', 'Lets code read a file as memory; also part of some injection methods.'],
  ['UnmapViewOfFile', 'kernel32.dll', ['memory'], 'low', 'Unmaps a mapped view.', 'Cleanup after MapViewOfFile.'],
  ['RtlMoveMemory', 'kernel32.dll', ['memory'], 'low', 'Copies a block of memory (like memmove).', 'Watching the destination can reveal decoded data.'],
  ['RtlDecompressBuffer', 'ntdll.dll', ['memory', 'crypto'], 'medium', 'Decompresses a buffer (LZNT1 and similar formats).', 'Packers decompress the real program with it.', [T('T1140', 'Deobfuscate/Decode Files or Information', 'possible')]],
  // ---------------- dynamic loading
  ['LoadLibrary', 'kernel32.dll', ['dynamic-loading'], 'medium', 'Loads a DLL by name and returns its base address.', 'With GetProcAddress it lets a program call APIs that are not in its import table.', [T('T1129', 'Shared Modules', 'possible')]],
  ['LoadLibraryEx', 'kernel32.dll', ['dynamic-loading'], 'medium', 'Loads a DLL with options (for example as data only).', 'Same as LoadLibrary; check the flags and the name.', [T('T1129', 'Shared Modules', 'possible')]],
  ['GetProcAddress', 'kernel32.dll', ['dynamic-loading'], 'medium', 'Returns the address of an exported function by name or ordinal.', 'Strings passed to it are hidden imports: list them. Few imports + GetProcAddress suggests packing.'],
  ['GetModuleHandle', 'kernel32.dll', ['dynamic-loading'], 'low', 'Returns the base address of an already loaded module.', 'Often paired with GetProcAddress to find functions in kernel32 or ntdll.'],
  ['FreeLibrary', 'kernel32.dll', ['dynamic-loading'], 'low', 'Unloads a DLL loaded with LoadLibrary.', 'Shows the program loads DLLs at run time.'],
  ['LdrLoadDll', 'ntdll.dll', ['dynamic-loading'], 'high', 'Native, undocumented DLL loader function.', 'Calling the native loader directly avoids hooks on LoadLibrary.', [T('T1129', 'Shared Modules', 'possible')]],
  ['LdrGetProcedureAddress', 'ntdll.dll', ['dynamic-loading'], 'high', 'Native, undocumented version of GetProcAddress.', 'Same reason: avoids hooks and hides intent.'],
  // ---------------- execution
  ['ShellExecute', 'shell32.dll', ['execution'], 'medium', 'Opens a file, URL or program with the action the shell associates with it.', 'Can run a dropped file or open a URL; check the file and the verb ("open", "runas").'],
  ['ShellExecuteEx', 'shell32.dll', ['execution'], 'medium', 'Extended ShellExecute with more options (for example "runas" to ask for admin).', 'The "runas" verb triggers a UAC prompt to gain admin rights.'],
  ['WinExec', 'kernel32.dll', ['execution'], 'medium', 'Old function that runs a command line.', 'Rare in modern code; often used by simple droppers to start a payload.'],
  ['system', 'msvcrt.dll', ['execution'], 'medium', 'C runtime call that runs a command through the command interpreter (cmd.exe).', 'Look at the command string: it is a shell command line.', [T('T1059.003', 'Command and Scripting Interpreter: Windows Command Shell', 'possible')]],
  ['_wsystem', 'msvcrt.dll', ['execution'], 'medium', 'Wide-character version of system().', 'Same as system().', [T('T1059.003', 'Command and Scripting Interpreter: Windows Command Shell', 'possible')]],
  ['CoCreateInstance', 'ole32.dll', ['execution'], 'low', 'Creates a COM object from a class id.', 'The CLSID decides what happens (WMI, task scheduler, shell...). Look it up.'],
  // ---------------- network
  ['WSAStartup', 'ws2_32.dll', ['network'], 'medium', 'Initialises Winsock, the Windows sockets library.', 'Required before any raw socket use: the program has socket networking code.'],
  ['WSASocket', 'ws2_32.dll', ['network'], 'medium', 'Creates a socket with extended options.', 'Look for the connect or bind that follows.'],
  ['socket', 'ws2_32.dll', ['network'], 'medium', 'Creates a socket.', 'Raw socket code: the protocol and address come next.'],
  ['connect', 'ws2_32.dll', ['network'], 'high', 'Connects a socket to a remote address and port.', 'The sockaddr argument holds the IP and port: a likely command-and-control address.'],
  ['send', 'ws2_32.dll', ['network'], 'medium', 'Sends data on a connected socket.', 'Watch the buffer to see what is sent out.'],
  ['recv', 'ws2_32.dll', ['network'], 'medium', 'Receives data from a connected socket.', 'Data from recv may be commands; follow how it is parsed.'],
  ['bind', 'ws2_32.dll', ['network'], 'high', 'Gives a socket a local address and port.', 'bind + listen + accept means the program opens a port and waits: a backdoor pattern.'],
  ['listen', 'ws2_32.dll', ['network'], 'high', 'Puts a bound socket into listening mode.', 'The program acts as a server on this machine.'],
  ['accept', 'ws2_32.dll', ['network'], 'high', 'Accepts an incoming connection on a listening socket.', 'Someone can connect to this program.'],
  ['gethostbyname', 'ws2_32.dll', ['network'], 'medium', 'Resolves a host name to an IP address (old API).', 'The name argument is a network indicator.'],
  ['getaddrinfo', 'ws2_32.dll', ['network'], 'medium', 'Resolves a host name and service to addresses.', 'The host name argument is a network indicator.'],
  ['inet_addr', 'ws2_32.dll', ['network'], 'medium', 'Converts a dotted IPv4 string like "192.0.2.1" to a number.', 'A hard-coded IP address string is probably nearby.'],
  ['InternetOpen', 'wininet.dll', ['network'], 'medium', 'Initialises WinINet for HTTP/FTP and sets the User-Agent string.', 'The User-Agent argument is a good network signature.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['InternetOpenUrl', 'wininet.dll', ['network', 'download'], 'high', 'Opens an HTTP, HTTPS or FTP URL in one call.', 'The URL argument is a network indicator; followed by InternetReadFile it downloads data.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['InternetConnect', 'wininet.dll', ['network'], 'medium', 'Opens an HTTP or FTP session to a server.', 'Server name and port are arguments.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['HttpOpenRequest', 'wininet.dll', ['network'], 'medium', 'Creates an HTTP request (verb + path).', 'The path and verb are network signatures.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['HttpSendRequest', 'wininet.dll', ['network'], 'medium', 'Sends an HTTP request, optionally with a body.', 'Data sent in the body may be stolen information.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['InternetReadFile', 'wininet.dll', ['network', 'download'], 'high', 'Reads data from an open WinINet handle.', 'Reading a response and writing it to disk is a download.', [T('T1105', 'Ingress Tool Transfer', 'possible')]],
  ['WinHttpOpen', 'winhttp.dll', ['network'], 'medium', 'Initialises WinHTTP and sets the User-Agent.', 'Same as InternetOpen for the WinHTTP library.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['WinHttpConnect', 'winhttp.dll', ['network'], 'medium', 'Sets the target server for WinHTTP requests.', 'Server name argument is an indicator.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['WinHttpSendRequest', 'winhttp.dll', ['network'], 'medium', 'Sends a WinHTTP request.', 'Same as HttpSendRequest.', [T('T1071.001', 'Application Layer Protocol: Web Protocols', 'possible')]],
  ['WinHttpReadData', 'winhttp.dll', ['network', 'download'], 'high', 'Reads response data from a WinHTTP request.', 'Reading a response into a file is a download.', [T('T1105', 'Ingress Tool Transfer', 'possible')]],
  ['URLDownloadToFile', 'urlmon.dll', ['download', 'network'], 'high', 'Downloads a URL straight to a file on disk in one call.', 'A one-line downloader: the URL and file path arguments are key indicators.', [T('T1105', 'Ingress Tool Transfer')]],
  ['URLDownloadToCacheFile', 'urlmon.dll', ['download', 'network'], 'high', 'Downloads a URL into the browser cache and returns the file path.', 'Same as URLDownloadToFile.', [T('T1105', 'Ingress Tool Transfer')]],
  ['DnsQuery_', 'dnsapi.dll', ['network'], 'medium', 'Sends a DNS query for a name and record type.', 'TXT record queries can carry commands (DNS tunnelling).', [T('T1071.004', 'Application Layer Protocol: DNS', 'possible')]],
  ['GetAdaptersInfo', 'iphlpapi.dll', ['discovery', 'anti-vm'], 'medium', 'Lists network adapters with their MAC and IP addresses.', 'MAC prefixes reveal virtual machines; also used to fingerprint the victim.', [T('T1016', 'System Network Configuration Discovery')]],
  ['NetShareEnum', 'netapi32.dll', ['discovery', 'network'], 'medium', 'Lists shared folders on a computer.', 'Worms and ransomware look for network shares to spread or encrypt.', [T('T1135', 'Network Share Discovery')]],
  ['NetUserAdd', 'netapi32.dll', ['privilege', 'persistence'], 'high', 'Creates a user account.', 'A new local account gives an attacker a way back in.', [T('T1136.001', 'Create Account: Local Account')]],
  // ---------------- services
  ['OpenSCManager', 'advapi32.dll', ['service'], 'medium', 'Opens the service control manager.', 'Needed before creating, starting or stopping services.'],
  ['CreateService', 'advapi32.dll', ['service', 'persistence'], 'high', 'Registers a new Windows service (program + start type).', 'An auto-start service runs at every boot, often as SYSTEM.', [T('T1543.003', 'Create or Modify System Process: Windows Service')]],
  ['OpenService', 'advapi32.dll', ['service'], 'medium', 'Opens an existing service by name.', 'The service name tells you which service is touched.'],
  ['StartService', 'advapi32.dll', ['service', 'execution'], 'medium', 'Starts a service.', 'Starting a just-created service runs the dropped program.', [T('T1569.002', 'System Services: Service Execution', 'possible')]],
  ['ControlService', 'advapi32.dll', ['service'], 'medium', 'Sends a control code (stop, pause...) to a service.', 'Stopping backup or security services is common before ransomware encryption.', [T('T1489', 'Service Stop', 'needs-context', 'when it sends SERVICE_CONTROL_STOP')]],
  ['DeleteService', 'advapi32.dll', ['service'], 'medium', 'Marks a service for deletion.', 'Cleanup after a temporary service, or removing a security service.'],
  ['ChangeServiceConfig', 'advapi32.dll', ['service', 'persistence'], 'high', 'Changes a service\'s settings (binary path, start type...).', 'Pointing an existing service to another program is a stealthy persistence method.', [T('T1543.003', 'Create or Modify System Process: Windows Service')]],
  ['StartServiceCtrlDispatcher', 'advapi32.dll', ['service'], 'medium', 'Connects a service program\'s main thread to the service manager.', 'Tells you this file is meant to run as a service.'],
  ['RegisterServiceCtrlHandler', 'advapi32.dll', ['service'], 'medium', 'Registers the function that handles service control requests.', 'Another sign the file is a service program.'],
  ['RegisterServiceCtrlHandlerEx', 'advapi32.dll', ['service'], 'medium', 'Extended version of RegisterServiceCtrlHandler.', 'Another sign the file is a service program.'],
  // ---------------- crypto
  ['CryptAcquireContext', 'advapi32.dll', ['crypto'], 'medium', 'Opens a handle to a CryptoAPI provider.', 'The first step of CryptoAPI use; see which hash or cipher follows.'],
  ['CryptCreateHash', 'advapi32.dll', ['crypto'], 'low', 'Starts a hash computation (MD5, SHA...).', 'Hashes are used for integrity, key derivation or hiding API names.'],
  ['CryptHashData', 'advapi32.dll', ['crypto'], 'low', 'Adds data to a hash object.', 'Look at what is hashed: a password, a machine id?'],
  ['CryptDeriveKey', 'advapi32.dll', ['crypto'], 'medium', 'Derives a session key from a hash.', 'A key derived from a hard-coded string can let you decrypt data yourself.'],
  ['CryptGenKey', 'advapi32.dll', ['crypto'], 'medium', 'Generates a random session or key pair.', 'Ransomware generates per-file or per-victim keys.'],
  ['CryptImportKey', 'advapi32.dll', ['crypto'], 'medium', 'Imports a key blob into the provider.', 'An embedded public key blob is a strong ransomware hint.'],
  ['CryptEncrypt', 'advapi32.dll', ['crypto'], 'high', 'Encrypts data with a CryptoAPI key.', 'Used for protecting traffic or config, but also by ransomware on user files.', [T('T1486', 'Data Encrypted for Impact', 'possible', 'only if it encrypts user files')]],
  ['CryptDecrypt', 'advapi32.dll', ['crypto'], 'medium', 'Decrypts data with a CryptoAPI key.', 'Breaking after this call can reveal decrypted strings or payloads.', [T('T1140', 'Deobfuscate/Decode Files or Information', 'possible')]],
  ['CryptGenRandom', 'advapi32.dll', ['crypto'], 'low', 'Fills a buffer with random bytes.', 'Random keys or ids; on its own not suspicious.'],
  ['CryptReleaseContext', 'advapi32.dll', ['crypto'], 'low', 'Closes a CryptoAPI provider handle.', 'Only shows CryptoAPI is used.'],
  ['CryptStringToBinary', 'crypt32.dll', ['crypto'], 'medium', 'Converts a base64 or hex string to bytes.', 'Decoding embedded base64 blobs: look at the input string.', [T('T1140', 'Deobfuscate/Decode Files or Information', 'possible')]],
  ['CryptBinaryToString', 'crypt32.dll', ['crypto'], 'low', 'Converts bytes to base64 or hex text.', 'Encoding data before sending it out.'],
  ['CryptProtectData', 'crypt32.dll', ['crypto'], 'low', 'Encrypts data with DPAPI for the current user.', 'Normal for saving secrets; reverse with CryptUnprotectData.'],
  ['CryptUnprotectData', 'crypt32.dll', ['crypto'], 'high', 'Decrypts DPAPI-protected data of the current user.', 'Browser password stealers decrypt saved logins with it.', [T('T1555.003', 'Credentials from Password Stores: Credentials from Web Browsers', 'possible')]],
  ['BCryptOpenAlgorithmProvider', 'bcrypt.dll', ['crypto'], 'medium', 'Opens a CNG algorithm provider (AES, RSA, SHA...).', 'The algorithm id string tells you which cipher is used.'],
  ['BCryptEncrypt', 'bcrypt.dll', ['crypto'], 'high', 'Encrypts data with a CNG key.', 'Same concern as CryptEncrypt.', [T('T1486', 'Data Encrypted for Impact', 'possible', 'only if it encrypts user files')]],
  ['BCryptDecrypt', 'bcrypt.dll', ['crypto'], 'medium', 'Decrypts data with a CNG key.', 'Break after it to see decrypted content.', [T('T1140', 'Deobfuscate/Decode Files or Information', 'possible')]],
  ['BCryptGenRandom', 'bcrypt.dll', ['crypto'], 'low', 'Fills a buffer with random bytes (CNG).', 'Random keys or ids.'],
  // ---------------- input capture
  ['GetAsyncKeyState', 'user32.dll', ['input-capture'], 'high', 'Tells whether a key is down right now (and was pressed since the last call).', 'Polling it in a loop over all key codes is a simple keylogger.', [T('T1056.001', 'Input Capture: Keylogging')]],
  ['GetKeyState', 'user32.dll', ['input-capture'], 'medium', 'Returns the state of a key at the time of the current message.', 'Common in GUI apps (Shift/Caps state); in a loop it can log keys.', [T('T1056.001', 'Input Capture: Keylogging', 'possible')]],
  ['GetKeyboardState', 'user32.dll', ['input-capture'], 'medium', 'Copies the state of all 256 virtual keys.', 'Used with ToAscii/ToUnicode to turn key codes into characters in keyloggers.', [T('T1056.001', 'Input Capture: Keylogging', 'possible')]],
  ['GetRawInputData', 'user32.dll', ['input-capture'], 'high', 'Reads raw input (keyboard, mouse) delivered to a window.', 'Raw input registration for keyboards is a quieter keylogging method.', [T('T1056.001', 'Input Capture: Keylogging', 'possible')]],
  ['RegisterRawInputDevices', 'user32.dll', ['input-capture'], 'medium', 'Asks Windows to send raw input from devices to a window.', 'With RIDEV_INPUTSINK it receives keys even when not in focus.', [T('T1056.001', 'Input Capture: Keylogging', 'possible')]],
  ['CallNextHookEx', 'user32.dll', ['input-capture'], 'medium', 'Passes a hook event to the next hook in the chain.', 'Present in every hook procedure: confirms hooks are used.'],
  ['UnhookWindowsHookEx', 'user32.dll', ['input-capture'], 'low', 'Removes a hook installed with SetWindowsHookEx.', 'Confirms hooks are used.'],
  ['GetForegroundWindow', 'user32.dll', ['discovery', 'input-capture'], 'medium', 'Returns the window the user is working in.', 'Keyloggers record which window keys were typed into.', [T('T1010', 'Application Window Discovery', 'possible')]],
  ['GetWindowText', 'user32.dll', ['discovery'], 'medium', 'Reads the title text of a window.', 'Window titles are logged by keyloggers or checked for analysis tools.', [T('T1010', 'Application Window Discovery', 'possible')]],
  ['FindWindow', 'user32.dll', ['anti-debug', 'discovery'], 'medium', 'Finds a top-level window by class name or title.', 'Searching for windows of debuggers or monitoring tools by name is an anti-analysis trick.', [T('T1010', 'Application Window Discovery', 'possible')]],
  // ---------------- screen capture
  ['BitBlt', 'gdi32.dll', ['screen-capture'], 'medium', 'Copies a block of pixels from one device context to another.', 'From a screen DC into a bitmap = a screenshot.', [T('T1113', 'Screen Capture', 'possible')]],
  ['GetDC', 'user32.dll', ['screen-capture', 'gui'], 'low', 'Gets a device context for a window (NULL = the whole screen).', 'GetDC(NULL) + BitBlt is the classic screenshot pattern.', [T('T1113', 'Screen Capture', 'possible')]],
  ['GetWindowDC', 'user32.dll', ['screen-capture'], 'low', 'Gets a device context for a whole window including borders.', 'Can capture a window\'s image.', [T('T1113', 'Screen Capture', 'possible')]],
  ['CreateCompatibleDC', 'gdi32.dll', ['screen-capture', 'gui'], 'low', 'Creates a memory device context.', 'Part of drawing or screenshot code.'],
  ['CreateCompatibleBitmap', 'gdi32.dll', ['screen-capture', 'gui'], 'low', 'Creates a bitmap compatible with a device context.', 'Part of drawing or screenshot code.'],
  ['GetDesktopWindow', 'user32.dll', ['screen-capture', 'discovery'], 'low', 'Returns the handle of the desktop window.', 'Often the start of a full-screen capture.'],
  ['PrintWindow', 'user32.dll', ['screen-capture'], 'medium', 'Copies a window\'s image into a device context.', 'Captures windows even when covered.', [T('T1113', 'Screen Capture', 'possible')]],
  // ---------------- clipboard
  ['OpenClipboard', 'user32.dll', ['clipboard'], 'medium', 'Opens the clipboard for reading or changing.', 'Needed before reading or replacing clipboard data.'],
  ['GetClipboardData', 'user32.dll', ['clipboard'], 'high', 'Reads data from the clipboard in a given format.', 'Clipboard stealers read copied passwords; crypto clippers read and replace wallet addresses.', [T('T1115', 'Clipboard Data')]],
  ['SetClipboardData', 'user32.dll', ['clipboard'], 'medium', 'Places data on the clipboard.', 'Replacing a copied wallet address with the attacker\'s is a "clipper".'],
  ['EmptyClipboard', 'user32.dll', ['clipboard'], 'low', 'Clears the clipboard.', 'Usually called before SetClipboardData.'],
  ['CloseClipboard', 'user32.dll', ['clipboard'], 'low', 'Closes the clipboard.', 'Only shows clipboard code exists.'],
  // ---------------- anti-debug
  ['IsDebuggerPresent', 'kernel32.dll', ['anti-debug'], 'high', 'Returns TRUE if a user-mode debugger is attached (reads PEB.BeingDebugged).', 'A classic check: patch the return value or the flag in the PEB to continue.', [T('T1622', 'Debugger Evasion')]],
  ['CheckRemoteDebuggerPresent', 'kernel32.dll', ['anti-debug'], 'high', 'Tells whether a process (usually itself) is being debugged.', 'Another debugger check; works through NtQueryInformationProcess.', [T('T1622', 'Debugger Evasion')]],
  ['NtQueryInformationProcess', 'ntdll.dll', ['anti-debug', 'discovery'], 'high', 'Native call that returns process information (debug port, debug flags, PEB address...).', 'Classes ProcessDebugPort (7), ProcessDebugFlags (0x1F) and ProcessDebugObjectHandle (0x1E) detect debuggers.', [T('T1622', 'Debugger Evasion', 'possible')]],
  ['NtSetInformationThread', 'ntdll.dll', ['anti-debug'], 'high', 'Native call that changes thread settings.', 'ThreadHideFromDebugger (0x11) makes the debugger stop receiving events from that thread.', [T('T1622', 'Debugger Evasion', 'needs-context', 'with ThreadHideFromDebugger')]],
  ['OutputDebugString', 'kernel32.dll', ['anti-debug'], 'low', 'Sends a string to an attached debugger.', 'Normal for logging; some old tricks used its behaviour to detect debuggers.'],
  ['SetUnhandledExceptionFilter', 'kernel32.dll', ['anti-debug'], 'medium', 'Sets the function called for unhandled exceptions.', 'The filter is NOT called when a debugger is attached; code that raises an exception on purpose uses this as a check.'],
  ['RaiseException', 'kernel32.dll', ['anti-debug'], 'low', 'Raises a software exception.', 'Deliberate exceptions can be an anti-debug or control-flow trick.'],
  ['QueryPerformanceCounter', 'kernel32.dll', ['anti-debug', 'anti-vm'], 'low', 'Reads a high-resolution time counter.', 'Two reads around code measure time; single-stepping makes the gap large.', [T('T1497.003', 'Virtualization/Sandbox Evasion: Time Based Evasion', 'possible')]],
  ['GetTickCount', 'kernel32.dll', ['anti-debug', 'anti-vm'], 'low', 'Returns milliseconds since the system started.', 'Timing checks (debugger) or uptime checks (fresh sandbox) use it; very common in normal code too.', [T('T1497.003', 'Virtualization/Sandbox Evasion: Time Based Evasion', 'possible')]],
  ['NtQuerySystemInformation', 'ntdll.dll', ['discovery', 'anti-debug'], 'medium', 'Native call that returns system-wide information (processes, modules, kernel debugger...).', 'Can list processes or detect a kernel debugger.', [T('T1082', 'System Information Discovery', 'possible')]],
  // ---------------- anti-vm / evasion
  ['Sleep', 'kernel32.dll', ['anti-vm', 'sync'], 'low', 'Pauses the current thread for a number of milliseconds.', 'Very long sleeps try to outwait sandboxes; short sleeps are normal.', [T('T1497.003', 'Virtualization/Sandbox Evasion: Time Based Evasion', 'needs-context', 'long delays only')]],
  ['SleepEx', 'kernel32.dll', ['anti-vm', 'sync'], 'low', 'Sleep that can be woken by APCs or I/O completion.', 'Same as Sleep; an alertable sleep can also run queued APCs.'],
  ['NtDelayExecution', 'ntdll.dll', ['anti-vm'], 'medium', 'Native sleep function.', 'Calling the native sleep avoids hooks that speed up Sleep in sandboxes.', [T('T1497.003', 'Virtualization/Sandbox Evasion: Time Based Evasion', 'possible')]],
  ['GetCursorPos', 'user32.dll', ['anti-vm', 'gui'], 'low', 'Returns the mouse position.', 'Checking that the mouse never moves is a sandbox test.', [T('T1497.002', 'Virtualization/Sandbox Evasion: User Activity Based Checks', 'possible')]],
  ['GetSystemFirmwareTable', 'kernel32.dll', ['anti-vm', 'discovery'], 'medium', 'Reads firmware tables such as SMBIOS or ACPI.', 'Vendor strings like "VMware" or "VirtualBox" in SMBIOS reveal a VM.', [T('T1497.001', 'Virtualization/Sandbox Evasion: System Checks', 'possible')]],
  ['GlobalMemoryStatusEx', 'kernel32.dll', ['anti-vm', 'discovery'], 'low', 'Returns total and free memory.', 'Very small RAM is a sandbox sign some samples test for.', [T('T1497.001', 'Virtualization/Sandbox Evasion: System Checks', 'possible')]],
  ['GetDiskFreeSpaceEx', 'kernel32.dll', ['anti-vm', 'discovery'], 'low', 'Returns disk size and free space.', 'Small disks (under ~60 GB) are a sandbox sign.', [T('T1497.001', 'Virtualization/Sandbox Evasion: System Checks', 'possible')]],
  ['GetVolumeInformation', 'kernel32.dll', ['discovery', 'anti-vm'], 'low', 'Returns a volume\'s name, serial number and file system.', 'The serial number is often used as a victim id or compared with known sandbox values.', [T('T1082', 'System Information Discovery', 'possible')]],
  // ---------------- discovery
  ['GetComputerName', 'kernel32.dll', ['discovery'], 'medium', 'Returns the computer\'s NetBIOS name.', 'Victim fingerprinting; sandboxes often have recognisable names.', [T('T1082', 'System Information Discovery', 'possible')]],
  ['GetComputerNameEx', 'kernel32.dll', ['discovery'], 'medium', 'Returns the computer\'s DNS or NetBIOS name in a chosen format.', 'Same as GetComputerName; domain names show if the PC is in a company network.', [T('T1082', 'System Information Discovery', 'possible')]],
  ['GetUserName', 'advapi32.dll', ['discovery'], 'medium', 'Returns the name of the logged-on user.', 'Fingerprinting; some samples stop for user names used by sandboxes.', [T('T1033', 'System Owner/User Discovery')]],
  ['GetVersionEx', 'kernel32.dll', ['discovery'], 'low', 'Returns the Windows version (may be shimmed).', 'Code paths that differ by OS version.', [T('T1082', 'System Information Discovery', 'possible')]],
  ['GetSystemInfo', 'kernel32.dll', ['discovery', 'anti-vm'], 'low', 'Returns CPU architecture, page size and processor count.', 'A single CPU core is a common sandbox check.', [T('T1082', 'System Information Discovery', 'possible')]],
  ['GetNativeSystemInfo', 'kernel32.dll', ['discovery'], 'low', 'Like GetSystemInfo, but reports the real architecture for WOW64 processes.', 'Tells a 32-bit program whether Windows is 64-bit.', [T('T1082', 'System Information Discovery', 'possible')]],
  ['GetLogicalDrives', 'kernel32.dll', ['discovery'], 'medium', 'Returns a bit mask of available drive letters.', 'Ransomware and worms list all drives to find files.', [T('T1083', 'File and Directory Discovery', 'possible')]],
  ['GetDriveType', 'kernel32.dll', ['discovery'], 'medium', 'Tells whether a drive is fixed, removable, network or CD.', 'Spreading to USB drives starts by finding removable drives.', [T('T1083', 'File and Directory Discovery', 'possible')]],
  ['GetSystemDefaultLangID', 'kernel32.dll', ['discovery'], 'medium', 'Returns the system default language id.', 'Some malware does not run on machines with certain languages.', [T('T1614.001', 'System Location Discovery: System Language Discovery')]],
  ['GetUserDefaultUILanguage', 'kernel32.dll', ['discovery'], 'medium', 'Returns the user interface language of the current user.', 'Same language check as GetSystemDefaultLangID.', [T('T1614.001', 'System Location Discovery: System Language Discovery')]],
  ['GetKeyboardLayoutList', 'user32.dll', ['discovery'], 'medium', 'Lists installed keyboard layouts.', 'Keyboard layouts are used as a country check.', [T('T1614.001', 'System Location Discovery: System Language Discovery', 'possible')]],
  ['GetTimeZoneInformation', 'kernel32.dll', ['discovery'], 'low', 'Returns the time zone settings.', 'Used for location checks or for correct log times.', [T('T1124', 'System Time Discovery', 'possible')]],
  // ---------------- privilege
  ['OpenProcessToken', 'advapi32.dll', ['privilege'], 'medium', 'Opens the access token of a process.', 'The first step to read or change privileges.'],
  ['LookupPrivilegeValue', 'advapi32.dll', ['privilege'], 'medium', 'Converts a privilege name (for example "SeDebugPrivilege") to its id.', 'The privilege name string tells you what the program wants.'],
  ['AdjustTokenPrivileges', 'advapi32.dll', ['privilege'], 'high', 'Enables or disables privileges in an access token.', 'Enabling SeDebugPrivilege lets a process open other processes, often before injection.', [T('T1134', 'Access Token Manipulation', 'possible')]],
  ['ImpersonateLoggedOnUser', 'advapi32.dll', ['privilege'], 'high', 'Makes the thread act with another user\'s token.', 'Token theft: act as another user without their password.', [T('T1134.001', 'Access Token Manipulation: Token Impersonation/Theft')]],
  ['DuplicateTokenEx', 'advapi32.dll', ['privilege'], 'high', 'Creates a copy of an access token (primary or impersonation).', 'Duplicating a SYSTEM token is a privilege escalation step.', [T('T1134.001', 'Access Token Manipulation: Token Impersonation/Theft', 'possible')]],
  ['CheckTokenMembership', 'advapi32.dll', ['privilege', 'discovery'], 'low', 'Checks whether a token is in a group (for example Administrators).', 'Programs check if they run as admin before choosing what to do.'],
  ['IsUserAnAdmin', 'shell32.dll', ['privilege', 'discovery'], 'low', 'Returns TRUE if the user is in the Administrators group.', 'An admin check: behaviour may differ with and without admin rights.'],
  // ---------------- sync
  ['CreateMutex', 'kernel32.dll', ['sync'], 'medium', 'Creates or opens a named or unnamed mutex.', 'A fixed mutex name stops a second copy from running: a good host indicator.'],
  ['OpenMutex', 'kernel32.dll', ['sync'], 'medium', 'Opens an existing named mutex.', 'Checking for a mutex name tells "am I already running?".'],
  ['ReleaseMutex', 'kernel32.dll', ['sync'], 'low', 'Releases ownership of a mutex.', 'Normal synchronisation.'],
  ['WaitForSingleObject', 'kernel32.dll', ['sync'], 'low', 'Waits until an object (thread, process, event...) is signalled or a timeout passes.', 'Waiting on a remote thread handle often follows injection.'],
  ['CreateEvent', 'kernel32.dll', ['sync'], 'low', 'Creates an event object.', 'Named events can be host indicators like mutexes.'],
  // ---------------- GUI
  ['MessageBox', 'user32.dll', ['gui'], 'low', 'Shows a message box with text, a title and buttons.', 'The text and caption arguments often give the program\'s purpose or a fake error.'],
  ['CreateWindowEx', 'user32.dll', ['gui'], 'low', 'Creates a window.', 'Hidden windows can exist only to receive messages (hooks, raw input).'],
  ['ShowWindow', 'user32.dll', ['gui'], 'low', 'Shows, hides or changes a window\'s state.', 'SW_HIDE on its own console window hides the program.'],
  ['RegisterClassEx', 'user32.dll', ['gui'], 'low', 'Registers a window class (its window procedure).', 'The window procedure address leads to the message handling code.'],
  ['GetMessage', 'user32.dll', ['gui'], 'low', 'Takes the next message from the thread\'s queue.', 'A message loop: normal for GUI programs and needed for hooks.'],
  ['DispatchMessage', 'user32.dll', ['gui'], 'low', 'Sends a message to the window procedure.', 'Part of a message loop.'],
  ['DialogBoxParam', 'user32.dll', ['gui'], 'low', 'Shows a modal dialog from a resource.', 'The dialog procedure handles the buttons: crackmes often check the serial there.'],
  ['GetDlgItemText', 'user32.dll', ['gui'], 'medium', 'Reads the text of a dialog control.', 'In crackmes: the typed serial is read here, so break on it.'],
  ['DefWindowProc', 'user32.dll', ['gui'], 'low', 'Default handling of window messages.', 'Normal GUI code.'],
];

/** The knowledge base, keyed by base name. */
export const API_KB: Record<string, ApiInfo> = Object.fromEntries(
  ROWS.map(([name, dll, categories, interest, description, whyCare, attack]) => {
    const info: ApiInfo = { name, dll, categories, description, whyCare, interest };
    if (attack) info.attack = attack;
    return [name, info];
  }),
);

/**
 * Finds the knowledge-base entry for an imported name.
 * Handles A/W suffixes (CreateFileA -> CreateFile) and Zw/Nt aliases.
 */
export function lookupApi(name: string | null | undefined): ApiInfo | null {
  if (!name) return null;
  if (API_KB[name]) return API_KB[name];
  const last = name[name.length - 1];
  if ((last === 'A' || last === 'W') && API_KB[name.slice(0, -1)]) return API_KB[name.slice(0, -1)];
  if (name.startsWith('Zw') && API_KB['Nt' + name.slice(2)]) return API_KB['Nt' + name.slice(2)];
  return null;
}

export const IMPORT_CAVEAT = 'Imports show what the program can call, not what it does.';

export interface ClassifiedApi {
  dll: string;
  name: string;
  delayLoad: boolean;
  info: ApiInfo;
}

export interface CapabilityGroup {
  category: CapabilityCategory;
  label: string;
  apis: ClassifiedApi[];
  /** Unique ATT&CK ids seen in this group. */
  attack: AttackRef[];
}

export interface CapabilityReport {
  caveat: string;
  groups: CapabilityGroup[];
  /** Imports with no knowledge-base entry. */
  unknown: { dll: string; name: string; delayLoad: boolean }[];
  totalImports: number;
  matched: number;
  notes: string[];
}

/** Groups the file's imports (normal and delay-load) by capability category. */
export function classifyImports(pe: PEFile): CapabilityReport {
  const groups = new Map<CapabilityCategory, CapabilityGroup>();
  const unknown: CapabilityReport['unknown'] = [];
  let total = 0;
  let matched = 0;
  for (const dll of [...pe.imports, ...pe.delayImports]) {
    for (const f of dll.functions) {
      total++;
      const name = f.name ?? f.ordinalName ?? `ord${f.ordinal ?? '?'}`;
      const info = lookupApi(name);
      if (!info) {
        unknown.push({ dll: dll.dll, name, delayLoad: dll.delayLoad });
        continue;
      }
      matched++;
      for (const cat of info.categories) {
        let g = groups.get(cat);
        if (!g) {
          g = { category: cat, label: CATEGORY_LABELS[cat], apis: [], attack: [] };
          groups.set(cat, g);
        }
        g.apis.push({ dll: dll.dll, name, delayLoad: dll.delayLoad, info });
        for (const a of info.attack ?? []) if (!g.attack.some((x) => x.id === a.id)) g.attack.push(a);
      }
    }
  }
  const order = Object.keys(CATEGORY_LABELS) as CapabilityCategory[];
  const notes: string[] = [];
  const names = new Set([...pe.imports, ...pe.delayImports].flatMap((d) => d.functions.map((f) => f.name ?? '')));
  const any = (...n: string[]) => n.some((x) => names.has(x) || names.has(x + 'A') || names.has(x + 'W'));
  if (any('VirtualAllocEx') && any('WriteProcessMemory') && any('CreateRemoteThread', 'CreateRemoteThreadEx')) {
    notes.push('VirtualAllocEx + WriteProcessMemory + CreateRemoteThread together is the classic remote injection sequence.');
  }
  if (any('RegSetValueEx', 'RegSetValue', 'RegSetKeyValue')) {
    notes.push('Registry writes are persistence only if the key is a Run/RunOnce (or similar autostart) key: check the strings and the call arguments.');
  }
  if (any('LoadLibrary', 'LoadLibraryEx') && any('GetProcAddress') && total <= 15) {
    notes.push('Very few imports plus LoadLibrary/GetProcAddress: the program may resolve its real APIs at run time (packing or obfuscation).');
  }
  if (pe.delayImports.length) notes.push('Delay-load imports are only loaded when first called; they are still real capabilities.');
  return {
    caveat: IMPORT_CAVEAT,
    groups: order.filter((c) => groups.has(c)).map((c) => groups.get(c)!),
    unknown,
    totalImports: total,
    matched,
    notes,
  };
}
