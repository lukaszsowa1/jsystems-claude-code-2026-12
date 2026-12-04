import { z } from 'zod';
import { JEV_KEYS, JevKeySchema } from './enums';

const Unit = z.number().min(0).max(1);

export const ThresholdsSchema = z.record(JevKeySchema, Unit);
export type Thresholds = z.infer<typeof ThresholdsSchema>;

export const JevJudgmentSchema = z.object({
  key: JevKeySchema,
  asked: z.boolean(),
  value: z.union([z.boolean(), z.string()]).nullable(),
  probability: z.number().nullable(),
  distribution: z.record(z.string(), z.number()).nullable(),
  confidence: z.number().nullable(),
  threshold: z.number(),
  belowThreshold: z.boolean(),
});
export type JevJudgment = z.infer<typeof JevJudgmentSchema>;

export const JevRunResultSchema = z.object({
  version: z.number(),
  modelRequested: z.string(),
  modelSnapshot: z.string(),
  requestId: z.string(),
  costUsd: z.number().nullable(),
  judgments: z
    .array(JevJudgmentSchema)
    .length(JEV_KEYS.length)
    .refine((js) => js.every((j, i) => j.key === JEV_KEYS[i]), 'judgments must follow JEV_KEYS order'),
});
export type JevRunResult = z.infer<typeof JevRunResultSchema>;
