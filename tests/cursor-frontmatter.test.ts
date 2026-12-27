import matter from "gray-matter";
import { describe, expect, it } from "vitest";
import { parseRuleContent } from "../src/core/parser.js";
import { compileCursorMdc } from "../src/targets/cursor-mdc.js";

describe("Cursor rule frontmatter", () => {
  it("preserves multiple glob patterns and punctuation as YAML values", () => {
    const rule = parseRuleContent(
      '---\ndescription: "Types: conventions"\nglobs: ["src/**/*.ts", "tests/*.{ts,tsx}"]\nalwaysApply: false\n---\nUse typed interfaces.\n',
      {
        fileName: "typescript.md",
        relativePath: ".agents/rules/typescript.md",
        absolutePath: "/rules/typescript.md",
      },
    );
    const [output] = compileCursorMdc([rule]);
    if (!output) throw new Error("Expected a Cursor output");
    const parsed = matter(output.content);
    expect(parsed.data.description).toBe("Types: conventions");
    expect(parsed.data.globs).toEqual(["src/**/*.ts", "tests/*.{ts,tsx}"]);
    expect(parsed.data.alwaysApply).toBe(false);
    expect(parsed.content).toContain("Use typed interfaces.");
  });
});
