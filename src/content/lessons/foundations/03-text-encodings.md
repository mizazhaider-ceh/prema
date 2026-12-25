---
id: text-encodings
title: Text encodings, from ASCII to Base64
track: foundations
order: 3
minutes: 40
summary: Turn bytes into text and back with ASCII, UTF-8 and UTF-16LE, spot wide strings in a dump, and encode and decode Base64 by hand.
prereqs: bits-bytes-hex
concepts: ascii, unicode, utf-8, utf-16le, base64, null-terminator, strings
tools: hxd, strings
labs: lab-hex-ascii, lab-strings
---

## In short

- An **encoding** is an agreed table that maps characters to bytes.
- **ASCII** uses 7 bits per character (values 0 to 127). One byte holds one character.
- **Unicode** gives every character in every script a number called a **code point**, written like `U+0041`.
- **UTF-8** stores code points in 1 to 4 bytes. **UTF-16LE** (Windows "wide" strings) uses 2 bytes for most characters.
- **Base64** turns any bytes into 64 safe text characters. Every 3 bytes become 4 characters.

## What it is

:::beginner
A computer only stores numbers. To store a letter, people agreed on a table: "the letter A is the number 65". Everyone uses the same table, so text written on one computer reads the same on another.

That table is an **encoding**. There are several, so the same bytes can show different text if you pick the wrong table.
:::

:::intermediate
The main encodings you meet in analysis:

| Encoding | Bytes per character | Where you see it |
|---|---|---|
| ASCII | 1 (only 7 bits used) | English strings in old and new programs |
| Code pages (Windows-1252 and others) | 1 | old Windows "ANSI" text |
| UTF-8 | 1 to 4 | web pages, Linux, JSON, most config files |
| UTF-16LE | 2 or 4 | Windows internals, "W" API functions, .NET strings |
| Base64 | not a character set, a binary-to-text scheme | email attachments, encoded scripts, embedded config |
:::

:::advanced
Keep two ideas apart:

- A **character set** says which characters exist and what number each one gets (Unicode code points).
- An **encoding** says how those numbers become bytes (UTF-8, UTF-16LE, UTF-32).

ASCII is both at once: 128 characters, each stored as its number in one byte. Base64 is different again. It does not encode characters at all. It encodes **arbitrary bytes** as text.
:::

::diagram[encodings]

## Why it exists

:::beginner
ASCII was made in the 1960s for English and for teleprinters. It had letters, digits, punctuation and some special control codes for the machines.

It had no room for `é`, `ß`, `ç` or Japanese `おはよう`. Each country made its own one-byte table, and they clashed. Text sent from one country to another came out as nonsense. The internet made this problem huge. Unicode was the fix: one number for every character in the world.
:::

:::intermediate
Base64 exists for a different problem. Many old systems (email, some protocols) only carried plain text safely. Raw bytes such as `00` or `FF` could be changed or dropped on the way.

Base64 maps every 6 bits to one of 64 characters that survive any text channel: `A` to `Z`, `a` to `z`, `0` to `9`, `+` and `/`. The `=` sign is used for padding.
:::

:::advanced
UTF-8 was designed with clever goals:

- Every ASCII file is already valid UTF-8, byte for byte.
- No multi-byte character contains a byte below `0x80`, so a `00` byte or a `/` in UTF-8 is always that real character. C string functions keep working.
- From any byte you can tell if it starts a character or continues one, so a reader can resync after damage.

Windows chose a 16-bit encoding (first UCS-2, later UTF-16) in the early 1990s, before UTF-8 was common. That is why Windows internals are UTF-16LE today.
:::

## How it works

### ASCII

:::beginner
Important ASCII values to know by heart:

| Character | Decimal | Hex |
|---|---|---|
| space | 32 | `0x20` |
| `0` | 48 | `0x30` |
| `9` | 57 | `0x39` |
| `A` | 65 | `0x41` |
| `Z` | 90 | `0x5A` |
| `a` | 97 | `0x61` |
| `z` | 122 | `0x7A` |

So `MIH` is `4D 49 48`. On Linux, `man ascii` prints the full table.
:::

:::intermediate
The ASCII table has a neat layout:

- `0x00` to `0x1F` and `0x7F` are **control characters**. They do not print.
- `0x20` to `0x7E` are **printable**: space, punctuation, digits, letters.
- A lowercase letter is its uppercase letter plus `0x20`. `A` is `0x41`, `a` is `0x61`.
- A digit character is its value plus `0x30`. The character `7` is `0x37`.

Control characters you will see often:

| Hex | Name | Meaning |
|---|---|---|
| `00` | NUL | end of a C string |
| `09` | TAB | tab |
| `0A` | LF | line feed (new line on Linux) |
| `0D` | CR | carriage return (Windows lines end `0D 0A`) |
| `1B` | ESC | escape (terminal colour codes) |
| `7F` | DEL | delete |
:::

