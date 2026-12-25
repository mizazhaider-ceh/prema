// Preset C programs for the memory-viz widget (all original), and helpers to
// explain CVM errors in plain words.

export type CErrorKind = "use-after-free" | "double-free" | "out-of-bounds" | "buffer-overflow" | "null" | "stack-overflow" | "divide" | "runtime" | "compile";

export interface CPreset {
  id: string;
  title: string;
  goal: string;
  code: string;
  expect: { out?: string; error?: CErrorKind; leaks?: number };
}

export function classifyError(kind: "compile" | "runtime", msg: string): CErrorKind {
  if (kind === "compile") return "compile";
  const m = msg.toLowerCase();
  if (m.startsWith("use after free")) return "use-after-free";
  if (m.startsWith("double free")) return "double-free";
  if (m.startsWith("out of bounds")) return "out-of-bounds";
  if (m.startsWith("buffer overflow")) return "buffer-overflow";
  if (m.startsWith("null pointer") || m.includes("null function pointer")) return "null";
  if (m.startsWith("stack overflow")) return "stack-overflow";
  if (m.startsWith("division by zero")) return "divide";
  return "runtime";
}

export const ERROR_TITLE: Record<CErrorKind, string> = {
  "use-after-free": "Use after free",
  "double-free": "Double free",
  "out-of-bounds": "Out-of-bounds access",
  "buffer-overflow": "Buffer overflow",
  null: "NULL pointer dereference",
  "stack-overflow": "Stack overflow",
  divide: "Division by zero",
  runtime: "Runtime error",
  compile: "This code does not compile",
};

export const ERROR_ANALYST: Partial<Record<CErrorKind, string>> = {
  "use-after-free": "In a real program the freed block may already hold other data. Reading it gives wrong values; writing it corrupts the heap. Analysts see this as a crash in heap code or as strange values.",
  "double-free": "A real heap manager notices some double frees and stops the process; others corrupt its lists silently.",
  "out-of-bounds": "Real C does not check indexes. The access reads or overwrites the neighbouring variable, which is how buffer overflows start.",
  "buffer-overflow": "Writing past the end of a stack buffer can reach the saved EBP and the return address. Stack cookies and DEP are the mitigations that stop the classic attack.",
  null: "On Windows this is an access violation (0xC0000005) reading or writing address 0. The debugger stops on the faulting instruction.",
  "stack-overflow": "Each call takes stack space. Endless recursion uses it all and Windows raises EXCEPTION_STACK_OVERFLOW (0xC00000FD).",
};

