import { describe, expect, it } from "vitest";
import { checkAnswer, checkInput, correctIndexes, normalizeHex, scorePercent, shuffle } from "../../src/lib/quiz";
import { QUESTIONS } from "../../src/lib/content";

describe("quiz checks", () => {
  it("hex: case, 0x, h suffix, leading zeros and spaces do not matter", () => {
    for (const v of ["0x112233FF", "112233ff", "0X112233FF", " 0x 1122 33ff ", "112233FFh"]) expect(checkInput(v, ["0x112233FF"], "hex")).toBe(true);
    expect(checkInput("0x0000001F", ["0x1F"], "hex")).toBe(true);
    expect(checkInput("0", ["0x00"], "hex")).toBe(true);
    expect(checkInput("0x1E", ["0x1F"], "hex")).toBe(false);
    expect(checkInput("0xZZ", ["0x1F"], "hex")).toBe(false);
    expect(checkInput("", ["0x1F"], "hex")).toBe(false);
    expect(normalizeHex("00ff")).toBe("ff");
  });
  it("number: decimal, signs, separators and hex input", () => {
    expect(checkInput("4096", ["4096"], "number")).toBe(true);
    expect(checkInput("4,096", ["4096"], "number")).toBe(true);
    expect(checkInput("0x1000", ["4096"], "number")).toBe(true);
    expect(checkInput("-16", ["-16"], "number")).toBe(true);
    expect(checkInput("16", ["-16"], "number")).toBe(false);
    expect(checkInput("abc", ["1"], "number")).toBe(false);
  });
  it("text: trimmed and case-insensitive", () => {
    expect(checkInput("  Little Endian ", ["little endian"], "text")).toBe(true);
    expect(checkInput("little  endian", ["little endian"], "text")).toBe(true);
    expect(checkInput("big endian", ["little endian"], "text")).toBe(false);
  });
  it("mcq and multi", () => {
    expect(checkAnswer({ type: "mcq", answer: 2 }, 2)).toBe(true);
    expect(checkAnswer({ type: "mcq", answer: 2 }, 1)).toBe(false);
    expect(checkAnswer({ type: "mcq", answer: 2 }, [2])).toBe(false);
    expect(checkAnswer({ type: "multi", answer: [0, 2] }, [2, 0])).toBe(true);
    expect(checkAnswer({ type: "multi", answer: [0, 2] }, [0])).toBe(false);
    expect(checkAnswer({ type: "multi", answer: [0, 2] }, [0, 1, 2])).toBe(false);
    expect(correctIndexes({ type: "multi", answer: [1, 3] })).toEqual([1, 3]);
    expect(checkAnswer({ type: "input", accept: ["0x10"], format: "hex" }, "10")).toBe(true);
  });
  it("scores and shuffles deterministically", () => {
    expect(scorePercent(2, 3)).toBe(67);
    expect(scorePercent(0, 0)).toBe(0);
    const a = shuffle([1, 2, 3, 4, 5, 6], 42);
    expect(shuffle([1, 2, 3, 4, 5, 6], 42)).toEqual(a);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("every real question accepts its own answer", () => {
    for (const q of QUESTIONS) {
      if (q.type === "input") expect(checkAnswer(q, q.accept![0]), q.id).toBe(true);
      else if (q.type === "mcq") expect(checkAnswer(q, q.answer as number), q.id).toBe(true);
      else expect(checkAnswer(q, q.answer as number[]), q.id).toBe(true);
    }
  });
});
