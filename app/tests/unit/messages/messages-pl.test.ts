import { describe, expect, it } from 'vitest';
import {
  CASE_INPUT_ERROR_CODES,
  COMPLAINT_REASONS,
  EQUIPMENT_CATEGORIES,
  REASON_CATEGORIES,
  RETURN_REASONS,
} from '@/domain/types';
import {
  EQUIPMENT_LABELS,
  REASON_LABELS,
  caseInputErrorMessage,
  t,
} from '@/lib/messages-pl';

describe('PRD-quoted strings (exact text)', () => {
  it('AC-03 description required', () => {
    expect(caseInputErrorMessage('DESCRIPTION_REQUIRED', '2026-07-01')).toBe('Opis jest wymagany dla reklamacji');
  });

  it('AC-04 purchase date in future is a function of the business date', () => {
    expect(t.PURCHASE_DATE_IN_FUTURE('2026-07-01')).toBe(
      'Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)',
    );
    expect(caseInputErrorMessage('PURCHASE_DATE_IN_FUTURE', '2026-07-01')).toBe(
      'Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)',
    );
  });

  it('AC-05 unsupported format and file size', () => {
    expect(t.UNSUPPORTED_IMAGE).toBe('Dozwolone formaty: JPEG, PNG, WebP');
    expect(t.FILE_TOO_LARGE).toBe('Plik przekracza limit 10 MB');
  });

  it('AC-07 / AC-10 order not found', () => {
    expect(t.ORDER_NOT_FOUND(123456)).toBe('Nie znaleziono zamówienia 123456');
    expect(t.ORDER_NOT_FOUND_PANEL).toBe('Nie znaleziono zamówienia — decyzja na podstawie danych z formularza');
  });

  it('AC-44 step failure and AC-45 skipped reason', () => {
    expect(t.STEP_FAILED('Ocena Jev')).toBe('Krok Ocena Jev nie powiódł się');
    expect(t.STEP_SKIPPED_REASON('Analiza zdjęcia')).toBe('brak wyniku kroku Analiza zdjęcia');
  });

  it('polish step names', () => {
    expect(t.STEP_LABELS.image_analysis).toBe('Analiza zdjęcia');
    expect(t.STEP_LABELS.jev).toBe('Ocena Jev');
    expect(t.STEP_LABELS.agent).toBe('Propozycja decyzji');
    expect(t.STEP_NAME_RULES).toBe('Reguły');
    expect(t.STEP_NAME_ORDER).toBe('Weryfikacja zamówienia');
  });

  it('AC-45 / AC-46 agent and chat errors', () => {
    expect(t.AGENT_UNAVAILABLE).toBe('Asystent jest niedostępny — podejmij decyzję ręcznie');
    expect(t.CHAT_FAILED).toBe('Nie udało się uzyskać odpowiedzi. Spróbuj ponownie.');
  });

  it('AC-33 routing labels', () => {
    expect(t.ROUTING_LABELS.ready).toBe('Gotowe do zatwierdzenia');
    expect(t.ROUTING_LABELS.human).toBe('Wymaga weryfikacji przez człowieka');
    expect(t.ROUTING_LABELS.customer_info).toBe('Potrzebne informacje od klienta');
  });

  it('AC-26 low confidence, AC-38 revision, AC-28 hard-rule conflict', () => {
    expect(t.LOW_CONFIDENCE).toBe('niska pewność');
    expect(t.REVISED_PROPOSAL).toBe('Zmieniona propozycja');
    expect(t.HARD_RULE_CONFLICT('RETURN_WINDOW', 'accept')).toBe(
      'Reguła nadrzędna: RETURN_WINDOW; Jev rekomendował: accept',
    );
  });

  it('AC-18 product card texts', () => {
    expect(t.NO_CARD).toBe('brak karty produktu — brak danych o znanych problemach');
  });

  it('AC-17 / AC-16 order texts', () => {
    expect(t.ORDER_UNVERIFIED).toBe('zamówienie niezweryfikowane');
    expect(t.ORDER_NOT_COMPLETED('cancelled')).toBe('zamówienie nie zostało zrealizowane (status: cancelled)');
  });

  it('mandatory AI notice', () => {
    expect(t.MANDATORY_NOTICE).toBe('To jest propozycja decyzji przygotowana przez AI. Ostateczną decyzję podejmuje pracownik.');
  });

  it('empty states and hints', () => {
    expect(t.CASE_LIST_EMPTY).toBe('Brak zgłoszeń. Utwórz pierwsze zgłoszenie.');
    expect(t.ORDER_HINT).toBe('Podaj numer zamówienia, aby wczytać dane (opcjonalnie)');
    expect(t.STATS_EMPTY).toBe('Brak zamkniętych zgłoszeń');
  });

  it('business date chip', () => {
    expect(t.BUSINESS_DATE_CHIP('2026-07-01')).toBe('Data biznesowa: 2026-07-01');
  });

  it('AC-61 / AC-63 analytics texts', () => {
    expect(t.SQL_ONLY_SELECT).toBe('Dozwolone są tylko pojedyncze zapytania SELECT');
    expect(t.ANALYTICS_FAILED).toBe('Nie udało się odpowiedzieć na to pytanie');
  });
});