export const C_PRESETS: CPreset[] = [
  {
    id: "pointer-basics",
    title: "1. Pointer basics",
    goal: "A pointer is a variable that holds an address. &x gives the address, *p goes to that address.",
    code: `#include <stdio.h>

int main(void) {
    int score = 40;
    int *p = &score;     /* p holds the address of score */
    *p = *p + 2;         /* change score through the pointer */
    printf("score = %d\\n", score);
    printf("p points to %p\\n", (void *)p);
    return 0;
}`,
    expect: { out: "score = 42" },
  },
  {
    id: "value-vs-reference",
    title: "2. Pass by value vs by pointer",
    goal: "C copies arguments. A function gets a copy of the value, unless you pass the address.",
    code: `#include <stdio.h>

void add_copy(int n) { n = n + 10; }
void add_ptr(int *n) { *n = *n + 10; }

int main(void) {
    int a = 1;
    add_copy(a);         /* changes only the copy in add_copy's frame */
    add_ptr(&a);         /* changes a itself */
    printf("a = %d\\n", a);
    return 0;
}`,
    expect: { out: "a = 11" },
  },
  {
    id: "array-pointer",
    title: "3. Arrays and pointer arithmetic",
    goal: "An array is elements side by side. p + 1 moves by sizeof(int) = 4 bytes, not by 1 byte.",
    code: `#include <stdio.h>

int main(void) {
    int nums[4] = {10, 20, 30, 40};
    int *p = nums;       /* same as &nums[0] */
    int sum = 0;
    for (int i = 0; i < 4; i++) {
        sum += *(p + i); /* address = nums + i * 4 */
    }
    printf("sum = %d\\n", sum);
    return 0;
}`,
    expect: { out: "sum = 100" },
  },
  {
    id: "string-null",
    title: "4. Strings and the 0 terminator",
    goal: "A C string is bytes ending with a 0 byte. strlen counts the bytes before the 0.",
    code: `#include <stdio.h>
#include <string.h>

int main(void) {
    char name[8] = "MIH";   /* 'M' 'I' 'H' 0, the rest is 0 too */
    name[3] = '!';          /* overwrite the terminator */
    name[4] = 0;            /* and put a new one after it */
    printf("%s has %d chars\\n", name, (int)strlen(name));
    return 0;
}`,
    expect: { out: "MIH! has 4 chars" },
  },
  {
    id: "struct-offsets",
    title: "5. Struct fields and offsets",
    goal: "Struct fields sit at fixed offsets. The compiler adds padding so each field is aligned.",
    code: `#include <stdio.h>

struct record {
    char tag;        /* offset 0, then 3 padding bytes */
    int  id;         /* offset 4 */
    short level;     /* offset 8 */
};

int main(void) {
    struct record r;
    r.tag = 'A';
    r.id = 0x1234;
    r.level = 7;
    printf("size = %d\\n", (int)sizeof(struct record));
    return 0;
}`,
    expect: { out: "size = 12" },
  },
  {
    id: "double-pointer",
    title: "6. Pointer to a pointer",
    goal: "pp holds the address of p, and p holds the address of value. **pp follows both arrows.",
    code: `#include <stdio.h>

int main(void) {
    int value = 5;
    int *p = &value;
    int **pp = &p;
    **pp = 9;            /* pp -> p -> value */
    printf("value = %d\\n", value);
    return 0;
}`,
    expect: { out: "value = 9" },
  },
  {
    id: "malloc-free",
    title: "7. malloc and free",
    goal: "malloc returns heap memory that lives until free. The pointer on the stack points into the heap.",
    code: `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *buf = malloc(3 * sizeof(int));
    if (buf == NULL) return 1;
    for (int i = 0; i < 3; i++) buf[i] = (i + 1) * 100;
    printf("buf[2] = %d\\n", buf[2]);
    free(buf);
    buf = NULL;          /* good habit: no dangling pointer */
    return 0;
}`,
    expect: { out: "buf[2] = 300", leaks: 0 },
  },
  {
    id: "leak",
    title: "8. A memory leak",
    goal: "The only pointer to a block is overwritten. Nobody can free the first block any more: a leak.",
    code: `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *note = malloc(16);
    note[0] = 'a';
    note = malloc(32);   /* the first block is lost */
    note[0] = 'b';
    free(note);
    return 0;
}`,
    expect: { leaks: 1 },
  },
  {
    id: "use-after-free",
    title: "9. Use after free (caught)",
    goal: "After free the block is gone, but the pointer still holds its address. Using it is a bug.",
    code: `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *counter = malloc(sizeof(int));
    *counter = 3;
    free(counter);
    *counter = 4;        /* the block was freed: bug */
    printf("%d\\n", *counter);
    return 0;
}`,
    expect: { error: "use-after-free" },
  },
  {
    id: "recursion",
    title: "10. Recursion: one frame per call",
    goal: "Each call gets its own frame with its own n, return address and saved EBP. Step to see the frames stack up.",
    code: `#include <stdio.h>

int fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}

int main(void) {
    int r = fact(4);
    printf("4! = %d\\n", r);
    return 0;
}`,
    expect: { out: "4! = 24" },
  },
  {
    id: "off-by-one",
    title: "11. Off by one (caught)",
    goal: "A loop that uses <= writes one element past the end of the array.",
    code: `#include <stdio.h>

int main(void) {
    int marks[3];
    for (int i = 0; i <= 3; i++) {  /* i = 3 is one too far */
        marks[i] = i;
    }
    return 0;
}`,
    expect: { error: "out-of-bounds" },
  },
  {
    id: "null-deref",
    title: "12. NULL pointer (caught)",
    goal: "A pointer set to NULL points nowhere. Reading through it is an access violation at address 0.",
    code: `#include <stdio.h>
#include <stddef.h>

int main(void) {
    int *config = NULL;
    int level = *config;   /* nothing at address 0 */
    printf("%d\\n", level);
    return 0;
}`,
    expect: { error: "null" },
  },
];
