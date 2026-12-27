import pc from "picocolors";
import { checkRepository } from "../core/compiler.js";
import { loadConfig, parseTargetList } from "../core/config.js";
import type { Logger } from "../utils/logger.js";

export interface CheckOptions {
  only?: string;
}

export async function runCheck(
  cwd: string,
  options: CheckOptions,
  logger: Logger,
): Promise<{ exitCode: number }> {
  const { config } = await loadConfig(cwd);
  const only = options.only ? parseTargetList(options.only) : undefined;
  const result = await checkRepository(cwd, config, { only });

  if (logger.json) {
    logger.outputJson({
      passed: result.passed,
      drift: result.drift,
      flatStructureViolation: result.flatStructureViolation,
      nestedRuleFiles: result.nestedRuleFiles,
      budgetExceeded: result.budgetExceeded,
      alwaysOnBudget: result.alwaysOnBudget,
      targets: result.targetStats,
    });
    return { exitCode: result.passed ? 0 : 1 };
  }

  logger.heading("agentsync check");

  if (result.flatStructureViolation) {
    logger.error(
      `Flat rules directory violation (required for Google Antigravity): move nested files directly into ${config.rulesDir}/`,
    );
    for (const file of result.nestedRuleFiles) {
      logger.info(`  - ${file}`);
    }
  }

  if (result.drift.length > 0) {
    for (const item of result.drift) {
      if (item.status === "missing") {
        logger.error(`Missing target file: ${item.relativePath} (${item.target})`);
      } else if (item.status === "stale") {
        logger.error(`Stale generated file: ${item.relativePath} (${item.target})`);
      } else {
        logger.error(`Out of sync: ${item.relativePath} (${item.target})`);
        for (const line of item.diffLines ?? []) {
          logger.info(`  ${pc.dim(line)}`);
        }
      }
    }
  }

  if (result.budgetExceeded) {
    logger.error(
      `Always-on token budget exceeded: ~${result.alwaysOnBudget.tokens} tokens > limit ${result.alwaysOnBudget.maxTokens}.`,
    );
  }

  if (result.passed) {
    logger.success(
      `All ${result.files.length} generated target file(s) are in sync (~${result.alwaysOnBudget.tokens} / ${result.alwaysOnBudget.maxTokens} always-on tokens).`,
    );
    return { exitCode: 0 };
  }

  logger.info("\nRun `agentsync sync` to regenerate target files.");
  return { exitCode: 1 };
}
