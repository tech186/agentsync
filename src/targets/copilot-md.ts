import type { ParsedRule } from "../core/parser.js";
import { type CompiledTargetFile, finalizeMarkdownTarget, formatHeading } from "./agents-md.js";

export function compileCopilotMd(rules: ParsedRule[]): CompiledTargetFile {
  const globalRules = rules.filter((r) => !r.frontmatter.globs || r.frontmatter.globs.length === 0);
  const scopedRules = rules.filter((r) => r.frontmatter.globs && r.frontmatter.globs.length > 0);

  const sections: string[] = [
    "# GitHub Copilot Repository Instructions",
    "",
    "Compiled from `.agents/rules/*.md` via `agentsync`.",
  ];

  if (globalRules.length > 0) {
    sections.push("", "## Global Conventions");
    for (const rule of globalRules) {
      sections.push("", `### ${formatHeading(rule)}`, rule.body);
    }
  }

  if (scopedRules.length > 0) {
    sections.push("", "## Scoped Conventions");
    for (const rule of scopedRules) {
      const globs = rule.frontmatter.globs ?? [];
      sections.push(
        "",
        `### ${formatHeading(rule)}`,
        `_Applies to: ${globs.map((g) => `\`${g}\``).join(", ")}_`,
        "",
        rule.body,
      );
    }
  }

  return finalizeMarkdownTarget(
    "copilot",
    ".github/copilot-instructions.md",
    sections.join("\n"),
    rules.length,
  );
}
