<div align="center">
  <img src="./assets/agentsync-banner.svg" alt="AgentSync animated rule pipeline" width="100%" />
  <p>
    <a href="https://github.com/tech186/agentsync/actions/workflows/ci.yml"><img src="https://github.com/tech186/agentsync/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <img src="https://img.shields.io/badge/License-MIT-37a987?style=flat-square" alt="MIT license" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Node.js-18%2B-43853d?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 18+" />
  </p>
  <strong>One canonical rule directory. Consistent instructions across AI coding tools.</strong>
</div>

## Overview

AgentSync compiles shared Markdown rules into tool-specific instruction files. Preview changes, check generated output in CI, and estimate instruction size from the command line.

## Supported tools

| Tool | Generated file |
| --- | --- |
| OpenAI Codex | AGENTS.md |
| Claude Code | CLAUDE.md |
| Cursor | .cursor/rules/*.mdc |
| GitHub Copilot | .github/copilot-instructions.md |
| Windsurf | .windsurfrules |
| Gemini | GEMINI.md |

## Quick start

Requires Node.js 18 or newer. Build from source and point the CLI at a new repository.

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

### Existing instructions

Preview migration before importing. Review the canonical rules and generated differences before replacing existing files.

~~~sh
node dist/index.js --cwd /path/to/your/repo import --dry-run
node dist/index.js --cwd /path/to/your/repo import
node dist/index.js --cwd /path/to/your/repo sync --dry-run
~~~

Sync preserves differing hand-written instruction files by default and reports conflicts before writing any targets. After reviewing and backing up those files, use sync --force to replace them. Generated files can be updated normally without --force.

## Rule format

Create Markdown files in .agents/rules/ with optional YAML frontmatter.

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

Rules are ordered by priority and filename. Omit targets to include a rule in every enabled target. Glob hints are preserved in formats supported by each tool.

## Commands

| Command | Purpose |
| --- | --- |
| init --yes | Create starter configuration and rules |
| sync | Generate instruction files |
| sync --dry-run | Preview changes without writing |
| sync --force | Replace conflicting hand-written files |
| sync --watch | Regenerate on rule changes |
| check | Verify generated output for CI |
| import --dry-run | Preview migration |
| stats | Estimate token usage |

Global options include --cwd, --json and --quiet. Use --only codex,cursor with sync or check to select targets.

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
