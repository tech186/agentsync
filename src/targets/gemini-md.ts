import type { ParsedRule } from "../core/parser.js";
import { type CompiledTargetFile, finalizeMarkdownTarget, formatHeading } from "./agents-md.js";

export function compileGeminiMd(
  rules: ParsedRule[],
  options: { maxTokens?: number } = {},
): CompiledTargetFile {
  const budgetNote = options.maxTokens
    ? `Always-on budget target: <= ${options.maxTokens.toLocaleString("en-US")} tokens.`
    : "";

  const sections: string[] = [
    "# GEMINI.md",
    "",
    "Repository instructions for Google Antigravity and Gemini coding agents.",
    `Canonical flat rules directory: \`.agents/rules/*.md\`. ${budgetNote}`.trim(),
  ];

  if (rules.length > 0) {
    sections.push("", "## Active Rule Index");
    for (const rule of rules) {
      const mode = rule.frontmatter.alwaysApply ? "always-on" : "contextual";
      const scope =
        rule.frontmatter.globs && rule.frontmatter.globs.length > 0
          ? ` — applies to ${rule.frontmatter.globs.map((g) => `\`${g}\``).join(", ")}`
          : "";
      sections.push(`- \`${rule.relativePath}\` (${mode})${scope}`);
    }
  }

  for (const rule of rules) {
    const title = formatHeading(rule);
    sections.push("", `## ${title}`);
    if (rule.frontmatter.globs && rule.frontmatter.globs.length > 0) {
      sections.push(
        `Applies when working on: ${rule.frontmatter.globs.map((g) => `\`${g}\``).join(", ")}`,
        "",
      );
    }
    sections.push(rule.body);
  }

  return finalizeMarkdownTarget("gemini", "GEMINI.md", sections.join("\n"), rules.length);
}
