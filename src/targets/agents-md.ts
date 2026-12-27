import type { TargetName } from "../core/config.js";
import type { ParsedRule } from "../core/parser.js";
import { estimateTokens } from "../core/tokens.js";
import { buildBanner, ensureTrailingNewline, sha256 } from "../utils/fs.js";

export interface CompiledTargetFile {
  target: TargetName;
  relativePath: string;
  content: string;
  hash: string;
  tokens: number;
  ruleCount: number;
}

export function formatHeading(rule: ParsedRule): string {
  if (rule.frontmatter.description) {
    return rule.frontmatter.description;
  }
  return rule.id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function finalizeMarkdownTarget(
  target: TargetName,
  relativePath: string,
  bodyContent: string,
  ruleCount: number,
): CompiledTargetFile {
  const normalizedBody = ensureTrailingNewline(bodyContent.trim());
  const hash = sha256(normalizedBody);
  const content = `${buildBanner(hash)}\n\n${normalizedBody}`;
  return {
    target,
    relativePath,
    content,
    hash,
    tokens: estimateTokens(content),
    ruleCount,
  };
}

export function compileAgentsMd(rules: ParsedRule[]): CompiledTargetFile {
  const sections: string[] = [
    "# AGENTS.md",
    "",
    "Canonical repository instructions for OpenAI Codex and compatible coding agents.",
    "Source of truth: `.agents/rules/*.md` (compiled by `agentsync`).",
  ];

  for (const rule of rules) {
    const title = formatHeading(rule);
    const globs = rule.frontmatter.globs;
    const scopeHint = globs && globs.length > 0 ? ` (\`${globs.join("`, `")}\`)` : "";
    sections.push("", `## ${title}${scopeHint}`);
    if (globs && globs.length > 0) {
      sections.push(`_Scope: ${globs.map((g) => `\`${g}\``).join(", ")}_`, "");
    } else if (!rule.frontmatter.alwaysApply) {
      sections.push("_Mode: on-demand_", "");
    }
    sections.push(rule.body);
  }

  return finalizeMarkdownTarget("codex", "AGENTS.md", sections.join("\n"), rules.length);
}
