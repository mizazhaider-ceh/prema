/* helper.dll - MIHx01 training DLL. Harmless bodies; exports for the export-table lab. */
#include <windows.h>

static int g_installed = 0;

int Install(void)   { g_installed = 1; return 1; }
int Uninstall(void) { g_installed = 0; return 1; }
const char * GetVersionInfo(void) { return "MIHx01 helper 1.0"; }
/* exported by ordinal only (see helper.def, NONAME) */
int HiddenOrdinal(void) { return 0x4D4948; /* "MIH" */ }

BOOL WINAPI DllMain(HINSTANCE inst, DWORD reason, LPVOID reserved)
{
    (void)inst; (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) DisableThreadLibraryCalls(inst);
    return TRUE;
}
