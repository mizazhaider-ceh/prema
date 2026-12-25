/** Tiny front matter parser: `---` block at the top with `key: value` lines. */
export interface FrontMatter {
  data: Record<string, string>;
  body: string;
}

export function parseFrontMatter(src: string): FrontMatter {
  const text = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.startsWith("---\n")) return { data: {}, body: text };
  const end = text.indexOf("\n---", 4);
  if (end < 0) return { data: {}, body: text };
  const head = text.slice(4, end);
  let rest = text.slice(end + 4);
  if (rest.startsWith("\n")) rest = rest.slice(1);
  const data: Record<string, string> = {};
  for (const line of head.split("\n")) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s?(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"') && v.length > 1) || (v.startsWith("'") && v.endsWith("'") && v.length > 1)) v = v.slice(1, -1);
    data[m[1]] = v;
  }
  return { data, body: rest };
}

/** Comma list: "a, b ,c" -> ["a","b","c"]; also accepts [a, b]. */
export function parseList(v: string | undefined): string[] {
  if (!v) return [];
  const s = v.trim().replace(/^\[/, "").replace(/\]$/, "");
  return s.split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
}
