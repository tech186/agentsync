import type { ParsedRule } from "../core/parser.js";
import { type CompiledTargetFile, finalizeMarkdownTarget, formatHeading } from "./agents-md.js";

export function compileClaudeMd(rules: ParsedRule[]): CompiledTargetFile {
  const sections: string[] = [
    "# CLAUDE.md",
    "",
    "This file provides guidance to Claude Code when working with code in this repository.",
    "Generated from `.agents/rules/*.md` via `agentsync`.",
  ];

  for (const rule of rules) {
    const title = formatHeading(rule);
    sections.push("", `## ${title}`);
    if (rule.frontmatter.globs && rule.frontmatter.globs.length > 0) {
      sections.push(
        `Relevant paths: ${rule.frontmatter.globs.map((g) => `\`${g}\``).join(", ")}`,
        "",
      );
    }
    sections.push(rule.body);
  }

  return finalizeMarkdownTarget("claude", "CLAUDE.md", sections.join("\n"), rules.length);
}
