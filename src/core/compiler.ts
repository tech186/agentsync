import { unlink } from "node:fs/promises";
import path from "node:path";
import { type CompiledTargetFile, compileAgentsMd } from "../targets/agents-md.js";
import { compileClaudeMd } from "../targets/claude-md.js";
import { compileCopilotMd } from "../targets/copilot-md.js";
import { compileCursorMdc, findStaleCursorFiles } from "../targets/cursor-mdc.js";
import { compileGeminiMd } from "../targets/gemini-md.js";
import { compileWindsurfRules } from "../targets/windsurf.js";
import {
  createCompactDiff,
  extractBannerHash,
  readTextIfExists,
  writeFileAtomic,
} from "../utils/fs.js";
import type { AgentSyncConfig, TargetName } from "./config.js";
import { loadRules, type ParsedRule, ruleAppliesToTarget } from "./parser.js";
import { evaluateTokenBudget, type TokenThresholdResult } from "./tokens.js";

export type DriftStatus = "synced" | "missing" | "outdated" | "stale";

export interface FileDrift {
  target: TargetName;
  relativePath: string;
  status: DriftStatus;
  expectedHash?: string;
  actualHash?: string | null;
  diffLines?: string[];
}

export interface TargetTokenSummary {
  target: TargetName;
  tokens: number;
  files: string[];
  budget: TokenThresholdResult;
}

export interface CompilationResult {
  rules: ParsedRule[];
  nestedRuleFiles: string[];
  files: CompiledTargetFile[];
  staleCursorFiles: string[];
  alwaysOnBudget: TokenThresholdResult;
  targetStats: TargetTokenSummary[];
  enabledTargets: TargetName[];
}

export interface CheckResult extends CompilationResult {
  drift: FileDrift[];
  flatStructureViolation: boolean;
  budgetExceeded: boolean;
  passed: boolean;
}

export interface SyncFileAction {
  target: TargetName;
  relativePath: string;
  action: "written" | "unchanged" | "deleted" | "would-write" | "would-delete";
  diffLines?: string[];
}

export interface SyncResult extends CompilationResult {
  actions: SyncFileAction[];
}

export function compileTarget(
  target: TargetName,
  rules: ParsedRule[],
  config: AgentSyncConfig,
): CompiledTargetFile[] {
  const matching = rules.filter((rule) => ruleAppliesToTarget(rule, target));
  switch (target) {
    case "codex":
      return [compileAgentsMd(matching)];
    case "gemini":
      return [compileGeminiMd(matching, { maxTokens: config.tokens.maxTokens })];
    case "claude":
      return [compileClaudeMd(matching)];
    case "cursor":
      return compileCursorMdc(matching);
    case "copilot":
      return [compileCopilotMd(matching)];
    case "windsurf":
      return [compileWindsurfRules(matching)];
  }
}

export async function compileRepository(
  cwd: string,
  config: AgentSyncConfig,
  options: { only?: TargetName[] } = {},
): Promise<CompilationResult> {
  const enabledTargets = options.only && options.only.length > 0 ? options.only : config.targets;
  const { rules, nestedFiles } = await loadRules(cwd, config.rulesDir);

  const files: CompiledTargetFile[] = [];
  const targetStats: TargetTokenSummary[] = [];
  const expectedCursorPaths = new Set<string>();

  for (const target of enabledTargets) {
    const compiled = compileTarget(target, rules, config);
    files.push(...compiled);
    if (target === "cursor") {
      for (const item of compiled) expectedCursorPaths.add(item.relativePath);
    }
    const targetTokens = compiled.reduce((sum, item) => sum + item.tokens, 0);
    targetStats.push({
      target,
      tokens: targetTokens,
      files: compiled.map((item) => item.relativePath),
      budget: evaluateTokenBudget(targetTokens, config.tokens.warnTokens, config.tokens.maxTokens),
    });
  }

  const staleCursorFiles = enabledTargets.includes("cursor")
    ? await findStaleCursorFiles(cwd, expectedCursorPaths)
    : [];

  const alwaysOnTokens = rules
    .filter((r) => r.frontmatter.alwaysApply)
    .reduce((sum, r) => sum + r.tokens, 0);

  return {
    rules,
    nestedRuleFiles: nestedFiles,
    files,
    staleCursorFiles,
    alwaysOnBudget: evaluateTokenBudget(
      alwaysOnTokens,
      config.tokens.warnTokens,
      config.tokens.maxTokens,
    ),
    targetStats,
    enabledTargets,
  };
}

