import path from "node:path";
import chokidar from "chokidar";
import pc from "picocolors";
import { syncRepository } from "../core/compiler.js";
import { loadConfig, parseTargetList } from "../core/config.js";
import type { Logger } from "../utils/logger.js";

export interface SyncOptions {
  watch?: boolean;
  dryRun?: boolean;
  force?: boolean;
  only?: string;
}

async function executeOnce(cwd: string, options: SyncOptions, logger: Logger): Promise<number> {
  const { config } = await loadConfig(cwd);
  const only = options.only ? parseTargetList(options.only) : undefined;
  const result = await syncRepository(cwd, config, {
    dryRun: options.dryRun,
    force: options.force,
    only,
  });

  if (logger.json) {
    logger.outputJson({
      dryRun: options.dryRun ?? false,
      rulesCount: result.rules.length,
      nestedRuleFiles: result.nestedRuleFiles,
      alwaysOnBudget: result.alwaysOnBudget,
      actions: result.actions,
      targets: result.targetStats,
    });
    return 0;
  }

  if (result.nestedRuleFiles.length > 0) {
    logger.warn(
      `Nested rule files detected inside ${config.rulesDir} (Google Antigravity requires flat *.md files): ${result.nestedRuleFiles.join(", ")}`,
    );
  }

  const label = options.dryRun ? "agentsync sync (dry-run)" : "agentsync sync";
  logger.heading(label);

  if (result.rules.length === 0) {
    logger.warn(`No rule files found in ${config.rulesDir}. Run \`agentsync init\` first.`);
  }

  for (const action of result.actions) {
    switch (action.action) {
      case "written":
        logger.success(`Updated ${action.relativePath}`);
        break;
      case "would-write":
        logger.info(`${pc.cyan("~")} Would update ${action.relativePath}`);
        for (const line of action.diffLines ?? []) {
          logger.info(`  ${pc.dim(line)}`);
        }
        break;
      case "deleted":
        logger.success(`Removed stale ${action.relativePath}`);
        break;
      case "would-delete":
        logger.info(`${pc.yellow("-")} Would remove stale ${action.relativePath}`);
        break;
      case "unchanged":
        logger.info(`${pc.dim("·")} Unchanged ${action.relativePath}`);
        break;
    }
  }

  if (result.alwaysOnBudget.status === "exceeded") {
    logger.warn(
      `Always-on rules (~${result.alwaysOnBudget.tokens} tokens) exceed maxTokens (${result.alwaysOnBudget.maxTokens}).`,
    );
  } else if (result.alwaysOnBudget.status === "warn") {
    logger.warn(
      `Always-on rules (~${result.alwaysOnBudget.tokens} tokens) exceed warnTokens (${result.alwaysOnBudget.warnTokens}).`,
    );
  } else {
    logger.info(
      pc.dim(
        `Always-on rules: ~${result.alwaysOnBudget.tokens} / ${result.alwaysOnBudget.maxTokens} tokens`,
      ),
    );
  }

  return 0;
}

export async function runSync(
  cwd: string,
  options: SyncOptions,
  logger: Logger,
): Promise<{ exitCode: number }> {
  const exitCode = await executeOnce(cwd, options, logger);
  if (!options.watch) {
    return { exitCode };
  }

  const { config } = await loadConfig(cwd);
  const watchTargets = [
    path.resolve(cwd, config.rulesDir),
    path.resolve(cwd, "agentsync.config.json"),
  ];

  logger.info(pc.dim(`\nWatching ${config.rulesDir} and agentsync.config.json for changes...`));

  let timer: NodeJS.Timeout | null = null;
  let running = false;
  let pending = false;

  const scheduleSync = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      if (running) {
        pending = true;
        return;
      }
      running = true;
      try {
        await executeOnce(cwd, { ...options, watch: false }, logger);
      } catch (err) {
        logger.error(err instanceof Error ? err.message : String(err));
      } finally {
        running = false;
        if (pending) {
          pending = false;
          scheduleSync();
        }
      }
    }, 120);
  };

  const watcher = chokidar.watch(watchTargets, {
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 80, pollInterval: 20 },
  });

  watcher.on("add", scheduleSync);
  watcher.on("change", scheduleSync);
  watcher.on("unlink", scheduleSync);

  await new Promise<void>((resolve) => {
    const shutdown = () => {
      void watcher.close().finally(() => resolve());
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  });

  return { exitCode: 0 };
}
