// Case creation (ADR-002 sequence "case creation transaction"): validate, compress, resolve facts,
// run rules and the initial policy (no Jev yet), persist atomically. No model calls here.
import { decide } from '@/domain/policy';
import { evaluateRules } from '@/domain/rules';
import {
  buildCaseInputSchema,
  CASE_INPUT_ERROR_CODES,
  type OrderWarning,
  type ReasonCategory,
  type RuleResults,
  type StepName,
  type StepStatus,
} from '@/domain/types';
import { caseInputErrorMessage, t } from '@/lib/messages-pl';
import { configSnapshot, getConfig, thresholds, type Config } from '@/server/config';
import { createCase } from '@/server/db';
import { resolveFacts } from '@/server/facts';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';
import { compressImage, ImageError } from '@/server/images';

export interface CreateCaseResult {
  caseId: number;
  caseNumber: string;
  ruleResults: RuleResults;
  orderWarnings: OrderWarning[];
  /** AC-10: panel text when the order number was not found, otherwise null. */
  panelWarning: string | null;
}

const PHOTO_REQUIRED = 'Dodaj zdjęcie';
const INVALID_PRODUCT = 'Wybierz produkt z zamówienia';
const FALLBACK_FIELD_ERROR = 'Nieprawidłowa wartość';
const KNOWN_CODES: readonly string[] = CASE_INPUT_ERROR_CODES;
const PENDING_STEPS: Record<StepName, StepStatus> = { image_analysis: 'pending', jev: 'pending', agent: 'pending' };

function text(form: FormData, key: string): string | undefined {
  const v = form.get(key);
  return typeof v === 'string' ? v : undefined;
}

export async function createCaseFromForm(db: Db, form: FormData, config: Config = getConfig()): Promise<CreateCaseResult> {
  const businessDate = config.businessDate;
  const fields: Record<string, string> = {};

  const rawProductId = text(form, 'productId')?.trim();
  let productId: number | undefined;
  if (rawProductId) {
    if (/^\d{1,9}$/.test(rawProductId) && Number(rawProductId) > 0) productId = Number(rawProductId);
    else fields.productId = INVALID_PRODUCT;
  }

  const parsed = buildCaseInputSchema(businessDate).safeParse({
    type: text(form, 'type'),
    reasonCategory: text(form, 'reasonCategory'),
    orderNumber: text(form, 'orderNumber'),
    productId,
    category: text(form, 'category'),
    model: text(form, 'model'),
    purchaseDate: text(form, 'purchaseDate'),
    description: text(form, 'description'),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? 'form');
      if (fields[field]) continue;
      fields[field] = KNOWN_CODES.includes(issue.message)
        ? caseInputErrorMessage(issue.message as (typeof CASE_INPUT_ERROR_CODES)[number], businessDate)
        : FALLBACK_FIELD_ERROR;
    }
  }

  const photo = form.get('photo');
  if (!(photo instanceof File) || photo.size === 0) fields.photo = PHOTO_REQUIRED;

  if (!parsed.success || Object.keys(fields).length > 0 || !(photo instanceof File)) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Formularz zawiera błędy', fields);
  }
  const input = parsed.data;

  let image;
  try {
    image = await compressImage(new Uint8Array(await photo.arrayBuffer()), {
      maxUploadBytes: config.imageMaxUploadBytes,
      maxDimension: config.imageMaxDimension,
      jpegQuality: config.imageJpegQuality,
    });
  } catch (e) {
    if (e instanceof ImageError) {
      if (e.code === 'FILE_TOO_LARGE') throw new ApiError(413, 'FILE_TOO_LARGE', t.FILE_TOO_LARGE);
      throw new ApiError(415, 'UNSUPPORTED_IMAGE', t.UNSUPPORTED_IMAGE);
    }
    throw e;
  }

  const reason = input.reasonCategory as ReasonCategory; // validated by isReasonCompatible
  const { facts, productKnown } = resolveFacts(db, input);
  const ruleResults = evaluateRules(
    {
      orderState: facts.orderState,
      orderStatus: facts.orderStatus,
      productId: facts.productId,
      effectivePurchaseDate: facts.effectivePurchaseDate,
      caseType: input.type,
      reasonCategory: reason,
      productKnown,
    },
    businessDate,
  );
  const policyOutcome = decide({
    caseType: input.type,
    reasonCategory: input.reasonCategory,
    rules: ruleResults,
    jev: null,
    imageAnalysis: null,
    steps: PENDING_STEPS,
    thresholds: thresholds(config),
  });

  const created = createCase(
    db,
    {
      businessDate,
      type: input.type,
      reasonCategory: reason,
      orderNumberInput: facts.orderNumberInput,
      orderState: facts.orderState,
      orderId: facts.orderId,
      productId: facts.productId,
      customerId: facts.customerId,
      formCategory: input.category,
      formModel: input.model,
      formPurchaseDate: input.purchaseDate,
      effectivePurchaseDate: facts.effectivePurchaseDate,
      description: input.description ?? '',
      image: {
        jpeg: image.jpeg,
        originalType: image.originalType,
        originalBytes: image.originalBytes,
        width: image.width,
        height: image.height,
        bytes: image.bytes,
      },
      configSnapshot: configSnapshot(config),
    },
    { facts, results: ruleResults, trigger: 'created' },
    policyOutcome,
  );

  return {
    caseId: created.id,
    caseNumber: created.caseNumber,
    ruleResults,
    orderWarnings: facts.orderWarnings,
    panelWarning: facts.orderState === 'not_found' ? t.ORDER_NOT_FOUND_PANEL : null,
  };
}