describe('case input error codes', () => {
  it('every CASE_INPUT_ERROR_CODES code has a non-empty Polish message', () => {
    for (const code of CASE_INPUT_ERROR_CODES) {
      const message = caseInputErrorMessage(code, '2026-07-01');
      expect(message, code).toEqual(expect.any(String));
      expect(message.trim().length, code).toBeGreaterThan(0);
      expect(message, code).not.toBe(code);
    }
  });

  it('sample messages for codes the PRD does not quote', () => {
    expect(caseInputErrorMessage('MODEL_REQUIRED', '2026-07-01')).toBe('Podaj nazwę modelu');
    expect(t.OVERRIDE_REASON_TOO_SHORT).toBe('Powód musi mieć co najmniej 10 znaków');
  });
});

describe('labels', () => {
  it('all 9 reason categories are labelled with ADR-003 section 3.2 texts', () => {
    expect(REASON_CATEGORIES).toHaveLength(9);
    expect(REASON_LABELS).toEqual({
      'battery issue': 'Problem z baterią',
      'connectivity issues': 'Problemy z łącznością',
      'damaged in transport': 'Uszkodzenie w transporcie',
      'manufacturing defect': 'Wada fabryczna',
      'performance issues': 'Problemy z wydajnością',
      'screen defect': 'Wada ekranu',
      'changed mind': 'Zmiana decyzji',
      'does not meet expectations': 'Nie spełnia oczekiwań',
      'wrong item delivered': 'Dostarczono niewłaściwy produkt',
    });
    for (const r of [...COMPLAINT_REASONS, ...RETURN_REASONS]) {
      expect(REASON_LABELS[r], r).toEqual(expect.any(String));
    }
  });

  it('all 7 equipment categories are labelled', () => {
    expect(EQUIPMENT_CATEGORIES).toHaveLength(7);
    expect(EQUIPMENT_LABELS).toEqual({
      laptop: 'Laptop',
      smartphone: 'Smartfon',
      tablet: 'Tablet',
      monitor: 'Monitor',
      headphones: 'Słuchawki',
      smartwatch: 'Smartwatch',
      router: 'Router',
    });
  });

  it('case types, decisions, decision sources and order statuses', () => {
    expect(t.CASE_TYPE_LABELS).toEqual({ complaint: 'Reklamacja', return: 'Zwrot' });
    expect(t.DECISION_LABELS).toEqual({ accept: 'Uznanie', reject: 'Odrzucenie', partial_refund: 'Częściowy zwrot' });
    expect(t.DECISION_SOURCE_LABELS).toEqual({ ai: 'AI', human: 'pracownik' });
    expect(t.ORDER_STATUS_LABELS).toEqual({ completed: 'zrealizowane', cancelled: 'anulowane', pending: 'oczekujące' });
  });

  it('every outcome has a Polish label', () => {
    const outcomes = [
      'refund',
      'repair',
      'replacement',
      'battery_or_device_replacement',
      'unit_replacement',
      'paid_repair_offer',
      'firmware_update',
      'none',
    ] as const;
    for (const o of outcomes) {
      expect(t.OUTCOME_LABELS[o], o).toEqual(expect.any(String));
    }
  });
});
