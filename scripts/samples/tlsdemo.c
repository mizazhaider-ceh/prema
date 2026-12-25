/* tlsdemo.exe - shows a TLS callback that runs before main. Harmless. */
#include <windows.h>
#include <stdio.h>

static volatile int g_tls_ran = 0;

static void NTAPI mih_tls_callback(PVOID module, DWORD reason, PVOID reserved)
{
    (void)module; (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) {
        g_tls_ran = 1;
        OutputDebugStringA("MIHx01 TLS callback ran before main");
    }
}

/* place a pointer in the TLS callback array (.CRT$XL?) */
__attribute__((section(".CRT$XLB"), used))
PIMAGE_TLS_CALLBACK mih_tls_ptr = mih_tls_callback;

int main(void)
{
    printf("main: TLS callback ran first? %s\n", g_tls_ran ? "yes" : "no");
    puts("Flag for the TLS lab: MIH{callbacks_run_before_main}");
    return 0;
}
