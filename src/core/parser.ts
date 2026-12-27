import path from "node:path";
import matter from "gray-matter";
import { glob } from "tinyglobby";
import { z } from "zod";
import { normalizeNewlines, slugify, toPosixPath } from "../utils/fs.js";
import { type TargetName, targetNameSchema } from "./config.js";
import { estimateTokens } from "./tokens.js";

const globsSchema = z
  .union([z.string(), z.array(z.string())])
  .transform((val) => (Array.isArray(val) ? val : [val]))
  .transform((arr) => arr.map((item) => item.trim()).filter(Boolean));

export const ruleFrontmatterSchema = z.object({
  description: z.string().trim().optional(),
  globs: globsSchema.optional(),
  alwaysApply: z.boolean().default(true),
  targets: z.array(targetNameSchema).min(1).optional(),
  priority: z.number().finite().default(100),
});

export type RuleFrontmatter = z.infer<typeof ruleFrontmatterSchema>;

export interface ParsedRule {
  /** Base filename without extension (e.g. `typescript`). */
  id: string;
  /** Safe slug for generated filenames like Cursor `.mdc`. */
  slug: string;
  /** Filename inside rulesDir (e.g. `typescript.md`). */
  fileName: string;
  /** Path relative to repo root in POSIX format. */
  relativePath: string;
  /** Absolute path on disk. */
  absolutePath: string;
  /** Parsed and validated frontmatter. */
  frontmatter: RuleFrontmatter;
  /** Raw Markdown body (LF-normalized, trimmed). */
  body: string;
  /** Estimated token count for this rule body. */
  tokens: number;
}

export interface ParseRulesResult {
  rules: ParsedRule[];
  nestedFiles: string[];
}

export function parseRuleContent(
  rawContent: string,
  meta: { fileName: string; relativePath: string; absolutePath: string },
): ParsedRule {
  const normalized = normalizeNewlines(rawContent);
  const parsed = matter(normalized);
  const frontmatterResult = ruleFrontmatterSchema.safeParse(parsed.data ?? {});
  if (!frontmatterResult.success) {
    const details = frontmatterResult.error.issues
      .map((issue) => `${issue.path.join(".") || "frontmatter"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid frontmatter in ${meta.relativePath}: ${details}`);
  }

  const baseName = path.posix.basename(meta.fileName, path.posix.extname(meta.fileName));
  const body = parsed.content.trim();

  return {
    id: baseName,
    slug: slugify(baseName),
    fileName: meta.fileName,
    relativePath: toPosixPath(meta.relativePath),
    absolutePath: meta.absolutePath,
    frontmatter: frontmatterResult.data,
    body,
    tokens: estimateTokens(body),
  };
}

/**
 * Loads all Markdown rules from `rulesDir`, validates flat structure
 * (required by Google Antigravity's `.agents/rules/*.md` convention),
 * and sorts deterministically by `priority` ascending then filename alphabetically.
 */
export async function loadRules(cwd: string, rulesDir: string): Promise<ParseRulesResult> {
  const absRulesDir = path.resolve(cwd, rulesDir);
  const allMarkdown = await glob("**/*.md", {
    cwd: absRulesDir,
    onlyFiles: true,
    dot: false,
  }).catch(() => [] as string[]);

  const sortedPaths = allMarkdown.map(toPosixPath).sort((a, b) => a.localeCompare(b, "en"));
  const flatFiles: string[] = [];
  const nestedFiles: string[] = [];

  for (const rel of sortedPaths) {
    if (rel.includes("/")) {
      nestedFiles.push(toPosixPath(path.posix.join(toPosixPath(rulesDir), rel)));
    } else {
      flatFiles.push(rel);
    }
  }

  const { readFile } = await import("node:fs/promises");
  const rules: ParsedRule[] = [];
  for (const fileName of flatFiles) {
    const absolutePath = path.join(absRulesDir, fileName);
    const relativePath = toPosixPath(path.posix.join(toPosixPath(rulesDir), fileName));
    const content = await readFile(absolutePath, "utf8");
    rules.push(parseRuleContent(content, { fileName, relativePath, absolutePath }));
  }

  rules.sort((a, b) => {
    if (a.frontmatter.priority !== b.frontmatter.priority) {
      return a.frontmatter.priority - b.frontmatter.priority;
    }
    return a.fileName.localeCompare(b.fileName, "en");
  });

  return { rules, nestedFiles };
}

export function ruleAppliesToTarget(rule: ParsedRule, target: TargetName): boolean {
  if (!rule.frontmatter.targets || rule.frontmatter.targets.length === 0) {
    return true;
  }
  return rule.frontmatter.targets.includes(target);
}
