import { describe, expect, it } from "vitest";
import { parseHash } from "../../src/app/router";
import { resolve } from "../../src/app/routes";
import { execFileSync } from "node:child_process";

describe("hash router", () => {
  it("parses paths and queries", () => {
    expect(parseHash("#/lesson/registers?at=what-it-is")).toMatchObject({ path: "/lesson/registers", parts: ["lesson", "registers"] });
    expect(parseHash("#/lesson/registers?at=what-it-is").query.get("at")).toBe("what-it-is");
    expect(parseHash("").path).toBe("/");
    expect(parseHash("#lesson//x/").parts).toEqual(["lesson", "x"]);
    expect(parseHash("#/search?q=Process%20Monitor").query.get("q")).toBe("Process Monitor");
    expect(parseHash("#/api/%E0%A4%A").parts[1]).toBe("%E0%A4%A");
  });
  it("puts the curriculum sidebar on lesson and track pages only", () => {
    expect(resolve(parseHash("#/lesson/registers")).sidebar?.trackId).toBe("assembly");
    expect(resolve(parseHash("#/track/static")).sidebar?.trackId).toBe("static");
    expect(resolve(parseHash("#/tools")).sidebar).toBeUndefined();
  });
});

describe("content validator", () => {
  it("passes on the current content", () => {
    const out = execFileSync(process.execPath, ["scripts/validate-content.mjs", "--quiet"], { encoding: "utf8" });
    expect(out).toMatch(/OK: no errors/);
  });
});
