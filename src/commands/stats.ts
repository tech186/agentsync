import pc from "picocolors";
import { compileRepository } from "../core/compiler.js";
import { loadConfig } from "../core/config.js";
import type { Logger } from "../utils/logger.js";

function formatBadge(status: "ok" | "warn" | "exceeded"): string {
  if (status === "exceeded") return pc.red("EXCEEDED");
  if (status === "warn") return pc.yellow("WARNING");
  return pc.green("OK");
}

export async function runStats(cwd: string, logger: Logger): Promise<{ exitCode: number }> {
  const { config } = await loadConfig(cwd);
  const compiled = await compileRepository(cwd, config);

  const ruleRows = compiled.rules.map((rule) => ({
    file: rule.relativePath,
    tokens: rule.tokens,
    alwaysApply: rule.frontmatter.alwaysApply,
    priority: rule.frontmatter.priority,
    targets: rule.frontmatter.targets ?? config.targets,
  }));

  if (logger.json) {
    logger.outputJson({
      thresholds: config.tokens,
      alwaysOnBudget: compiled.alwaysOnBudget,
      rules: ruleRows,
      targets: compiled.targetStats,
    });
    return { exitCode: compiled.alwaysOnBudget.status === "exceeded" ? 1 : 0 };
  }

  logger.heading("Rule Token Estimates");
  if (ruleRows.length === 0) {
    logger.info(`No rules found in ${config.rulesDir}.`);
  } else {
    for (const row of ruleRows) {
      const mode = row.alwaysApply ? "always-on" : "on-demand";
      logger.info(
        `  ${row.file.padEnd(36)} ${String(row.tokens).padStart(6)} tokens  ${pc.dim(`(${mode}, p${row.priority})`)}`,
      );
    }
  }

  logger.heading("Compiled Target Token Estimates");
  let anyWarn = false;
  let anyExceeded = false;

  for (const stat of compiled.targetStats) {
    if (stat.budget.status === "warn") anyWarn = true;
    if (stat.budget.status === "exceeded") anyExceeded = true;
    logger.info(
      `  ${stat.target.padEnd(12)} ${String(stat.tokens).padStart(6)} tokens  [${formatBadge(stat.budget.status)}]  ${pc.dim(`(${stat.files.length} file${stat.files.length === 1 ? "" : "s"})`)}`,
    );
  }

  logger.info(
    `\nAlways-on total: ~${compiled.alwaysOnBudget.tokens} tokens (warn: ${config.tokens.warnTokens}, max: ${config.tokens.maxTokens}) [${formatBadge(compiled.alwaysOnBudget.status)}]`,
  );

  if (anyWarn || anyExceeded) {
    logger.warn(
      "Consider splitting large rules or setting `alwaysApply: false` with scoped `globs` to reduce context bloat.",
    );
  }

  return { exitCode: compiled.alwaysOnBudget.status === "exceeded" ? 1 : 0 };
}
