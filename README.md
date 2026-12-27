<div align="center">
  <img src="./assets/agentsync-banner.svg" alt="AgentSync — one source for AI coding instructions" width="100%" />
  <p>
    <a href="https://github.com/tech186/agentsync/actions/workflows/ci.yml"><img src="https://github.com/tech186/agentsync/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <img src="https://img.shields.io/badge/License-MIT-37a987?style=flat-square" alt="MIT license" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Node.js-18%2B-43853d?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 18+" />
  </p>
  <strong>One canonical rule directory. Consistent instructions across AI coding tools.</strong>
</div>

## Overview

AgentSync is a TypeScript CLI that turns shared Markdown rules into tool-specific instruction files. Keep your conventions in <code>.agents/rules/</code> and use CI to detect drift in generated files.

## Supported tools

| Tool | Generated file |
| --- | --- |
| OpenAI Codex | <code>AGENTS.md</code> |
| Claude Code | <code>CLAUDE.md</code> |
| Cursor | <code>.cursor/rules/*.mdc</code> |
| GitHub Copilot | <code>.github/copilot-instructions.md</code> |
| Windsurf | <code>.windsurfrules</code> |
| Gemini | <code>GEMINI.md</code> |

## Quick start

Requires Node.js 18 or newer. Build from source and point the CLI at your repository.

~~~sh
git clone https://github.com/tech186/agentsync.git
cd agentsync
npm ci
npm run build
node dist/index.js --cwd /path/to/your/repo init --yes
node dist/index.js --cwd /path/to/your/repo sync --dry-run
node dist/index.js --cwd /path/to/your/repo sync
node dist/index.js --cwd /path/to/your/repo check
~~~

### Terminal example

Illustrative workflow after initializing a repository.

~~~text
$ node dist/index.js sync --dry-run
agentsync sync (dry-run)
~ Would update AGENTS.md
~ Would update CLAUDE.md
~ Would update .cursor/rules/general.mdc

$ node dist/index.js sync
agentsync sync
✓ Updated AGENTS.md
✓ Updated CLAUDE.md
✓ Updated .cursor/rules/general.mdc
~~~

## Rule format

Create a Markdown file in <code>.agents/rules/</code> with optional YAML frontmatter.

~~~markdown
---
description: TypeScript conventions
globs: ["src/**/*.ts"]
alwaysApply: false
targets: ["codex", "cursor"]
priority: 10
---

- Prefer explicit types at public module boundaries.
- Run relevant tests after changes.
~~~

Rules are ordered by priority and filename. Omit <code>targets</code> to include a rule in every enabled target. Use <code>import --dry-run</code> to preview migration of existing instructions.

## Commands

| Command | Purpose |
| --- | --- |
| <code>init --yes</code> | Create starter configuration and rules |
| <code>sync</code> | Generate instruction files |
| <code>sync --dry-run</code> | Preview changes |
| <code>sync --watch</code> | Regenerate on rule changes |
| <code>check</code> | Verify generated output for CI |
| <code>import --dry-run</code> | Preview migration |
| <code>stats</code> | Estimate token usage |

Use <code>--json</code> for machine-readable output and <code>--only codex,cursor</code> to select targets for sync or check.

## Development

~~~sh
npm ci
npm run typecheck
npm run lint
npm run build
npm test
~~~

Issues and pull requests with reproducible examples are welcome.

## License

[MIT](./LICENSE)
