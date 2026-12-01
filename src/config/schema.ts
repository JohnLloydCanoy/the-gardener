import * as z from "zod/v4/mini";
import type { RuleId } from "../types.js";

export const SeveritySchema = z.enum(["error", "warn", "off"]);
export const BlockOnSchema = z.enum(["error", "warn"]);

export const LimitsSchema = z.looseObject({
  maxChangedFiles: z.optional(z.int().check(z.minimum(1))),
  maxFileSizeKb: z.optional(z.int().check(z.minimum(1))),
  maxCommentRatio: z.optional(z.number().check(z.minimum(0), z.maximum(1))),
  minCommentChurnLines: z.optional(z.int().check(z.minimum(1))),
  deadlineMs: z.optional(z.int().check(z.minimum(100))),
});

const ruleShape: Record<RuleId, z.ZodMiniOptional<typeof SeveritySchema>> = {
  "silent-errors/empty-catch": z.optional(SeveritySchema),
  "silent-errors/swallowed-error": z.optional(SeveritySchema),
  "diff-bloat/stray-debugger": z.optional(SeveritySchema),
  "diff-bloat/stray-debug-log": z.optional(SeveritySchema),
  "diff-bloat/excessive-comment-churn": z.optional(SeveritySchema),
  "anti-cheating/safety-suppression": z.optional(SeveritySchema),
  "anti-cheating/unsafe-type-cast": z.optional(SeveritySchema),
  "anti-cheating/skipped-test": z.optional(SeveritySchema),
  "anti-cheating/unimplemented-stub": z.optional(SeveritySchema),
};

export const RulesSchema = z.looseObject(ruleShape);

export const GardenerConfigSchema = z.looseObject({
  enabled: z.optional(z.boolean()),
  blockOn: z.optional(BlockOnSchema),
  maxStopRetries: z.optional(z.int().check(z.minimum(0))),
  ignore: z.optional(z.array(z.string())),
  allowCommentedCatch: z.optional(z.boolean()),
  limits: z.optional(LimitsSchema),
  rules: z.optional(RulesSchema),
});

export type ParsedGardenerConfig = z.infer<typeof GardenerConfigSchema>;

export type ConfigParseResult =
  | { ok: true; data: ParsedGardenerConfig }
  | { ok: false; error: string };

export function parseGardenerConfig(raw: unknown): ConfigParseResult {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "expected a JSON object" };
  }

  const parsed = GardenerConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    if (!first) {
      return { ok: false, error: "schema validation failed" };
    }
    const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
    return { ok: false, error: `${path}${first.message}` };
  }

  return { ok: true, data: parsed.data };
}
