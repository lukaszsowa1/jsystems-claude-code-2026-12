// All UI and error strings in Polish, keyed by code (ADR-000 D-08, ADR-003 section 3).
// Framework-free: importable by server and client code. No i18n framework.
import {
  CASE_INPUT_ERROR_CODES,
  type CaseType,
  type Decision,
  type EquipmentCategory,
  type ReasonCategory,
  type Routing,
  type StepName,
} from '@/domain/types';

type CaseInputErrorCode = (typeof CASE_INPUT_ERROR_CODES)[number];

export const REASON_LABELS: Record<ReasonCategory, string> = {
  'battery issue': 'Problem z baterią',
  'connectivity issues': 'Problemy z łącznością',
  'damaged in transport': 'Uszkodzenie w transporcie',
  'manufacturing defect': 'Wada fabryczna',
  'performance issues': 'Problemy z wydajnością',
  'screen defect': 'Wada ekranu',
  'changed mind': 'Zmiana decyzji',
  'does not meet expectations': 'Nie spełnia oczekiwań',
  'wrong item delivered': 'Dostarczono niewłaściwy produkt',
};

export const EQUIPMENT_LABELS: Record<EquipmentCategory, string> = {
  laptop: 'Laptop',
  smartphone: 'Smartfon',
  tablet: 'Tablet',
  monitor: 'Monitor',
  headphones: 'Słuchawki',
  smartwatch: 'Smartwatch',
  router: 'Router',
};

const CASE_TYPE_LABELS: Record<CaseType, string> = {
  complaint: 'Reklamacja',
  return: 'Zwrot',
};

const DECISION_LABELS: Record<Decision, string> = {
  accept: 'Uznanie',
  reject: 'Odrzucenie',
  partial_refund: 'Częściowy zwrot',
};

const OUTCOME_LABELS = {
  refund: 'Zwrot środków',
  repair: 'Naprawa',
  replacement: 'Wymiana',
  battery_or_device_replacement: 'Wymiana baterii lub urządzenia',
  unit_replacement: 'Wymiana egzemplarza',
  paid_repair_offer: 'Płatna naprawa (oferta)',
  firmware_update: 'Aktualizacja oprogramowania',
  none: 'Brak świadczenia',
} as const;

const ORDER_STATUS_LABELS = {
  completed: 'zrealizowane',
  cancelled: 'anulowane',
  pending: 'oczekujące',
} as const;

const DECISION_SOURCE_LABELS = {
  ai: 'AI',
  human: 'pracownik',
} as const;

const ROUTING_LABELS: Record<Routing, string> = {
  ready: 'Gotowe do zatwierdzenia',
  human: 'Wymaga weryfikacji przez człowieka',
  customer_info: 'Potrzebne informacje od klienta',
};

const STEP_LABELS: Record<StepName, string> = {
  image_analysis: 'Analiza zdjęcia',
  jev: 'Ocena Jev',
  agent: 'Propozycja decyzji',
};

