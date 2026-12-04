import { z } from 'zod';
import {
  KnownIssueClassificationSchema,
  OrderStateSchema,
  RemedySchema,
  RuleIdSchema,
  RuleStatusSchema,
} from './enums';

export const OrderWarningSchema = z.object({
  field: z.enum(['category', 'model', 'purchaseDate']),
  formValue: z.string(),
  orderValue: z.string(),
});
export type OrderWarning = z.infer<typeof OrderWarningSchema>;

export const HistoryEntrySchema = z.object({
  date: z.string(),
  productName: z.string(),
  type: z.enum(['complaint', 'return']),
  reasonCategory: z.string(),
  decision: z.string(),
  source: z.enum(['historical', 'app']),
});
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

export const CaseFactsSchema = z.object({
  orderState: OrderStateSchema,
  orderNumberInput: z.string().nullable(),
  orderId: z.number().nullable(),
  orderStatus: z.string().nullable(),
  orderDate: z.string().nullable(),
  customerId: z.number().nullable(),
  customerName: z.string().nullable(),
  productId: z.number().nullable(),
  productName: z.string().nullable(),
  productCategory: z.string().nullable(),
  effectivePurchaseDate: z.string(),
  orderWarnings: z.array(OrderWarningSchema),
  history: z.object({ count: z.number(), last: z.array(HistoryEntrySchema) }),
});
export type CaseFacts = z.infer<typeof CaseFactsSchema>;

export const RuleItemSchema = z.object({
  ruleId: RuleIdSchema,
  status: RuleStatusSchema,
  code: z.string(),
  value: z.union([z.string(), z.number()]).nullable(),
  labelPl: z.string(),
});
export type RuleItem = z.infer<typeof RuleItemSchema>;

export const KnownIssueResultSchema = z.object({
  issueId: z.string(),
  productId: z.number(),
  cardFile: z.string(),
  classification: KnownIssueClassificationSchema,
  remedy: RemedySchema,
  dateCondition: z.object({ kind: z.enum(['purchasedOnOrAfter', 'purchasedOnOrBefore']), date: z.string() }).nullable(),
  dateConditionMet: z.union([z.boolean(), z.literal('not_applicable')]),
  cardQuote: z.string(),
});
export type KnownIssueResult = z.infer<typeof KnownIssueResultSchema>;

export const RuleResultsSchema = z.object({
  businessDate: z.string(),
  effectivePurchaseDate: z.string(),
  items: z.array(RuleItemSchema),
  knownIssues: z.array(KnownIssueResultSchema),
  derived: z.object({
    orderState: OrderStateSchema,
    orderStatus: z.string().nullable(),
    daysSincePurchase: z.number(),
    returnWindow: z.enum(['open', 'closed', 'not_applicable']),
    warranty: z.enum(['active', 'expired']),
    transportWindow: z.enum(['within', 'outside', 'not_applicable']),
    productCard: z.enum(['present', 'absent', 'product_unknown']),
  }),
});
export type RuleResults = z.infer<typeof RuleResultsSchema>;
