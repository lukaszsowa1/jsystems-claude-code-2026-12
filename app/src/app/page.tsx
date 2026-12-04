import { CaseForm, type FormMeta } from '@/components/case-form/CaseForm';
import { COMPLAINT_REASONS, EQUIPMENT_CATEGORIES, RETURN_REASONS, type ReasonCategory } from '@/domain/types';
import { EQUIPMENT_LABELS, REASON_LABELS } from '@/lib/messages-pl';
import { getConfig } from '@/server/config';

export const dynamic = 'force-dynamic';

const reasons = (values: readonly ReasonCategory[]) => values.map((value) => ({ value, label: REASON_LABELS[value] }));

// Same data as GET /api/meta, read directly on the server (pages may import src/server).
export default function NewCasePage() {
  const config = getConfig();
  const meta: FormMeta = {
    businessDate: config.businessDate,
    categories: EQUIPMENT_CATEGORIES.map((value) => ({ value, label: EQUIPMENT_LABELS[value] })),
    reasonCategories: { complaint: reasons(COMPLAINT_REASONS), return: reasons(RETURN_REASONS) },
    maxUploadBytes: config.imageMaxUploadBytes,
    acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'],
  };
  return <CaseForm meta={meta} />;
}
