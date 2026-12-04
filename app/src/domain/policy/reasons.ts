import type { Decision, JevKey, RoutingReason, StepName } from '../types';

/** Polish case data for routing reasons and conflicts. Kept in this one file. */

export const JUDGMENT_NAMES_PL: Record<JevKey, string> = {
  known_issue_match: 'Dopasowanie znanego problemu',
  user_caused_damage: 'Uszkodzenie z winy użytkownika',
  recommended_decision: 'Rekomendowana decyzja',
  next_step: 'Następny krok',
};

export const STEP_NAMES_PL: Record<StepName, string> = {
  image_analysis: 'Analiza zdjęcia',
  jev: 'Ocena Jev',
  agent: 'Propozycja decyzji',
};

export const DECISION_LABELS_PL: Record<Decision, string> = {
  accept: 'akceptację',
  reject: 'odrzucenie',
  partial_refund: 'częściowy zwrot',
};

const STATIC_TEXTS: Record<string, string> = {
  ORDER_UNVERIFIED: 'zamówienie niezweryfikowane',
  PARTIAL_REFUND: 'częściowy zwrot wymaga decyzji człowieka',
  R3_LATE: 'zwrot błędnie dostarczonego towaru po terminie 14 dni',
  C5_LATE: 'zgłoszenie szkody transportowej po terminie 14 dni',
  ASK_CUSTOMER: 'potrzebne dodatkowe informacje od klienta',
  JEV_SEND_TO_HUMAN: 'Jev zaleca przekazanie sprawy człowiekowi',
  PHOTO_NEEDS_DEFECT: 'potrzebne zdjęcie pokazujące usterkę',
  NO_DECISION: 'nie udało się wyprowadzić decyzji',
  DATE_CONDITION_NOT_MET: 'data zakupu nie spełnia warunku znanego problemu',
  NO_AGENT_PROPOSAL: 'brak jawnej propozycji agenta',
  AGENT_CONFLICT: 'agent wskazał konflikt między regułami, oceną Jev i opisem',
  AGENT_REQUESTED_HUMAN: 'agent zażądał weryfikacji przez człowieka',
  AGENT_REQUESTED_CUSTOMER_INFO: 'agent zażądał informacji od klienta',
};

export function reason(code: string): RoutingReason {
  if (code.startsWith('LOW_CONFIDENCE:')) {
    return { code, text: `niska pewność: ${JUDGMENT_NAMES_PL[code.slice(15) as JevKey]}` };
  }
  if (code.startsWith('STEP_SKIPPED:')) {
    return { code, text: `brak wyniku kroku ${STEP_NAMES_PL[code.slice(13) as StepName]}` };
  }
  return { code, text: STATIC_TEXTS[code] as string };
}

export function notCompletedReason(status: string | null): RoutingReason {
  return { code: 'R6_NOT_COMPLETED', text: `zamówienie nie zostało zrealizowane (status: ${status ?? 'brak'})` };
}

export function conflictText(agent: Decision, other: Decision, hard: boolean): string {
  return `Agent zaproponował ${DECISION_LABELS_PL[agent]}, ${hard ? 'reguła nadrzędna' : 'polityka wskazuje'} ${DECISION_LABELS_PL[other]}`;
}
