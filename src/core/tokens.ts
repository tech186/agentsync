import { normalizeNewlines } from "../utils/fs.js";

export type TokenStatus = "ok" | "warn" | "exceeded";

export interface TokenThresholdResult {
  tokens: number;
  warnTokens: number;
  maxTokens: number;
  status: TokenStatus;
}

/**
 * Deterministic, zero-dependency token estimator aligned with typical BPE
 * tokenizers (~4 characters per token for English prose and Markdown/code,
 * adjusted lightly for dense punctuation).
 */
export function estimateTokens(text: string): number {
  const normalized = normalizeNewlines(text).trim();
  if (normalized.length === 0) return 0;

  const charEstimate = normalized.length / 4;
  const wordCount = normalized.split(/\s+/).length;
  const symbolCount = (normalized.match(/[{}()[\]<>:;,.!?/\\|`~@#$%^&*+=_-]/g) ?? []).length;
  const structuralEstimate = wordCount * 0.9 + symbolCount * 0.35;

  return Math.max(1, Math.ceil((charEstimate + structuralEstimate) / 2));
}

export function evaluateTokenBudget(
  tokens: number,
  warnTokens: number,
  maxTokens: number,
): TokenThresholdResult {
  let status: TokenStatus = "ok";
  if (tokens > maxTokens) {
    status = "exceeded";
  } else if (tokens > warnTokens) {
    status = "warn";
  }
  return { tokens, warnTokens, maxTokens, status };
}
