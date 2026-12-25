/* noexports.dll - a DLL with no exports. Used in the "clear IMAGE_FILE_DLL" lab. Harmless. */
#include <windows.h>
#include <stdio.h>

BOOL WINAPI DllMain(HINSTANCE inst, DWORD reason, LPVOID reserved)
{
    (void)inst; (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) {
        OutputDebugStringA("MIHx01 noexports.dll loaded: MIH{dll_main_runs_first}");
    }
    return TRUE;
}
