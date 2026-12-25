/** Registry and file locations analysts check for persistence. Defensive reference only. */
export interface PersistenceRef { location: string; what: string; attack: string }

export const PERSISTENCE_KEYS: PersistenceRef[] = [
  { location: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", what: "Each value is a command run when this user logs on.", attack: "T1547.001" },
  { location: "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", what: "Same, for every user. Writing here needs admin rights.", attack: "T1547.001" },
  { location: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce", what: "Run once at the next logon, then the value is deleted.", attack: "T1547.001" },
  { location: "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce", what: "Run once for every user at the next logon.", attack: "T1547.001" },
  { location: "HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run", what: "Where a 32-bit program's HKLM Run value lands on 64-bit Windows (registry redirection).", attack: "T1547.001" },
  { location: "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup", what: "A folder, not a key. Files and shortcuts here start at logon.", attack: "T1547.001" },
  { location: "HKLM\\SYSTEM\\CurrentControlSet\\Services\\<name>", what: "A service. Check ImagePath (the program) and Start (2 = automatic).", attack: "T1543.003" },
  { location: "HKLM\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon", what: "The Shell and Userinit values should hold only explorer.exe and userinit.exe.", attack: "T1547.004" },
  { location: "HKLM\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\<program.exe>", what: "A Debugger value starts another program instead of the named one.", attack: "T1546.012" },
  { location: "HKLM\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows", what: "AppInit_DLLs with LoadAppInit_DLLs = 1 loads DLLs into GUI processes.", attack: "T1546.010" },
  { location: "HKCU\\Software\\Classes\\CLSID\\{GUID}\\InprocServer32", what: "A per-user COM entry can override the system one (COM hijacking).", attack: "T1546.015" },
  { location: "HKLM\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Schedule\\TaskCache\\Tree", what: "Registered scheduled tasks. The task files live in C:\\Windows\\System32\\Tasks.", attack: "T1053.005" },
];
