; tiny64.exe - hand-made PE32+ (x64) for MIHx01 parser lessons. Harmless:
; the entry point calls ExitProcess(0) and nothing else.
; It shows: PE32+ optional header, imports by name and by ordinal (ws2_32),
; a delay-load import, an export with a forwarder, a CodeView debug entry,
; a virtual-only .bss section. add_rich.py adds a Rich header afterwards
; (a synthetic one: this file was not built by Microsoft tools).
; Build: nasm -f bin tiny64.asm -o tiny64.exe && python3 add_rich.py tiny64.exe
bits 64
%define FILEALIGN 0x200
%define SECTALIGN 0x1000
%define IMAGEBASE 0x140000000
%define RDATA_FOFF 0x600
%define RDATA_RVA 0x2000

section hdr start=0 vstart=0
dos:
    dw 'MZ'                 ; e_magic
    dw 0x90, 3, 0, 4, 0, 0xFFFF, 0, 0xB8, 0, 0, 0, 0x40, 0
    times 4 dw 0            ; e_res
    dw 0, 0                 ; e_oemid, e_oeminfo
    times 10 dw 0           ; e_res2
    dd pe_sig               ; e_lfanew
stub:                       ; classic DOS stub: print message, exit
    db 0x0E, 0x1F, 0xBA, 0x0E, 0x00, 0xB4, 0x09, 0xCD, 0x21, 0xB8, 0x01, 0x4C, 0xCD, 0x21
    db 'This program cannot be run in DOS mode.', 13, 13, 10, '$'
    times 0x80-($-$$) db 0
rich_area:                  ; filled by add_rich.py
    times 0x100-($-$$) db 0
pe_sig:
    db 'PE', 0, 0
coff:
    dw 0x8664               ; Machine AMD64
    dw 3                    ; NumberOfSections
    dd 0x676A1F00           ; TimeDateStamp 2024-12-24T02:43:12Z
    dd 0, 0                 ; PointerToSymbolTable, NumberOfSymbols
    dw opt_end - opt        ; SizeOfOptionalHeader
    dw 0x0022               ; EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE
opt:
    dw 0x20B                ; PE32+
    db 14, 30
    dd text_end - text_start        ; SizeOfCode
    dd rdata_end - rdata_start      ; SizeOfInitializedData
    dd 0x100                        ; SizeOfUninitializedData
    dd entry                        ; AddressOfEntryPoint
    dd text_start                   ; BaseOfCode
    dq IMAGEBASE
    dd SECTALIGN, FILEALIGN
    dw 6, 0, 1, 0, 6, 0
    dd 0                            ; Win32VersionValue
    dd 0x4000                       ; SizeOfImage
    dd 0x400                        ; SizeOfHeaders
    dd 0                            ; CheckSum
    dw 3                            ; Subsystem WINDOWS_CUI
    dw 0x8100                       ; TERMINAL_SERVER_AWARE | NX_COMPAT (no relocs, so no DYNAMIC_BASE)
    dq 0x100000, 0x1000, 0x100000, 0x1000
    dd 0                            ; LoaderFlags
    dd 16                           ; NumberOfRvaAndSizes
    dd exp_dir, exp_end - exp_dir   ; 0 export
    dd imp_dir, imp_dir_end - imp_dir ; 1 import
    dd 0, 0                         ; 2 resource
    dd 0, 0                         ; 3 exception
    dd 0, 0                         ; 4 security
    dd 0, 0                         ; 5 basereloc
    dd dbg_dir, dbg_dir_end - dbg_dir ; 6 debug
    dd 0, 0                         ; 7 architecture
    dd 0, 0                         ; 8 globalptr
    dd 0, 0                         ; 9 tls
    dd 0, 0                         ; 10 load config
    dd 0, 0                         ; 11 bound import
    dd iat_k32, iat_end - iat_k32   ; 12 IAT
    dd dly_dir, dly_dir_end - dly_dir ; 13 delay import
    dd 0, 0                         ; 14 CLR
    dd 0, 0                         ; 15 reserved
