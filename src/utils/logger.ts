import pc from "picocolors";

export interface LoggerOptions {
  quiet?: boolean;
  json?: boolean;
}

export class Logger {
  readonly quiet: boolean;
  readonly json: boolean;

  constructor(options: LoggerOptions = {}) {
    this.quiet = options.quiet ?? false;
    this.json = options.json ?? false;
  }

  info(message: string): void {
    if (this.quiet || this.json) return;
    process.stdout.write(`${message}\n`);
  }

  success(message: string): void {
    if (this.quiet || this.json) return;
    process.stdout.write(`${pc.green("✓")} ${message}\n`);
  }

  warn(message: string): void {
    if (this.json) return;
    process.stderr.write(`${pc.yellow("⚠")} ${message}\n`);
  }

  error(message: string): void {
    if (this.json) return;
    process.stderr.write(`${pc.red("✗")} ${message}\n`);
  }

  heading(title: string): void {
    if (this.quiet || this.json) return;
    process.stdout.write(`\n${pc.bold(pc.cyan(title))}\n`);
  }

  outputJson(payload: unknown): void {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  }
}

export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