:::advanced
ASCII uses only 7 bits, so the top bit of the byte is free. Old systems used values `0x80` to `0xFF` for local letters, and every region did it differently:

- In Windows-1252, `0xE9` is `é`.
- In other code pages, `0xE9` is a different letter entirely.

When text is decoded with the wrong table you get **mojibake**. A classic one: the UTF-8 bytes for `é` (`C3 A9`) read as Windows-1252 show `Ã©`. If you see `Ã` followed by another symbol in a string dump, the data is probably UTF-8 being read the wrong way.
:::

### Unicode code points

:::beginner
Unicode is a giant list. Every character gets a number. The number is written `U+` and hex.

- `A` is `U+0041`. The same value as ASCII.
- `é` is `U+00E9`.
- `♥` is `U+2665`.
- `お` is `U+304A`.

The code point is the **number**. It says nothing yet about bytes. That is the job of UTF-8 or UTF-16.
:::

:::intermediate
Facts:

- Code points go from `U+0000` to `U+10FFFF`. That is over 1.1 million slots.
- The first 128 code points are exactly ASCII. This is how Unicode "keeps" ASCII.
- The first 65,536 code points (`U+0000` to `U+FFFF`) are the **Basic Multilingual Plane**. Most text in daily use lives there.
- Emoji and rare scripts live above `U+FFFF`, for example the grinning face emoji is `U+1F600`.
:::

:::advanced
One visible character can be several code points. `é` can be the single code point `U+00E9`, or `e` (`U+0065`) followed by a combining accent (`U+0301`). They look the same and compare as different strings unless normalised. Attackers use look-alike characters (Cyrillic `а` `U+0430` versus Latin `a` `U+0061`) in domain names and file names. This is called a **homoglyph** trick.
:::

### UTF-8: variable length

:::beginner
UTF-8 uses fewer bytes for small numbers and more bytes for big ones.

- English letters: 1 byte, exactly like ASCII.
- Most European letters: 2 bytes.
- Most Asian characters and symbols: 3 bytes.
- Emoji and rare scripts: 4 bytes.
:::

:::intermediate
The byte patterns (the `x` bits hold the code point):

| Code point range | Bytes | Pattern |
|---|---|---|
| `U+0000` to `U+007F` | 1 | `0xxxxxxx` |
| `U+0080` to `U+07FF` | 2 | `110xxxxx 10xxxxxx` |
| `U+0800` to `U+FFFF` | 3 | `1110xxxx 10xxxxxx 10xxxxxx` |
| `U+10000` to `U+10FFFF` | 4 | `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx` |

Worked example, `♥` = `U+2665`:

```text
0x2665 in binary (16 bits):  0010 0110 0110 0101
3-byte pattern needs 4 + 6 + 6 bits:
   0010 | 011001 | 100101
1110 0010 = E2
10 011001 = 99
10 100101 = A5
UTF-8 bytes: E2 99 A5
```

More results: `é` is `C3 A9`, `€` is `E2 82 AC`, and `U+1F600` (an emoji) is `F0 9F 98 80`.
:::

:::advanced
Reading rules from the first byte:

- `0x00` to `0x7F`: a whole character.
- `0xC2` to `0xDF`: start of 2 bytes. `0xE0` to `0xEF`: start of 3. `0xF0` to `0xF4`: start of 4.
- `0x80` to `0xBF`: a continuation byte. It can never start a character.

Some files begin with the UTF-8 **byte order mark** `EF BB BF`. It is optional and often appears in files saved by Windows tools. UTF-8 is used by about 98 percent of web pages today.
:::

### UTF-16LE: Windows wide strings

:::beginner
Windows stores most text with **2 bytes per character**. For English text, the second byte is just `00`.

The word `calc` in UTF-16LE:

```hex
63 00 61 00 6C 00 63 00
```

In a hex editor the text column shows `c.a.l.c.`, with a dot between letters. That dot pattern is the easiest way to spot a wide string.
:::

:::intermediate
Where you see UTF-16LE on Windows:

- API functions come in two forms. `MessageBoxA` takes ASCII or ANSI text. `MessageBoxW` takes wide (UTF-16LE) text. Inside Windows, the `A` version converts and calls the `W` version.
- In C, `wchar_t` is 2 bytes on Windows and `L"text"` makes a wide string.
- A wide string ends with **two** zero bytes: `00 00`.
- Registry values, file paths and .NET strings are UTF-16LE.

"LE" means little-endian: the low byte comes first, so `A` (`0x0041`) is stored `41 00`. A UTF-16LE file may start with the BOM `FF FE`. A big-endian UTF-16 file starts with `FE FF`.
:::

