import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import matter from "gray-matter";
import { afterEach, describe, expect, it } from "vitest";
import { runImport } from "../src/commands/import.js";
import { compileRepository } from "../src/core/compiler.js";
import { DEFAULT_CONFIG } from "../src/core/config.js";
import { Logger } from "../src/utils/logger.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("import routing", () => {
  it("keeps imported instructions scoped to their original tools", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "agentsync-import-"));
    directories.push(cwd);
    await writeFile(path.join(cwd, "AGENTS.md"), "Codex instructions.\n");
    await writeFile(path.join(cwd, "CLAUDE.md"), "Claude instructions.\n");
    await mkdir(path.join(cwd, ".cursor/rules"), { recursive: true });
    await writeFile(
      path.join(cwd, ".cursor/rules/types.mdc"),
      '---\nglobs: ["src/**/*.ts", "tests/**/*.ts"]\nalwaysApply: false\n---\nCursor instructions.\n',
    );
    await runImport(cwd, {}, new Logger({ quiet: true }));
    const imported = matter(await readFile(path.join(cwd, ".agents/rules/types.md"), "utf8"));
    expect(imported.data.targets).toEqual(["cursor"]);
    expect(imported.data.globs).toEqual(["src/**/*.ts", "tests/**/*.ts"]);
    const result = await compileRepository(cwd, DEFAULT_CONFIG);
    const codex = result.files.find((file) => file.target === "codex");
    const claude = result.files.find((file) => file.target === "claude");
    expect(codex?.content).toContain("Codex instructions.");
    expect(codex?.content).not.toContain("Claude instructions.");
    expect(claude?.content).toContain("Claude instructions.");
    expect(claude?.content).not.toContain("Cursor instructions.");
  });
});