export async function syncRepository(
  cwd: string,
  config: AgentSyncConfig,
  options: { dryRun?: boolean; force?: boolean; only?: TargetName[] } = {},
): Promise<SyncResult> {
  const compiled = await compileRepository(cwd, config, { only: options.only });
  const actions: SyncFileAction[] = [];

  // Check every destination before writing so an existing hand-written file
  // cannot leave the repository partially updated.
  if (!options.dryRun && !options.force) {
    const conflicts: string[] = [];
    for (const file of compiled.files) {
      const existing = await readTextIfExists(path.resolve(cwd, file.relativePath));
      if (existing !== null && existing !== file.content && !extractBannerHash(existing)) {
        conflicts.push(file.relativePath);
      }
    }
    if (conflicts.length > 0) {
      throw new Error(
        `Refusing to overwrite existing instruction files: ${conflicts.join(", ")}. ` +
          "Import or back up those files first, then use sync --force to replace them.",
      );
    }
  }

  for (const file of compiled.files) {
    const absPath = path.resolve(cwd, file.relativePath);
    const existing = await readTextIfExists(absPath);

    if (existing === file.content) {
      actions.push({
        target: file.target,
        relativePath: file.relativePath,
        action: "unchanged",
      });
      continue;
    }

    const diffLines =
      existing === null
        ? [`+ (new file, ${file.content.split("\n").length - 1} lines)`]
        : createCompactDiff(file.content, existing);

    if (options.dryRun) {
      actions.push({
        target: file.target,
        relativePath: file.relativePath,
        action: "would-write",
        diffLines,
      });
    } else {
      await writeFileAtomic(absPath, file.content);
      actions.push({
        target: file.target,
        relativePath: file.relativePath,
        action: "written",
        diffLines,
      });
    }
  }

  for (const staleRel of compiled.staleCursorFiles) {
    if (options.dryRun) {
      actions.push({
        target: "cursor",
        relativePath: staleRel,
        action: "would-delete",
      });
    } else {
      await unlink(path.resolve(cwd, staleRel));
      actions.push({
        target: "cursor",
        relativePath: staleRel,
        action: "deleted",
      });
    }
  }

  return {
    ...compiled,
    actions,
  };
}

export async function checkRepository(
  cwd: string,
  config: AgentSyncConfig,
  options: { only?: TargetName[] } = {},
): Promise<CheckResult> {
  const compiled = await compileRepository(cwd, config, { only: options.only });
  const drift: FileDrift[] = [];

  for (const file of compiled.files) {
    const absPath = path.resolve(cwd, file.relativePath);
    const existing = await readTextIfExists(absPath);

    if (existing === null) {
      drift.push({
        target: file.target,
        relativePath: file.relativePath,
        status: "missing",
        expectedHash: file.hash,
        actualHash: null,
      });
      continue;
    }

    if (existing !== file.content) {
      drift.push({
        target: file.target,
        relativePath: file.relativePath,
        status: "outdated",
        expectedHash: file.hash,
        actualHash: extractBannerHash(existing),
        diffLines: createCompactDiff(file.content, existing),
      });
    }
  }

  for (const staleRel of compiled.staleCursorFiles) {
    drift.push({
      target: "cursor",
      relativePath: staleRel,
      status: "stale",
    });
  }

  const flatStructureViolation =
    compiled.enabledTargets.includes("gemini") && compiled.nestedRuleFiles.length > 0;
  const budgetExceeded = compiled.alwaysOnBudget.status === "exceeded";
  const passed = drift.length === 0 && !flatStructureViolation && !budgetExceeded;

  return {
    ...compiled,
    drift,
    flatStructureViolation,
    budgetExceeded,
    passed,
  };
}
