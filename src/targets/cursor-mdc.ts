import path from "node:path";
import { glob } from "tinyglobby";
import type { ParsedRule } from "../core/parser.js";
import { estimateTokens } from "../core/tokens.js";
import {
  buildBanner,
  ensureTrailingNewline,
  isGeneratedContent,
  readTextIfExists,
  sha256,
  toPosixPath,
} from "../utils/fs.js";
import type { CompiledTargetFile } from "./agents-md.js";

export const CURSOR_RULES_DIR = ".cursor/rules";

function yamlQuote(value: string): string {
  return JSON.stringify(value);
}

/**
 * Compiles rules into individual `.cursor/rules/<slug>.mdc` files.
 * Cursor requires YAML frontmatter on line 1, so the auto-generated
 * warning + SHA-256 banner is placed immediately after the closing `---`.
 */
export function compileCursorMdc(rules: ParsedRule[]): CompiledTargetFile[] {
  const outputs: CompiledTargetFile[] = [];
  const usedNames = new Set<string>();

  for (const rule of rules) {
    let baseSlug = rule.slug;
    if (usedNames.has(baseSlug)) {
      let counter = 2;
      while (usedNames.has(`${baseSlug}-${counter}`)) counter++;
      baseSlug = `${baseSlug}-${counter}`;
    }
    usedNames.add(baseSlug);

    const relativePath = toPosixPath(path.posix.join(CURSOR_RULES_DIR, `${baseSlug}.mdc`));
    const frontmatterLines = ["---"];
    if (rule.frontmatter.description) {
      frontmatterLines.push(`description: ${yamlQuote(rule.frontmatter.description)}`);
    }
    if (rule.frontmatter.globs && rule.frontmatter.globs.length > 0) {
      frontmatterLines.push(`globs: ${JSON.stringify(rule.frontmatter.globs)}`);
    }
    frontmatterLines.push(`alwaysApply: ${rule.frontmatter.alwaysApply ? "true" : "false"}`);
    frontmatterLines.push("---");

    const frontmatterBlock = frontmatterLines.join("\n");
    const body = ensureTrailingNewline(rule.body.trim());
    const hash = sha256(`${frontmatterBlock}\n${body}`);
    const content = `${frontmatterBlock}\n${buildBanner(hash)}\n\n${body}`;

    outputs.push({
      target: "cursor",
      relativePath,
      content,
      hash,
      tokens: estimateTokens(content),
      ruleCount: 1,
    });
  }

  return outputs;
}

/**
 * Finds previously generated `.cursor/rules/*.mdc` files that no longer
 * correspond to any compiled rule. User-authored `.mdc` files without the
 * `agentsync` auto-generated banner are never touched.
 */
export async function findStaleCursorFiles(
  cwd: string,
  expectedRelativePaths: Set<string>,
): Promise<string[]> {
  const absDir = path.resolve(cwd, CURSOR_RULES_DIR);
  const existing = await glob("*.mdc", { cwd: absDir, onlyFiles: true }).catch(
    () => [] as string[],
  );

  const stale: string[] = [];
  for (const fileName of existing.sort((a, b) => a.localeCompare(b, "en"))) {
    const relativePath = toPosixPath(path.posix.join(CURSOR_RULES_DIR, fileName));
    if (expectedRelativePaths.has(relativePath)) continue;

    const absPath = path.resolve(cwd, relativePath);
    const content = await readTextIfExists(absPath);
    if (content !== null && isGeneratedContent(content)) {
      stale.push(relativePath);
    }
  }

  return stale;
}
