import path from "node:path";
import matter from "gray-matter";
import { glob } from "tinyglobby";
import { loadConfig, type TargetName } from "../core/config.js";
import {
  BANNER_REGEX,
  pathExists,
  readTextIfExists,
  slugify,
  toPosixPath,
  writeFileAtomic,
} from "../utils/fs.js";
import type { Logger } from "../utils/logger.js";

export interface ImportOptions {
  force?: boolean;
  dryRun?: boolean;
}

interface ImportedItem {
  source: string;
  destination: string;
  status: "imported" | "skipped" | "would-import";
}

function stripGeneratedBanner(content: string): string {
  return content.replace(new RegExp(BANNER_REGEX.source, "g"), "").trim();
}

function buildRuleFile(
  meta: {
    description: string;
    globs?: string[];
    alwaysApply?: boolean;
    priority: number;
    targets: TargetName[];
  },
  body: string,
): string {
  const lines = ["---", `description: ${JSON.stringify(meta.description)}`];
  if (meta.globs && meta.globs.length > 0) {
    lines.push(`globs: ${JSON.stringify(meta.globs)}`);
  }
  lines.push(`alwaysApply: ${meta.alwaysApply === false ? "false" : "true"}`);
  lines.push(`targets: ${JSON.stringify(meta.targets)}`);
  lines.push(`priority: ${meta.priority}`);
  lines.push("---", "", body.trim(), "");
  return lines.join("\n");
}

function parseGlobsValue(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const out = raw.map((item) => String(item).trim()).filter(Boolean);
    return out.length > 0 ? out : undefined;
  }
  if (typeof raw === "string") {
    const out = raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    return out.length > 0 ? out : undefined;
  }
  return undefined;
}

const SINGLE_FILE_SOURCES: Array<{
  file: string;
  dest: string;
  description: string;
  priority: number;
  target: TargetName;
}> = [
  {
    file: "AGENTS.md",
    dest: "imported-agents.md",
    description: "Imported from AGENTS.md",
    priority: 10,
    target: "codex",
  },
  {
    file: "GEMINI.md",
    dest: "imported-gemini.md",
    description: "Imported from GEMINI.md",
    priority: 20,
    target: "gemini",
  },
  {
    file: "CLAUDE.md",
    dest: "imported-claude.md",
    description: "Imported from CLAUDE.md",
    priority: 30,
    target: "claude",
  },
  {
    file: ".cursorrules",
    dest: "imported-cursorrules.md",
    description: "Imported from .cursorrules",
    priority: 40,
    target: "cursor",
  },
  {
    file: ".github/copilot-instructions.md",
    dest: "imported-copilot.md",
    description: "Imported from GitHub Copilot instructions",
    priority: 50,
    target: "copilot",
  },
  {
    file: ".windsurfrules",
    dest: "imported-windsurf.md",
    description: "Imported from .windsurfrules",
    priority: 60,
    target: "windsurf",
  },
];

export async function runImport(
  cwd: string,
  options: ImportOptions,
  logger: Logger,
): Promise<{ exitCode: number }> {
  const { config } = await loadConfig(cwd);
  const imported: ImportedItem[] = [];

  for (const source of SINGLE_FILE_SOURCES) {
    const absSource = path.resolve(cwd, source.file);
    const raw = await readTextIfExists(absSource);
    if (raw === null) continue;

    const cleaned = stripGeneratedBanner(raw);
    if (!cleaned) continue;

    const destRel = toPosixPath(path.posix.join(toPosixPath(config.rulesDir), source.dest));
    const absDest = path.resolve(cwd, destRel);
    const exists = await pathExists(absDest);

    if (exists && !options.force) {
      imported.push({ source: source.file, destination: destRel, status: "skipped" });
      continue;
    }

    if (options.dryRun) {
      imported.push({ source: source.file, destination: destRel, status: "would-import" });
      continue;
    }

    const content = buildRuleFile(
      { description: source.description, priority: source.priority, targets: [source.target] },
      cleaned,
    );
    await writeFileAtomic(absDest, content);
    imported.push({ source: source.file, destination: destRel, status: "imported" });
  }

  // Import .cursor/rules/*.mdc files natively preserving frontmatter
  const cursorDir = path.resolve(cwd, ".cursor/rules");
  const mdcFiles = await glob("*.mdc", { cwd: cursorDir, onlyFiles: true }).catch(
    () => [] as string[],
  );

  mdcFiles.sort((a, b) => a.localeCompare(b, "en"));
  for (let idx = 0; idx < mdcFiles.length; idx++) {
    const mdcFile = mdcFiles[idx]!;
    const relSource = toPosixPath(path.posix.join(".cursor/rules", mdcFile));
    const raw = await readTextIfExists(path.resolve(cursorDir, mdcFile));
    if (raw === null) continue;

    const parsed = matter(raw);
    const body = stripGeneratedBanner(parsed.content);
    if (!body) continue;

    const baseName = slugify(path.posix.basename(mdcFile, ".mdc"));
    const destRel = toPosixPath(path.posix.join(toPosixPath(config.rulesDir), `${baseName}.md`));
    const absDest = path.resolve(cwd, destRel);
    const exists = await pathExists(absDest);

    if (exists && !options.force) {
      imported.push({ source: relSource, destination: destRel, status: "skipped" });
      continue;
    }

    if (options.dryRun) {
      imported.push({ source: relSource, destination: destRel, status: "would-import" });
      continue;
    }

    const data = parsed.data as Record<string, unknown>;
    const content = buildRuleFile(
      {
        description:
          typeof data.description === "string" && data.description.trim()
            ? data.description.trim()
            : `Imported from ${relSource}`,
        globs: parseGlobsValue(data.globs),
        alwaysApply: typeof data.alwaysApply === "boolean" ? data.alwaysApply : true,
        priority: 70 + idx,
        targets: ["cursor"],
      },
      body,
    );
    await writeFileAtomic(absDest, content);
    imported.push({ source: relSource, destination: destRel, status: "imported" });
  }

  if (logger.json) {
    logger.outputJson({ imported });
    return { exitCode: 0 };
  }

  logger.heading("agentsync import");
  if (imported.length === 0) {
    logger.info("No existing agent instruction files found to import.");
    return { exitCode: 0 };
  }

  for (const item of imported) {
    if (item.status === "imported") {
      logger.success(`Imported ${item.source} -> ${item.destination}`);
    } else if (item.status === "would-import") {
      logger.info(`~ Would import ${item.source} -> ${item.destination}`);
    } else {
      logger.info(
        `· Skipped ${item.source} (${item.destination} already exists; use --force to overwrite)`,
      );
    }
  }

  return { exitCode: 0 };
}
