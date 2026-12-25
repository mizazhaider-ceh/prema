/*
 * trainer01.exe - MIHx01 static analysis training program.
 * Harmless. It prints a menu and exits. A hidden switch (--mih-selftest)
 * exercises a few Windows APIs so that the import table is real:
 *   - writes notes_sync.log next to the program (its own folder only)
 *   - reads (never writes) one registry value
 *   - opens the reserved example.com URL (no data is sent or saved)
 * The app never runs this file; it only parses it.
 */
#include <winsock2.h>
#include <windows.h>
#include <wininet.h>
#include <stdio.h>
#include <string.h>

static const char FLAG[] = "MIH{str1ngs_are_evidence}";
static const wchar_t WFLAG[] = L"MIH{wide_strings_too}";
static const char URL[] = "http://update.example.com/check";
static const char RUNKEY[] = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
static const char LOGNAME[] = "notes_sync.log";
static const wchar_t WTITLE[] = L"MIHx01 Trainer";

static void selftest(void)
{
    char path[MAX_PATH];
    DWORD n = GetModuleFileNameA(NULL, path, MAX_PATH);
    char *slash;
    HANDLE h;
    DWORD written = 0;
    HKEY key;
    char value[256];
    DWORD vlen = sizeof(value);
    HINTERNET net, url;
    WSADATA wsa;

    if (n == 0 || n >= MAX_PATH) return;
    slash = strrchr(path, '\\');
    if (!slash) return;
    strcpy(slash + 1, LOGNAME);

    h = CreateFileA(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h != INVALID_HANDLE_VALUE) {
        char line[64];
        int len = sprintf(line, "tick=%lu\r\n", (unsigned long)GetTickCount());
        WriteFile(h, line, (DWORD)len, &written, NULL);
        CloseHandle(h);
    }

    if (RegOpenKeyExA(HKEY_CURRENT_USER, RUNKEY, 0, KEY_READ, &key) == ERROR_SUCCESS) {
        RegQueryValueExA(key, "MIHx01Trainer", NULL, NULL, (LPBYTE)value, &vlen);
        RegCloseKey(key);
    }

    if (WSAStartup(MAKEWORD(2, 2), &wsa) == 0) {
        /* nothing else: only proves the import */
    }

    net = InternetOpenA("MIHx01-Trainer/1.0", INTERNET_OPEN_TYPE_PRECONFIG, NULL, NULL, 0);
    if (net) {
        url = InternetOpenUrlA(net, URL, NULL, 0, INTERNET_FLAG_NO_CACHE_WRITE, 0);
        (void)url; /* handle is simply dropped; process exits right after */
    }
    Sleep(10);
    MessageBoxA(NULL, "Self test finished.", "MIHx01 Trainer", MB_OK);
}

int main(int argc, char **argv)
{
    if (argc > 1 && strcmp(argv[1], "--mih-selftest") == 0) {
        selftest();
        return 0;
    }
    puts("=== MIHx01 Trainer 01 ===");
    puts("1) Show status");
    puts("2) Show help");
    puts("3) Quit");
    puts("This program does nothing else. Open it in a PE viewer instead.");
    /* keep the strings referenced so the compiler keeps them */
    if (argc > 99) {
        puts(FLAG);
        wprintf(L"%ls %ls\n", WFLAG, WTITLE);
    }
    return 0;
}
