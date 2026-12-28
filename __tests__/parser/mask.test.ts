import { describe, it, expect } from "vitest";
import { maskCode, maskCodeAndLinks, maskCodeBlocks } from "../../src/parser/mask.js";

describe("maskCodeBlocks", () => {
  it("hides fenced code and keeps the length and line breaks", () => {
    const text = "Before\r\n```bash\r\n# comment\r\n```\r\nAfter\n";
    const masked = maskCodeBlocks(text);
    expect(masked).toHaveLength(text.length);
    expect(masked.split("\n")).toHaveLength(text.split("\n").length);
    expect(masked).not.toContain("comment");
    expect(masked).toContain("Before");
    expect(masked).toContain("After");
  });

  it("hides tilde fences and fences inside lists and quotes", () => {
    expect(maskCodeBlocks("~~~\n# a\n~~~\n")).not.toContain("a");
    expect(maskCodeBlocks("1. Run:\n\n   ```\n   # a\n   ```\n")).not.toContain("a");
    expect(maskCodeBlocks("> ```\n> # a\n> ```\n")).not.toContain("a");
  });

  it("closes only on a matching fence", () => {
    const masked = maskCodeBlocks("````\n```\n# a\n```\n````\n# Real\n");
    expect(masked).not.toContain("# a");
    expect(masked).toContain("# Real");
  });

  it("hides everything after a fence that is never closed", () => {
    expect(maskCodeBlocks("```\n# a\n")).not.toContain("a");
  });

  it("doesn't treat inline code as a fence", () => {
    expect(maskCodeBlocks("```x``` is inline\n# Real\n")).toContain("# Real");
  });
});

describe("maskCode", () => {
  it("hides inline code", () => {
    expect(maskCode("Run `click` now")).toBe("Run         now");
    expect(maskCode("Run ``a ` b`` now")).toBe("Run           now");
  });

  it("leaves unmatched backticks alone", () => {
    expect(maskCode("A ` alone\n\nand ` here")).toBe("A ` alone\n\nand ` here");
  });
});

describe("maskCodeAndLinks", () => {
  it("hides link targets and addresses but keeps link text", () => {
    const masked = maskCodeAndLinks("[login](https://x.com/login) or https://x.com/tap");
    expect(masked).toMatch(/^\[login\]\(\s+\) or\s+$/);
  });
});
