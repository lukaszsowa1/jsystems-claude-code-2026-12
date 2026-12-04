import { z } from 'zod';
import { compareIso, isIsoDate } from '../dates';
import { CASE_TYPES, EQUIPMENT_CATEGORIES, isReasonCompatible } from './enums';

/** Machine codes carried as Zod issue messages; Polish text lives in lib/messages-pl. */
export const CASE_INPUT_ERROR_CODES = [
  'TYPE_REQUIRED',
  'REASON_REQUIRED',
  'REASON_INCOMPATIBLE',
  'CATEGORY_REQUIRED',
  'MODEL_REQUIRED',
  'PURCHASE_DATE_REQUIRED',
  'PURCHASE_DATE_IN_FUTURE',
  'DESCRIPTION_REQUIRED',
  'DESCRIPTION_TOO_LONG',
  'ORDER_NUMBER_INVALID',
] as const;

export function buildCaseInputSchema(businessDate: string) {
  return z
    .object({
      type: z.enum(CASE_TYPES, { error: 'TYPE_REQUIRED' }),
      reasonCategory: z.string({ error: 'REASON_REQUIRED' }).min(1, 'REASON_REQUIRED'),
      orderNumber: z
        .string()
        .trim()
        .transform((s) => (s === '' ? undefined : s))
        .pipe(z.string().regex(/^\d{1,9}$/, 'ORDER_NUMBER_INVALID').optional())
        .optional(),
      productId: z.number().int().positive().optional(),
      category: z.enum(EQUIPMENT_CATEGORIES, { error: 'CATEGORY_REQUIRED' }),
      model: z.string({ error: 'MODEL_REQUIRED' }).trim().min(1, 'MODEL_REQUIRED').max(200, 'MODEL_REQUIRED'),
      purchaseDate: z.string({ error: 'PURCHASE_DATE_REQUIRED' }).superRefine((s, ctx) => {
        if (!isIsoDate(s)) ctx.addIssue({ code: 'custom', message: 'PURCHASE_DATE_REQUIRED' });
        else if (compareIso(s, businessDate) > 0) ctx.addIssue({ code: 'custom', message: 'PURCHASE_DATE_IN_FUTURE' });
      }),
      description: z.string().trim().max(2000, 'DESCRIPTION_TOO_LONG').optional(),
    })
    .superRefine((v, ctx) => {
      if (!isReasonCompatible(v.type, v.reasonCategory)) {
        ctx.addIssue({ code: 'custom', message: 'REASON_INCOMPATIBLE', path: ['reasonCategory'] });
      }
      if (v.type === 'complaint' && (v.description ?? '').length < 10) {
        ctx.addIssue({ code: 'custom', message: 'DESCRIPTION_REQUIRED', path: ['description'] });
      }
    });
}

export type CaseInput = z.infer<ReturnType<typeof buildCaseInputSchema>>;
