import { describe, expect, it } from "vitest";
import { buildDocs, groupHits, search, snippet } from "../../src/lib/search";
import { getConcept } from "../../src/lib/graph";
import { LESSONS } from "../../src/lib/content";

describe("search", () => {
  it("indexes every kind of content", () => {
    const docs = buildDocs();
    const types = new Set(docs.map((d) => d.type));
    for (const t of ["lesson", "tool", "term", "api", "instruction", "concept"]) expect(types.has(t as never), t).toBe(true);
    expect(new Set(docs.map((d) => d.id)).size).toBe(docs.length);
    // lesson sections carry anchors
    expect(docs.some((d) => d.type === "lesson" && d.url.includes("?at="))).toBe(true);
    expect(docs.filter((d) => d.type === "lesson" && !d.heading).length).toBe(LESSONS.length);
  });

  it("EAX leads to a rich concept page", () => {
    const top = search("EAX")[0];
    expect(top.doc.url).toBe("#/concept/eax");
    const c = getConcept("eax")!;
    expect(c.lessons.length).toBeGreaterThan(0);
    expect(c.instructions.length + c.questions.length).toBeGreaterThan(0);
  });

  it("VirtualAlloc leads to its API page", () => {
    const hits = search("VirtualAlloc");
    expect(hits[0].doc.url).toBe("#/api/VirtualAlloc");
    expect(search("virtualalloc")[0].doc.url).toBe("#/api/VirtualAlloc");
  });

  it("RVA leads to the RVA concept and the RVA lesson", () => {
    const hits = search("RVA");
    expect(hits[0].doc.url).toBe("#/concept/rva");
    expect(hits.slice(0, 15).some((h) => h.doc.url.startsWith("#/lesson/rva-va-offsets"))).toBe(true);
  });

  it("Process Monitor leads to the Procmon tool guide", () => {
    const hits = search("Process Monitor");
    expect(hits.slice(0, 3).some((h) => h.doc.url === "#/tools/procmon")).toBe(true);
  });

  it("is fuzzy and prefix friendly, and groups results", () => {
    expect(search("VirtulAlloc").some((h) => h.doc.url === "#/api/VirtualAlloc")).toBe(true);
    expect(search("entro").some((h) => /entropy/i.test(h.doc.title + h.doc.heading))).toBe(true);
    const groups = groupHits(search("stack"), 5);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.every((g) => g.hits.length <= 5)).toBe(true);
    expect(search("   ")).toEqual([]);
  });

  it("builds highlighted snippets", () => {
    const parts = snippet("The relative virtual address (RVA) is an offset.", ["rva"]);
    expect(parts.some((p) => p.hit && p.text === "RVA")).toBe(true);
  });
});
