import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { syncRepository } from "../src/core/compiler.js";
import { DEFAULT_CONFIG } from "../src/core/config.js";
import { pathExists } from "../src/utils/fs.js";

let cwd: string | undefined;

afterEach(async () => {
  if (cwd) await rm(cwd, { recursive: true, force: true });
  cwd = undefined;
});

describe("sync with existing instructions", () => {
  it("reports conflicts before writing any targets and supports an explicit override", async () => {
    cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-conflict-"));
    await mkdir(path.join(cwd, ".agents/rules"), { recursive: true });
    await writeFile(path.join(cwd, ".agents/rules/general.md"), "Use existing conventions.\n");
    await writeFile(path.join(cwd, "CLAUDE.md"), "Hand-written instructions.\n");
    const config = { ...DEFAULT_CONFIG, targets: ["codex", "claude"] as const };
    const settings = { ...config, targets: [...config.targets] };

    await expect(syncRepository(cwd, settings)).rejects.toThrow("CLAUDE.md");
    expect(await pathExists(path.join(cwd, "AGENTS.md"))).toBe(false);
    expect(await readFile(path.join(cwd, "CLAUDE.md"), "utf8")).toBe(
      "Hand-written instructions.\n",
    );

    const preview = await syncRepository(cwd, settings, { dryRun: true });
    expect(preview.actions.every((action) => action.action === "would-write")).toBe(true);
    await syncRepository(cwd, settings, { force: true });
    expect(await readFile(path.join(cwd, "CLAUDE.md"), "utf8")).toContain(
      "Use existing conventions.",
    );
  });
});
