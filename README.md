# AgentSync

Synchronize AI coding-agent instructions from one canonical directory.

## Features

- Generate instructions for Codex, Claude Code, Cursor, GitHub Copilot, Windsurf and Gemini.
- Import existing instructions with tool-specific routing.
- Check generated files for drift in CI.
- Preview changes, watch rules and estimate token usage.

## Getting started

Requires Node.js 18 or newer.

```sh
npm install
npm run build
node dist/index.js init --yes
node dist/index.js sync --dry-run
node dist/index.js sync
node dist/index.js check
```

For an existing repository, preview `node dist/index.js import --dry-run` before importing. Review generated changes before committing them.

## Rules

Put Markdown files in `.agents/rules/`. Optional frontmatter controls ordering and target selection.

```yaml
---
description: TypeScript conventions
globs: ["src/**/*.ts"]
alwaysApply: false
targets: ["codex", "cursor"]
priority: 10
---
```

Add instructions below the frontmatter. Rules without targets apply to all enabled targets.

## Commands

- `init` creates starter configuration and rules.
- `sync` generates instructions. Use `--dry-run`, `--watch` or `--only codex,cursor`.
- `check` exits with 1 when generated output differs.
- `import` migrates existing instructions. Use `--dry-run` to preview.
- `stats` estimates token usage.

Global options include `--cwd <dir>`, `--json` and `--quiet`.

## Development

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

Open an issue with a minimal example for bugs or feature requests. Pull requests with tests are welcome.

## License

MIT. See [LICENSE](LICENSE).
