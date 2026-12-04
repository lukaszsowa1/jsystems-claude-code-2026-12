// Shared chat message type (ADR-001 section 3.8, ADR-003). Importable by client code: no server imports.
import type { UIMessage } from 'ai';
import type { ProposalRecord } from '@/domain/types';

/** `data-proposal` carries the stored, reconciled proposal; `data-panel` is a transient hint to refetch the case panel. */
export type ChatUIMessage = UIMessage<
  unknown,
  { proposal: ProposalRecord & { isRevision: boolean }; panel: { refresh: true } }
>;