:::advanced
Characters above `U+FFFF` need **surrogate pairs**: two 16-bit units. `U+1F600` becomes `D83D DE00`, stored as `3D D8 00 DE`.

The Windows kernel often uses a counted string instead of a terminated one:

```c
typedef struct _UNICODE_STRING {
    USHORT Length;          /* bytes used, without terminator */
    USHORT MaximumLength;   /* bytes allocated */
    PWSTR  Buffer;          /* pointer to UTF-16LE text */
} UNICODE_STRING;
```

`Length` counts **bytes**, not characters. `L"calc"` has `Length = 8`. On 32-bit Windows the struct is 8 bytes: two WORDs then a 4-byte pointer.
:::

::widget[encoding-lab]

::diagram[endianness]

### Null terminators

:::beginner
How does a program know where a string ends? In C, it puts a zero byte (`00`) after the last character. That byte is the **null terminator**.

`"Hi"` is stored as `48 69 00`. Three bytes for two letters.
:::

:::intermediate
- An ASCII or UTF-8 C string ends with one `00`.
- A UTF-16LE string ends with `00 00`.
- Functions like `strlen` count bytes until the first `00`. If the terminator is missing, they keep reading past the end. That is a classic memory bug.
:::

:::advanced
Not every format uses terminators. Some store a length first (Pascal strings, .NET metadata strings, `UNICODE_STRING`). Malware may build strings one character at a time on the stack, with no terminator in the file at all. Those **stack strings** never appear in a plain strings scan. You will see them in the disassembly as a row of `mov byte ptr [ebp-x], 'c'` instructions.
:::

### Base64

:::beginner
Base64 takes bytes and writes them using only 64 safe characters. The result is about one third longer than the input.

`MIH` becomes `TUlI`. `Hi` becomes `SGk=`. The `=` at the end is padding.
:::

:::intermediate
The steps for encoding:

1. Take 3 bytes (24 bits).
2. Split them into four groups of 6 bits.
3. Each 6-bit value (0 to 63) picks a character from this alphabet:

| Values | Characters |
|---|---|
| 0 to 25 | `A` to `Z` |
| 26 to 51 | `a` to `z` |
| 52 to 61 | `0` to `9` |
| 62 | `+` |
| 63 | `/` |

Worked example, `Man`:

```text
M = 0x4D = 01001101
a = 0x61 = 01100001
n = 0x6E = 01101110
24 bits:   010011 010110 000101 101110
values:      19     22      5     46
chars:        T      W      F      u     -> "TWFu"
```

Padding: if the last group has only 1 or 2 bytes, fill with zero bits and add `=`.

- `Ma` encodes to `TWE=`
- `M` encodes to `TQ==`

Output length is always `4 x ceil(n / 3)` characters.
:::

:::advanced
Decoding by hand, `SGk=`:

```text
S = 18 = 010010
G =  6 = 000110
k = 36 = 100100
=  padding: only 2 bytes of output
bits: 010010 000110 100100 -> 01001000 01101001 (00 dropped)
bytes: 0x48 0x69 -> "Hi"
```

Signs that text is Base64:

- Only the 64 characters, maybe ending in `=` or `==`.
- Length is a multiple of 4.
- No spaces (or line breaks every 64 or 76 characters).

Variants exist. **Base64url** uses `-` and `_` instead of `+` and `/`. Malware sometimes uses a **custom alphabet**: the same algorithm with a shuffled table. A 64-character string constant in a binary is a strong hint of that.

PowerShell `-EncodedCommand` takes Base64 of **UTF-16LE** text. So the harmless command `dir` becomes `ZABpAHIA`. Notice the many `A` characters: they come from the `00` bytes of the wide encoding. Base64 that is full of `A` in every other position often hides UTF-16LE text.
:::

:::warn Base64 is not encryption
Base64 has no key. Anyone can decode it. Malware uses it to hide strings from a quick look, not to protect them.
:::

## In memory and in the CPU

:::beginner
In memory, a string is just a row of bytes, one after another, then a zero. The CPU does not know it is text. It only moves and compares bytes.
:::

:::intermediate
Two strings in memory, side by side:

```hex
00403000  48 65 6C 6C 6F 00 48 00 65 00 6C 00 6C 00 6F 00  Hello.H.e.l.l.o.
00403010  00 00                                            ..
```

- At `0x00403000`: ASCII `Hello` with one `00`.
- At `0x00403006`: UTF-16LE `Hello` with `00 00` at the end.
:::

:::advanced
The CPU can walk a string byte by byte. This loop counts characters until it finds the `00`, which is what `strlen` does:

