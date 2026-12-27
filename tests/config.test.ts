import { describe, expect, it } from "vitest";
import { configSchema } from "../src/core/config.js";

describe("token configuration", () => {
  it("accepts equal warning and maximum limits", () => {
    expect(configSchema.safeParse({ tokens: { warnTokens: 500, maxTokens: 500 } }).success).toBe(
      true,
    );
  });

  it("rejects a warning limit above the maximum", () => {
    const result = configSchema.safeParse({ tokens: { warnTokens: 501, maxTokens: 500 } });
    expect(result.success).toBe(false);
  });

  it("provides defaults when token limits are omitted", () => {
    expect(configSchema.parse({}).tokens).toEqual({ warnTokens: 4000, maxTokens: 20000 });
  });
});
