import { COMPLAINT_REASONS, EQUIPMENT_CATEGORIES, RETURN_REASONS, type ReasonCategory } from '@/domain/types';
import { EQUIPMENT_LABELS, REASON_LABELS } from '@/lib/messages-pl';
import { getConfig } from '@/server/config';
import { handle } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reasons = (values: readonly ReasonCategory[]) => values.map((value) => ({ value, label: REASON_LABELS[value] }));

export function GET(): Promise<Response> {
  return handle(() => {
    const config = getConfig();
    return Response.json({
      businessDate: config.businessDate,
      categories: EQUIPMENT_CATEGORIES.map((value) => ({ value, label: EQUIPMENT_LABELS[value] })),
      reasonCategories: { complaint: reasons(COMPLAINT_REASONS), return: reasons(RETURN_REASONS) },
      maxUploadBytes: config.imageMaxUploadBytes,
      acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
  });
}