export const t = {
  // Case form and photo (AC-03, AC-04, AC-05)
  DESCRIPTION_REQUIRED: 'Opis jest wymagany dla reklamacji',
  PURCHASE_DATE_IN_FUTURE: (businessDate: string) =>
    `Data zakupu nie może być późniejsza niż data bieżąca (${businessDate})`,
  UNSUPPORTED_IMAGE: 'Dozwolone formaty: JPEG, PNG, WebP',
  FILE_TOO_LARGE: 'Plik przekracza limit 10 MB',

  // Orders (AC-07, AC-10, AC-16, AC-17, AC-18)
  ORDER_NOT_FOUND: (orderNumber: number | string) => `Nie znaleziono zamówienia ${orderNumber}`,
  ORDER_NOT_FOUND_PANEL: 'Nie znaleziono zamówienia — decyzja na podstawie danych z formularza',
  ORDER_NOT_COMPLETED: (status: string) => `zamówienie nie zostało zrealizowane (status: ${status})`,
  ORDER_UNVERIFIED: 'zamówienie niezweryfikowane',
  NO_CARD: 'brak karty produktu — brak danych o znanych problemach',
  ORDER_HINT: 'Podaj numer zamówienia, aby wczytać dane (opcjonalnie)',

  // Pipeline steps (AC-44, AC-45)
  STEP_FAILED: (step: string) => `Krok ${step} nie powiódł się`,
  STEP_SKIPPED_REASON: (step: string) => `brak wyniku kroku ${step}`,
  STEP_LABELS,
  STEP_NAME_ORDER: 'Weryfikacja zamówienia',
  STEP_NAME_RULES: 'Reguły',

  // Chat and agent (AC-45, AC-46)
  AGENT_UNAVAILABLE: 'Asystent jest niedostępny — podejmij decyzję ręcznie',
  CHAT_FAILED: 'Nie udało się uzyskać odpowiedzi. Spróbuj ponownie.',
  MANDATORY_NOTICE: 'To jest propozycja decyzji przygotowana przez AI. Ostateczną decyzję podejmuje pracownik.',

  // Decision panel (AC-26, AC-28, AC-33, AC-38)
  ROUTING_LABELS,
  LOW_CONFIDENCE: 'niska pewność',
  REVISED_PROPOSAL: 'Zmieniona propozycja',
  HARD_RULE_CONFLICT: (rule: string, jevDecision: string) =>
    `Reguła nadrzędna: ${rule}; Jev rekomendował: ${jevDecision}`,

  // Override dialog
  OVERRIDE_REASON_TOO_SHORT: 'Powód musi mieć co najmniej 10 znaków',

  // Lists, headers, stats
  CASE_LIST_EMPTY: 'Brak zgłoszeń. Utwórz pierwsze zgłoszenie.',
  BUSINESS_DATE_CHIP: (date: string) => `Data biznesowa: ${date}`,
  STATS_EMPTY: 'Brak zamkniętych zgłoszeń',

  // Analytics (AC-61, AC-63)
  SQL_ONLY_SELECT: 'Dozwolone są tylko pojedyncze zapytania SELECT',
  ANALYTICS_FAILED: 'Nie udało się odpowiedzieć na to pytanie',

  // Labels
  REASON_LABELS,
  EQUIPMENT_LABELS,
  CASE_TYPE_LABELS,
  DECISION_LABELS,
  OUTCOME_LABELS,
  ORDER_STATUS_LABELS,
  DECISION_SOURCE_LABELS,
} as const;

/** Polish message for every case-input Zod issue code (T05 CASE_INPUT_ERROR_CODES). */
const CASE_INPUT_MESSAGES: Record<CaseInputErrorCode, (businessDate: string) => string> = {
  TYPE_REQUIRED: () => 'Wybierz typ zgłoszenia',
  REASON_REQUIRED: () => 'Wybierz powód zgłoszenia',
  REASON_INCOMPATIBLE: () => 'Wybrany powód nie pasuje do typu zgłoszenia',
  CATEGORY_REQUIRED: () => 'Wybierz kategorię sprzętu',
  MODEL_REQUIRED: () => 'Podaj nazwę modelu',
  PURCHASE_DATE_REQUIRED: () => 'Podaj datę zakupu',
  PURCHASE_DATE_IN_FUTURE: (businessDate) => t.PURCHASE_DATE_IN_FUTURE(businessDate),
  DESCRIPTION_REQUIRED: () => t.DESCRIPTION_REQUIRED,
  DESCRIPTION_TOO_LONG: () => 'Opis może mieć co najwyżej 2000 znaków',
  ORDER_NUMBER_INVALID: () => 'Numer zamówienia może mieć od 1 do 9 cyfr',
};

/** Returns the Polish message for a case-input error code. Throws for unknown codes. */
export function caseInputErrorMessage(code: CaseInputErrorCode, businessDate: string): string {
  const message = CASE_INPUT_MESSAGES[code];
  if (!message) throw new Error(`Brak komunikatu dla kodu: ${code}`);
  return message(businessDate);
}