opt_end:
sections:
    db '.text', 0, 0, 0
    dd text_end - text_start, text_start, FILEALIGN, 0x400
    dd 0, 0
    dw 0, 0
    dd 0x60000020                   ; CODE | EXECUTE | READ
    db '.rdata', 0, 0
    dd rdata_end - rdata_start, rdata_start, 2*FILEALIGN, RDATA_FOFF
    dd 0, 0
    dw 0, 0
    dd 0xC0000040                   ; INITIALIZED_DATA | READ | WRITE (delay IAT + module handle are written)
    db '.bss', 0, 0, 0, 0
    dd 0x100, 0x3000, 0, 0
    dd 0, 0
    dw 0, 0
    dd 0xC0000080                   ; UNINITIALIZED_DATA | READ | WRITE
    times 0x400-($-$$) db 0

section .text start=0x400 vstart=0x1000
text_start:
entry:
    sub rsp, 40
    xor ecx, ecx
    call [rel iat_ExitProcess]
    int3
MihEntry:
    xor eax, eax
    ret
text_end:
    times FILEALIGN-($-$$) db 0xCC

section .rdata start=RDATA_FOFF vstart=RDATA_RVA
rdata_start:
imp_dir:
    dd int_k32, 0, 0, name_k32, iat_k32
    dd int_ws2, 0, 0, name_ws2, iat_ws2
    times 5 dd 0
imp_dir_end:
int_k32:
    dq hn_ExitProcess, hn_GetTickCount, 0
int_ws2:
    dq 0x8000000000000000 | 115, 0x8000000000000000 | 116, 0
iat_k32:
iat_ExitProcess:
    dq hn_ExitProcess
    dq hn_GetTickCount, 0
iat_ws2:
    dq 0x8000000000000000 | 115, 0x8000000000000000 | 116, 0
iat_end:
hn_ExitProcess:
    dw 0x0167
    db 'ExitProcess', 0
hn_GetTickCount:
    dw 0x0255
    db 'GetTickCount', 0
name_k32: db 'KERNEL32.dll', 0
name_ws2: db 'WS2_32.dll', 0
    align 8, db 0
dly_dir:
    dd 1, name_u32, dly_hmod, dly_iat, dly_int, 0, 0, 0
    times 8 dd 0
dly_dir_end:
dly_int:
    dq hn_MessageBoxA, 0
dly_iat:
    dq 0, 0                         ; filled by the delay-load helper at run time
dly_hmod:
    dq 0
hn_MessageBoxA:
    dw 0
    db 'MessageBoxA', 0
name_u32: db 'USER32.dll', 0
    align 4, db 0
exp_dir:
    dd 0, 0x676A1F00
    dw 0, 0
    dd exp_name, 1, 2, 2, exp_funcs, exp_names, exp_ords
exp_funcs:
    dd MihEntry, fwd_str
exp_names:
    dd en_MihEntry, en_MihForward
exp_ords:
    dw 0, 1
exp_name: db 'tiny64.exe', 0
en_MihEntry: db 'MihEntry', 0
en_MihForward: db 'MihForward', 0
fwd_str: db 'KERNEL32.ExitProcess', 0
exp_end:
    align 4, db 0
dbg_dir:
    dd 0, 0x676A1F00
    dw 0, 0
    dd 2, cv_end - cv, cv, cv - RDATA_RVA + RDATA_FOFF
dbg_dir_end:
cv:
    db 'RSDS'
    dd 0x4D494858                   ; GUID Data1
    dw 0x3031, 0x7E57
    db 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88
    dd 3                            ; Age
    db 'C:\mihx01\tiny64\tiny64.pdb', 0
cv_end:
    db 'MIH{hand_made_pe32_plus}', 0
rdata_end:
    times 2*FILEALIGN-($-$$) db 0
