import { describe, expect, it } from "vitest";
import { collectDirectives, collectToc, filterLevel, listItems, parseConfig, parseFenceInfo, parseLesson, sectionize, slugify, stripInline } from "../../src/lib/markdown";
import { parseFrontMatter, parseList } from "../../src/lib/frontmatter";

const DOC = `## In short

- one
- two

## What it is

Shared text.

:::beginner
Plain words.

:::tip A tip inside
Body of the tip.
:::
:::

:::intermediate
### Real values
::widget[address-converter]{sample=trainer01, mode=rva}
:::

:::advanced
\`\`\`asm-run title="Trace it"
mov eax, 5
\`\`\`
:::

::diagram[offset-rva-va]

## What it is

Duplicate heading.

## You should now be able to

- Convert an RVA to a file offset
- Read the section table
  across two lines
`;

describe("markdown pre-pass", () => {
  const doc = parseLesson(DOC);

  it("parses without issues", () => {
    expect(doc.issues).toEqual([]);
  });

  it("builds level blocks with callouts inside them", () => {
    const levels = doc.blocks.filter((b) => b.type === "level");
    expect(levels.map((l) => l.type === "level" && l.level)).toEqual(["beginner", "intermediate", "advanced"]);
    const beg = levels[0];
    if (beg.type !== "level") throw new Error();
    const callout = beg.children.find((b) => b.type === "callout");
    expect(callout).toMatchObject({ type: "callout", kind: "tip", title: "A tip inside" });
  });

  it("reads widget config, diagram ids and fence titles", () => {
    const d = collectDirectives(doc.blocks);
    expect(d.widgets).toEqual(["address-converter"]);
    expect(d.diagrams).toEqual(["offset-rva-va"]);
    const adv = doc.blocks.find((b) => b.type === "level" && b.level === "advanced");
    if (!adv || adv.type !== "level") throw new Error();
    expect(adv.children[0]).toMatchObject({ type: "code", lang: "asm-run", title: "Trace it", code: "mov eax, 5" });
    const inter = doc.blocks.find((b) => b.type === "level" && b.level === "intermediate");
    if (!inter || inter.type !== "level") throw new Error();
    expect(inter.children.find((b) => b.type === "widget")).toMatchObject({ config: { sample: "trainer01", mode: "rva" } });
  });

  it("gives unique heading anchors", () => {
    const ids = collectToc(doc.blocks).map((t) => t.id);
    expect(ids).toContain("what-it-is");
    expect(ids).toContain("what-it-is-2");
    expect(new Set(ids).size).toBe(ids.length);
    expect(collectToc(doc.blocks).find((t) => t.id === "real-values")?.level).toBe("intermediate");
  });

  it("splits sections and reads objectives", () => {
    const secs = sectionize(doc.blocks);
    expect(secs.map((s) => s.heading?.text)).toEqual(["In short", "What it is", "What it is", "You should now be able to"]);
    expect(listItems(secs[3].blocks)).toEqual(["Convert an RVA to a file offset", "Read the section table across two lines"]);
  });

  it("filters other levels", () => {
    const kept = filterLevel(doc.blocks, "beginner");
    expect(kept.some((b) => b.type === "level" && b.level === "advanced")).toBe(false);
    expect(filterLevel(doc.blocks, "all")).toBe(doc.blocks);
  });

  it("reports nesting and balance problems", () => {
    expect(parseLesson(":::beginner\n:::advanced\nx\n:::\n:::").issues.some((i) => /inside another level/.test(i.message))).toBe(true);
    expect(parseLesson(":::tip\nx").issues.some((i) => /not closed/.test(i.message))).toBe(true);
    expect(parseLesson("x\n:::").issues.some((i) => /never opened/.test(i.message))).toBe(true);
    expect(parseLesson(":::beginner\n:::tip\n:::warn\nx\n:::\n:::\n:::").issues.some((i) => /more than 2/.test(i.message))).toBe(true);
    expect(parseLesson("```c\nint x;").issues.some((i) => /fence/.test(i.message))).toBe(true);
  });

  it("does not treat ::: inside a code fence as a block", () => {
    const d = parseLesson("```text\n:::beginner\n```\n");
    expect(d.issues).toEqual([]);
    expect(d.blocks[0]).toMatchObject({ type: "code", code: ":::beginner" });
  });

  it("has small helpers that behave", () => {
    expect(slugify("In memory and in the `CPU`")).toBe("in-memory-and-in-the-cpu");
    expect(parseConfig("a=1, b='two', flag")).toEqual({ a: "1", b: "two", flag: "true" });
    expect(parseFenceInfo('c-run title="Heap"')).toEqual({ lang: "c-run", title: "Heap" });
    expect(stripInline("**bold** and `code` and [link](#/x)")).toBe("bold and code and link");
  });
});

describe("front matter", () => {
  it("reads key: value pairs and the body", () => {
    const fm = parseFrontMatter("---\nid: pe-sections\ntitle: \"Sections: and permissions\"\nprereqs: a, b ,c\n---\n\n## In short\n");
    expect(fm.data.id).toBe("pe-sections");
    expect(fm.data.title).toBe("Sections: and permissions");
    expect(parseList(fm.data.prereqs)).toEqual(["a", "b", "c"]);
    expect(fm.body.trim()).toBe("## In short");
  });
  it("handles CRLF, BOM, lists in brackets and missing front matter", () => {
    expect(parseFrontMatter("\uFEFF---\r\nid: x\r\n---\r\nbody").data.id).toBe("x");
    expect(parseList("[a, 'b']")).toEqual(["a", "b"]);
    expect(parseList(undefined)).toEqual([]);
    expect(parseFrontMatter("no front matter").data).toEqual({});
  });
});
