#!/usr/bin/env node
import path from "node:path";
import { Command } from "commander";
import { runCheck } from "./commands/check.js";
import { runImport } from "./commands/import.js";
import { runInit } from "./commands/init.js";
import { runStats } from "./commands/stats.js";
import { runSync } from "./commands/sync.js";
import { Logger } from "./utils/logger.js";

const program = new Command()
  .name("agentsync")
  .version("0.1.0")
  .description("Synchronize AI coding-agent instructions across tools.")
  .option("--cwd <dir>", "Repository directory")
  .option("--json", "Print JSON output")
  .option("-q, --quiet", "Suppress informational output");
function context() {
  const options = program.opts<{ cwd?: string; json?: boolean; quiet?: boolean }>();
  return { cwd: path.resolve(options.cwd ?? process.cwd()), logger: new Logger(options) };
}
async function execute(fn: (cwd: string, logger: Logger) => Promise<{ exitCode: number }>) {
  const { cwd, logger } = context();
  try {
    process.exitCode = (await fn(cwd, logger)).exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (logger.json) logger.outputJson({ ok: false, error: message });
    else logger.error(message);
    process.exitCode = 1;
  }
}
program
  .command("init")
  .description("Create starter rules and configuration")
  .option("--yes", "Use defaults")
  .option("--targets <list>", "Comma-separated targets")
  .action((options) => execute((cwd, logger) => runInit(cwd, options, logger)));
program
  .command("sync")
  .description("Generate tool instructions")
  .option("--dry-run")
  .option("--watch")
  .option("--force", "Replace existing hand-written instruction files")
  .option("--only <targets>")
  .action((options) => execute((cwd, logger) => runSync(cwd, options, logger)));
program
  .command("check")
  .description("Check generated instructions")
  .option("--only <targets>")
  .action((options) => execute((cwd, logger) => runCheck(cwd, options, logger)));
program
  .command("import")
  .description("Import existing instructions")
  .option("--dry-run")
  .option("--force")
  .action((options) => execute((cwd, logger) => runImport(cwd, options, logger)));
program
  .command("stats")
  .description("Estimate instruction token usage")
  .action(() => execute((cwd, logger) => runStats(cwd, logger)));
program.parseAsync().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exitCode = 1;
});
