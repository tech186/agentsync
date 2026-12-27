import { mkdir } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_CONFIG, loadConfig, parseTargetList, saveConfig } from "../core/config.js";
import { pathExists, writeFileAtomic } from "../utils/fs.js";
import type { Logger } from "../utils/logger.js";

export async function runInit(
  cwd: string,
  options: { yes?: boolean; targets?: string },
  logger: Logger,
) {
  const { found } = await loadConfig(cwd);
  if (found) throw new Error("agentsync.config.json already exists; edit it directly.");
  const config = structuredClone(DEFAULT_CONFIG);
  if (options.targets) config.targets = parseTargetList(options.targets);
  const rule = path.join(cwd, config.rulesDir, "general.md");
  if (await pathExists(rule))
    throw new Error("Starter rule already exists; preserve it and create the config manually.");
  await mkdir(path.dirname(rule), { recursive: true });
  await writeFileAtomic(
    rule,
    "---\ndescription: General conventions\nalwaysApply: true\npriority: 10\n---\n\n- Follow existing project conventions.\n- Run relevant tests after changes.\n",
  );
  await saveConfig(cwd, config);
  if (logger.json)
    logger.outputJson({ created: ["agentsync.config.json", ".agents/rules/general.md"] });
  else logger.success("Created configuration and .agents/rules/general.md");
  return { exitCode: 0 };
}