```asm-run
; count the length of an ASCII string
lea esi, [msg]
xor ecx, ecx
next:
mov al, byte ptr [esi+ecx]
cmp al, 0
je done
inc ecx
jmp next
done:
hlt
section .data
msg db "MIH{len}", 0
```

At the end `ECX` holds 8, the number of characters before the terminator.
:::

## In code and in assembly

:::beginner
In C, a narrow string and a wide string look almost the same in source code:

```c
char    *a = "notes";     /* 6 bytes: n o t e s 00 */
wchar_t *w = L"notes";    /* 12 bytes on Windows */
```
:::

:::intermediate
In a disassembler, string references look like this:

```asm
push offset aNotes        ; "notes"
call ds:MessageBoxA

push offset aNotes_0      ; L"notes"
call ds:MessageBoxW
```

IDA and Ghidra detect strings and give them names. They mark wide strings with an `L` or a `u` prefix.
:::

:::advanced
API names tell you the encoding a program uses: `CreateFileW`, `RegOpenKeyExW` and `lstrcmpiW` mean UTF-16LE strings. Calls to `MultiByteToWideChar` and `WideCharToMultiByte` show conversion between UTF-8 or ANSI and UTF-16. When a program also imports `CryptStringToBinaryA` or contains the 64-character alphabet, expect Base64 decoding.
:::

## How to observe it

:::beginner
- In HxD, look at the text column. Readable words are ASCII. Words with dots between letters are UTF-16LE.
- HxD can show the text column in other encodings in its settings.
:::

:::intermediate
Command-line string extraction:

| Command | What it finds |
|---|---|
| `strings file` (GNU) | ASCII strings of 4 or more characters, by default |
| `strings -e l file` (GNU) | UTF-16LE strings |
| `strings file` (Sysinternals, Windows) | both ASCII and Unicode by default |
| `strings -n 8 file` | only strings of 8 or more characters |

Decode Base64 safely:

```text
echo "TUlIe2hleH0=" | base64 -d          # Linux, prints MIH{hex}
certutil -decode in.b64 out.bin          # Windows
```
:::

:::advanced
Why does GNU `strings` miss UTF-16LE by default? It looks for runs of printable **single bytes**. In `c.a.l.c.` every second byte is `00`, which is not printable, so each run is only one character long and gets thrown away. Always run a second pass with `-e l`, or use a tool that searches both encodings at once.
:::

::widget[string-analyzer]

## Interpreting what you see

:::beginner
- `c.a.l.c.` in the text column: a wide string.
- Text ending in `=` or `==` with only letters, digits, `+` and `/`: probably Base64.
- `Ã©` and similar odd pairs: UTF-8 shown with the wrong table.
:::

:::intermediate
A small worked case. A strings scan of `notes_sync.exe` shows:

```text
bm90ZXMuZXhhbXBsZQ==
```

Length 20, a multiple of 4. It ends with `==`. Decoding gives `notes.example`. That looks like a host name, so you record it as a possible network indicator.
:::

:::advanced
Do not stop after one decode. Layers are common:

- Base64 of UTF-16LE text (PowerShell).
- Base64 of XOR-encoded bytes. The decode gives random-looking bytes, which means another layer.
- Base64 of a compressed blob. The decode starts with `1F 8B` (gzip) or `78 9C` (zlib).

Check the first bytes after each layer against known magic bytes. The output of one decode is the input of the next question.
:::

## Common mistakes

:::mistake Unicode is an encoding
Unicode is the list of code points. UTF-8 and UTF-16 are encodings of that list into bytes.
:::

:::mistake Base64 protects data
It is reversible by anyone. It hides strings from a casual look only.
:::

- Counting characters as bytes. `é` is 1 character but 2 bytes in UTF-8.
- Forgetting the second terminator byte of a wide string.
- Running only the default `strings` scan and missing every UTF-16LE string.
- Decoding Base64 and stopping when the output looks like noise.

## How it connects

- **Endianness** explains why `A` in UTF-16LE is `41 00` and not `00 41`.
- **Arrays and strings** in the memory track show how C stores and copies these bytes.
- **Strings analysis** in the static track builds on this lesson.
- **Bitwise operations** show the XOR layer that often hides behind Base64.

## You should now be able to

- Convert characters to ASCII hex and back from memory for the common ranges.
- Explain the difference between a code point and its UTF-8 or UTF-16LE bytes.
- Encode a code point into UTF-8 by hand using the byte patterns.
- Spot a UTF-16LE string in a hex dump and explain why default `strings` misses it.
- Encode 3 bytes into 4 Base64 characters and decode Base64 by hand, including padding.
- Recognise Base64 of UTF-16LE text, as used by PowerShell encoded commands.
- Say where a C string ends and what happens when its terminator is missing.
