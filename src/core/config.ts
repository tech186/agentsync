import path from "node:path";
import { z } from "zod";
import { readTextIfExists, writeFileAtomic } from "../utils/fs.js";

export const ALL_TARGETS = ["codex", "gemini", "claude", "cursor", "copilot", "windsurf"] as const;

export type TargetName = (typeof ALL_TARGETS)[number];

export const TARGET_OUTPUT_LABELS: Record<TargetName, string> = {
  codex: "AGENTS.md",
  gemini: "GEMINI.md",
  claude: "CLAUDE.md",
  cursor: ".cursor/rules/*.mdc",
  copilot: ".github/copilot-instructions.md",
  windsurf: ".windsurfrules",
};

export const CONFIG_FILENAME = "agentsync.config.json";

export const targetNameSchema = z.enum(ALL_TARGETS);

export const configSchema = z.object({
  $schema: z.string().optional(),
  rulesDir: z.string().min(1).default(".agents/rules"),
  skillsDir: z.string().min(1).default(".agents/skills"),
  targets: z
    .array(targetNameSchema)
    .min(1)
    .default([...ALL_TARGETS]),
  tokens: z
    .object({
      warnTokens: z.number().int().positive().default(4000),
      maxTokens: z.number().int().positive().default(20000),
    })
    .default({ warnTokens: 4000, maxTokens: 20000 })
    .refine((tokens) => tokens.warnTokens <= tokens.maxTokens, {
      message: "warnTokens must be less than or equal to maxTokens",
    }),
});

export type AgentSyncConfig = z.infer<typeof configSchema>;

export const DEFAULT_CONFIG: AgentSyncConfig = {
  rulesDir: ".agents/rules",
  skillsDir: ".agents/skills",
  targets: [...ALL_TARGETS],
  tokens: {
    warnTokens: 4000,
    maxTokens: 20000,
  },
};

export async function loadConfig(cwd: string): Promise<{
  config: AgentSyncConfig;
  configPath: string;
  found: boolean;
}> {
  const configPath = path.join(cwd, CONFIG_FILENAME);
  const raw = await readTextIfExists(configPath);
  if (raw === null) {
    return { config: structuredClone(DEFAULT_CONFIG), configPath, found: false };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in ${CONFIG_FILENAME}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const result = configSchema.safeParse(parsedJson);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid ${CONFIG_FILENAME}: ${details}`);
  }

  return { config: result.data, configPath, found: true };
}

export async function saveConfig(cwd: string, config: AgentSyncConfig): Promise<string> {
  const configPath = path.join(cwd, CONFIG_FILENAME);
  const validated = configSchema.parse(config);
  await writeFileAtomic(configPath, `${JSON.stringify(validated, null, 2)}\n`);
  return configPath;
}

export function parseTargetList(raw: string): TargetName[] {
  const items = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (items.length === 0) {
    throw new Error("Target list cannot be empty.");
  }
  const unique: TargetName[] = [];
  for (const item of items) {
    const parsed = targetNameSchema.safeParse(item);
    if (!parsed.success) {
      throw new Error(`Unknown target "${item}". Valid targets: ${ALL_TARGETS.join(", ")}`);
    }
    if (!unique.includes(parsed.data)) {
      unique.push(parsed.data);
    }
  }
  return unique;
}
