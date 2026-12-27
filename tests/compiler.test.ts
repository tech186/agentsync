import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runImport } from "../src/commands/import.js";
import { checkRepository, syncRepository } from "../src/core/compiler.js";
import { type AgentSyncConfig, DEFAULT_CONFIG } from "../src/core/config.js";
import { extractBannerHash, pathExists } from "../src/utils/fs.js";
import { Logger } from "../src/utils/logger.js";

describe("compiler & sync", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "agentsync-compiler-"));
    await mkdir(path.join(tempDir, ".agents/rules"), { recursive: true });
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("compiles all 6 targets deterministically with SHA-256 banners and priority sorting", async () => {
    await writeFile(
      path.join(tempDir, ".agents/rules/zeta.md"),
      `---
description: Zeta high priority rule
priority: 5
alwaysApply: true
---
- Always run tests first.
`,
      "utf8",
    );
    await writeFile(
      path.join(tempDir, ".agents/rules/alpha.md"),
      `---
description: TypeScript conventions
globs: ["src/**/*.ts"]
priority: 10
alwaysApply: true
targets: ["codex", "gemini", "claude", "cursor", "copilot", "windsurf"]
---
- Avoid using \`any\`.
`,
      "utf8",
    );
    await writeFile(
      path.join(tempDir, ".agents/rules/codex-only.md"),
      `---
description: Codex specific rule
priority: 20
targets: ["codex"]
---
- Use concise patch summaries.
`,
      "utf8",
    );

    const syncRes = await syncRepository(tempDir, DEFAULT_CONFIG);
    expect(syncRes.rules.map((r) => r.id)).toEqual(["zeta", "alpha", "codex-only"]);

    const expectedPaths = [
      "AGENTS.md",
      "GEMINI.md",
      "CLAUDE.md",
      ".cursor/rules/zeta.mdc",
      ".cursor/rules/alpha.mdc",
      ".github/copilot-instructions.md",
      ".windsurfrules",
    ];
    for (const rel of expectedPaths) {
      const content = await readFile(path.join(tempDir, rel), "utf8");
      expect(extractBannerHash(content)).toMatch(/^[a-f0-9]{64}$/);
    }

    // Priority ordering: zeta appears before alpha in AGENTS.md
    const agentsMd = await readFile(path.join(tempDir, "AGENTS.md"), "utf8");
    expect(agentsMd.indexOf("Zeta high priority rule")).toBeLessThan(
      agentsMd.indexOf("TypeScript conventions"),
    );
    expect(agentsMd).toContain("Codex specific rule");

    // Target filtering: codex-only rule must not appear in CLAUDE.md or .cursor/rules/
    const claudeMd = await readFile(path.join(tempDir, "CLAUDE.md"), "utf8");
    expect(claudeMd).not.toContain("Codex specific rule");
    expect(await pathExists(path.join(tempDir, ".cursor/rules/codex-only.mdc"))).toBe(false);

    // Cursor frontmatter sits on line 1
    const cursorAlpha = await readFile(path.join(tempDir, ".cursor/rules/alpha.mdc"), "utf8");
    expect(cursorAlpha.startsWith("---\n")).toBe(true);
    expect(cursorAlpha).toContain('globs: ["src/**/*.ts"]');
    expect(cursorAlpha).toContain("alwaysApply: true");

    // Check passes cleanly right after sync
    const checkRes = await checkRepository(tempDir, DEFAULT_CONFIG);
    expect(checkRes.passed).toBe(true);
    expect(checkRes.drift).toEqual([]);
  });

  it("detects drift, missing files, and cleans up only stale auto-generated Cursor .mdc files", async () => {
    await writeFile(
      path.join(tempDir, ".agents/rules/keep.md"),
      "---\ndescription: Keep\n---\n- Keep rule.\n",
      "utf8",
    );
    await writeFile(
      path.join(tempDir, ".agents/rules/temp.md"),
      "---\ndescription: Temp\n---\n- Remove me later.\n",
      "utf8",
    );

    await syncRepository(tempDir, DEFAULT_CONFIG);

    // Add a user-authored .mdc file (no agentsync banner)
    const manualMdcPath = path.join(tempDir, ".cursor/rules/manual.mdc");
    await writeFile(
      manualMdcPath,
      "---\ndescription: Hand written\n---\n- Do not delete.\n",
      "utf8",
    );

    // Delete temp.md rule and tamper with CLAUDE.md
    await rm(path.join(tempDir, ".agents/rules/temp.md"));
    await writeFile(path.join(tempDir, "CLAUDE.md"), "manually edited\n", "utf8");

    const checkRes = await checkRepository(tempDir, DEFAULT_CONFIG);
    expect(checkRes.passed).toBe(false);
    expect(
      checkRes.drift.some((d) => d.relativePath === "CLAUDE.md" && d.status === "outdated"),
    ).toBe(true);
    expect(
      checkRes.drift.some(
        (d) => d.relativePath === ".cursor/rules/temp.mdc" && d.status === "stale",
      ),
    ).toBe(true);

    // Dry-run does not modify disk
    const drySync = await syncRepository(tempDir, DEFAULT_CONFIG, { dryRun: true });
    expect(
      drySync.actions.some(
        (a) => a.relativePath === ".cursor/rules/temp.mdc" && a.action === "would-delete",
      ),
    ).toBe(true);
    expect(await pathExists(path.join(tempDir, ".cursor/rules/temp.mdc"))).toBe(true);

    // Real sync removes stale generated file and preserves manual .mdc
    await syncRepository(tempDir, DEFAULT_CONFIG, { force: true });
    expect(await pathExists(path.join(tempDir, ".cursor/rules/temp.mdc"))).toBe(false);
    expect(await pathExists(manualMdcPath)).toBe(true);
    expect((await checkRepository(tempDir, DEFAULT_CONFIG)).passed).toBe(true);
  });

  it("flags nested .agents/rules/ subdirectories when gemini target is enabled", async () => {
    await mkdir(path.join(tempDir, ".agents/rules/nested"), { recursive: true });
    await writeFile(path.join(tempDir, ".agents/rules/nested/deep.md"), "- Nested rule.\n", "utf8");

    const checkRes = await checkRepository(tempDir, DEFAULT_CONFIG);
    expect(checkRes.flatStructureViolation).toBe(true);
    expect(checkRes.nestedRuleFiles).toEqual([".agents/rules/nested/deep.md"]);
    expect(checkRes.passed).toBe(false);
  });

  it("enforces token warning (4,000) and Antigravity budget limit (20,000)", async () => {
    const hugeBody = "Always follow strict modular architecture guidelines. ".repeat(150);
    await writeFile(
      path.join(tempDir, ".agents/rules/large.md"),
      `---\ndescription: Large rule\nalwaysApply: true\n---\n${hugeBody}\n`,
      "utf8",
    );

    const tightConfig: AgentSyncConfig = {
      ...DEFAULT_CONFIG,
      tokens: { warnTokens: 200, maxTokens: 500 },
    };

    await syncRepository(tempDir, tightConfig);
    const checkRes = await checkRepository(tempDir, tightConfig);
    expect(checkRes.alwaysOnBudget.status).toBe("exceeded");
    expect(checkRes.budgetExceeded).toBe(true);
    expect(checkRes.passed).toBe(false);

    const warnConfig: AgentSyncConfig = {
      ...DEFAULT_CONFIG,
      tokens: { warnTokens: 200, maxTokens: 20000 },
    };
    await syncRepository(tempDir, warnConfig);
    const warnCheck = await checkRepository(tempDir, warnConfig);
    expect(warnCheck.alwaysOnBudget.status).toBe("warn");
    expect(warnCheck.passed).toBe(true);
  });

  it("imports existing AGENTS.md, CLAUDE.md, .cursorrules, .cursor/rules/*.mdc, and Copilot instructions", async () => {
    await writeFile(path.join(tempDir, "AGENTS.md"), "- Codex rule.\n", "utf8");
    await writeFile(path.join(tempDir, "CLAUDE.md"), "- Claude rule.\n", "utf8");
    await writeFile(path.join(tempDir, ".cursorrules"), "- Legacy cursor rule.\n", "utf8");
    await mkdir(path.join(tempDir, ".cursor/rules"), { recursive: true });
    await writeFile(
      path.join(tempDir, ".cursor/rules/api.mdc"),
      `---
description: API conventions
globs: src/api/**/*.ts
alwaysApply: false
---
- Validate request bodies.
`,
      "utf8",
    );
    await mkdir(path.join(tempDir, ".github"), { recursive: true });
    await writeFile(
      path.join(tempDir, ".github/copilot-instructions.md"),
      "- Copilot rule.\n",
      "utf8",
    );

    const logger = new Logger({ quiet: true });
    const { exitCode } = await runImport(tempDir, {}, logger);
    expect(exitCode).toBe(0);

    expect(await pathExists(path.join(tempDir, ".agents/rules/imported-agents.md"))).toBe(true);
    expect(await pathExists(path.join(tempDir, ".agents/rules/imported-claude.md"))).toBe(true);
    expect(await pathExists(path.join(tempDir, ".agents/rules/imported-cursorrules.md"))).toBe(
      true,
    );
    expect(await pathExists(path.join(tempDir, ".agents/rules/imported-copilot.md"))).toBe(true);
    const apiRule = await readFile(path.join(tempDir, ".agents/rules/api.md"), "utf8");
    expect(apiRule).toContain('description: "API conventions"');
    expect(apiRule).toContain("alwaysApply: false");
    expect(apiRule).toContain("Validate request bodies.");
  });
});
