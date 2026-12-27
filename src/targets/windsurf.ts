import type { ParsedRule } from "../core/parser.js";
import { type CompiledTargetFile, finalizeMarkdownTarget, formatHeading } from "./agents-md.js";

export function compileWindsurfRules(rules: ParsedRule[]): CompiledTargetFile {
  const sections: string[] = [
    "# Windsurf Rules",
    "",
    "Compiled from `.agents/rules/*.md` via `agentsync`.",
  ];

  for (const rule of rules) {
    const title = formatHeading(rule);
    sections.push("", `## ${title}`);
    if (rule.frontmatter.globs && rule.frontmatter.globs.length > 0) {
      sections.push(`Paths: ${rule.frontmatter.globs.map((g) => `\`${g}\``).join(", ")}`, "");
    }
    sections.push(rule.body);
  }

  return finalizeMarkdownTarget("windsurf", ".windsurfrules", sections.join("\n"), rules.length);
}
