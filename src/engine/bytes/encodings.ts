/** Helpers for the encoding lab: text to bytes, base64, XOR, hex input parsing. */

export type TextEncodingName = 'ascii' | 'utf-8' | 'utf-16le' | 'utf-16be';

export interface TextToBytesResult {
  bytes: Uint8Array;
  /** Characters that could not be represented (ASCII only: code points above 0x7F become '?'). */
  replaced: number;
}

/** Encodes text. ASCII replaces anything above 0x7F with '?' (0x3F) and counts it. */
export function textToBytes(text: string, encoding: TextEncodingName): TextToBytesResult {
  switch (encoding) {
    case 'ascii': {
      const out: number[] = [];
      let replaced = 0;
      for (const ch of text) {
        const cp = ch.codePointAt(0) ?? 0x3f;
        if (cp <= 0x7f) out.push(cp);
        else { out.push(0x3f); replaced++; }
      }
      return { bytes: Uint8Array.from(out), replaced };
    }
    case 'utf-8':
      return { bytes: utf8Encode(text), replaced: 0 };
    case 'utf-16le':
    case 'utf-16be': {
      const out = new Uint8Array(text.length * 2);
      const le = encoding === 'utf-16le';
      for (let i = 0; i < text.length; i++) {
        const u = text.charCodeAt(i);
        out[i * 2 + (le ? 0 : 1)] = u & 0xff;
        out[i * 2 + (le ? 1 : 0)] = u >>> 8;
      }
      return { bytes: out, replaced: 0 };
    }
  }
}

/** Own UTF-8 encoder (lone surrogates become U+FFFD, like TextEncoder). */
export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      } else cp = 0xfffd;
    } else if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return Uint8Array.from(out);
}

/** Decodes bytes as text. Uses TextDecoder when available (non-fatal, U+FFFD for bad bytes). */
export function bytesToText(bytes: Uint8Array, encoding: TextEncodingName): string {
  if (encoding === 'ascii') {
    let s = '';
    for (const b of bytes) s += b < 0x80 ? String.fromCharCode(b) : '\ufffd';
    return s;
  }
  if (encoding === 'utf-16le' || encoding === 'utf-16be') {
    let s = '';
    const le = encoding === 'utf-16le';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      s += String.fromCharCode(le ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
    }
    return s;
  }
  return new TextDecoder('utf-8').decode(bytes);
}

// ---------------------------------------------------------------- base64 (RFC 4648, own implementation)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_REV = new Int16Array(256).fill(-1);
for (let i = 0; i < 64; i++) B64_REV[B64.charCodeAt(i)] = i;
B64_REV['-'.charCodeAt(0)] = 62; // accept base64url too
B64_REV['_'.charCodeAt(0)] = 63;

export function base64Encode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[n >> 18] + B64[(n >> 12) & 63] + '==';
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}

export interface Base64DecodeResult {
  bytes: Uint8Array;
  /** null when the input was clean base64; otherwise a short explanation. */
  error: string | null;
}

/**
 * Decodes base64 (standard or URL-safe). Whitespace is ignored. Padding is optional.
 * Invalid characters stop decoding and are reported in `error`.
 */
export function base64Decode(text: string): Base64DecodeResult {
  const clean = text.replace(/[\s]/g, '');
  const body = clean.replace(/=+$/, '');
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body.charCodeAt(i);
    const v = c < 256 ? B64_REV[c] : -1;
    if (v < 0) {
      return { bytes: Uint8Array.from(out), error: `invalid base64 character '${body[i]}' at position ${i}` };
    }
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  let error: string | null = null;
  if (body.length % 4 === 1) error = 'input length is not valid base64 (one character too many)';
  return { bytes: Uint8Array.from(out), error };
}

// ---------------------------------------------------------------- XOR
/** XOR with a single byte key (0..255) or a repeating multi-byte key. */
export function xorBytes(data: Uint8Array, key: number | Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  if (typeof key === 'number') {
    const k = key & 0xff;
    for (let i = 0; i < data.length; i++) out[i] = data[i] ^ k;
    return out;
  }
  if (key.length === 0) { out.set(data); return out; }
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ key[i % key.length];
  return out;
}

/** Single-byte XOR, the classic lab case. */
export function xorSingleByte(data: Uint8Array, key: number): Uint8Array {
  return xorBytes(data, key);
}

export interface XorCandidate {
  key: number;
  /** Share of output bytes that are printable ASCII or common whitespace (0..1). */
  printable: number;
  /** Text-likeness score used for ranking (spaces and letters count most). */
  score: number;
  preview: string;
}

/** Tries all 256 single-byte keys and ranks them by how much the output looks like text (teaching aid). */
export function xorBruteForce(data: Uint8Array, top = 5, previewLength = 48): XorCandidate[] {
  const res: XorCandidate[] = [];
  const n = data.length || 1;
  for (let k = 0; k < 256; k++) {
    let good = 0;
    let score = 0;
    for (let i = 0; i < data.length; i++) {
      const b = data[i] ^ k;
      if ((b >= 0x20 && b <= 0x7e) || b === 9 || b === 10 || b === 13) good++;
      if (b === 0x20) score += 3;
      else if ((b >= 0x61 && b <= 0x7a) || (b >= 0x41 && b <= 0x5a)) score += 2;
      else if (b >= 0x30 && b <= 0x39) score += 1;
      else if (b > 0x20 && b < 0x7f) score += 0.25;
      else if (b !== 9 && b !== 10 && b !== 13) score -= 5;
    }
    const pv = xorBytes(data.subarray(0, previewLength), k);
    res.push({
      key: k,
      printable: data.length ? good / data.length : 0,
      score: score / n,
      preview: Array.from(pv, (b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.')).join(''),
    });
  }
  res.sort((a, b) => b.score - a.score || a.key - b.key);
  return res.slice(0, top);
}

// ---------------------------------------------------------------- hex input
export interface HexParseResult {
  bytes: Uint8Array;
  /** null when all input was understood. */
  error: string | null;
}

/**
 * Parses user hex like "4D 5A 90 00", "4d5a9000", "0x4d,0x5a", "\x4d\x5a" or "4d:5a".
 * Separators: whitespace, commas, colons, hyphens. Prefixes 0x and \x are allowed per byte.
 */
export function parseHexInput(input: string): HexParseResult {
  const tokens = input
    .trim()
    .replace(/\\x/gi, ' ')
    .split(/[\s,:;-]+/)
    .filter((t) => t.length > 0);
  const out: number[] = [];
  for (const raw of tokens) {
    const t = raw.replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]*$/.test(t)) return { bytes: Uint8Array.from(out), error: `'${raw}' is not hex` };
    if (t.length === 0) continue;
    if (t.length % 2 === 1) {
      if (tokens.length === 1 || t.length > 2) {
        return { bytes: Uint8Array.from(out), error: `'${raw}' has an odd number of hex digits` };
      }
      out.push(parseInt(t, 16)); // single digit token like "A" means 0x0A when separated
      continue;
    }
    for (let i = 0; i < t.length; i += 2) out.push(parseInt(t.slice(i, i + 2), 16));
  }
  return { bytes: Uint8Array.from(out), error: null };
}
