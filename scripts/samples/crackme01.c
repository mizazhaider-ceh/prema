/* crackme01.exe - tiny harmless crackme for the MIHx01 debugger lab. */
#include <stdio.h>
#include <stdlib.h>

static unsigned compute_code(void)
{
    unsigned v = 0x1337;
    int i;
    for (i = 0; i < 5; i++) v = v * 3 + 7;
    return v ^ 0x55AA;
}

int main(int argc, char **argv)
{
    unsigned code;
    if (argc < 2) {
        puts("usage: crackme01.exe <code>");
        return 1;
    }
    code = (unsigned)strtoul(argv[1], NULL, 10);
    if (code == compute_code()) {
        puts("Access granted");
        puts("MIH{you_found_the_compare}");
        return 0;
    }
    puts("Try again");
    return 2;
}
