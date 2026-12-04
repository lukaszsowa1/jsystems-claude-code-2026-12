import { compareIso } from '../dates';
import type { KnownIssueClassification, Remedy } from '../types';

export type KnownIssue = {
  issueId: string;
  productId: number;
  productName: string;
  cardFile: string;
  classification: KnownIssueClassification;
  remedy: Remedy;
  dateCondition: { kind: 'purchasedOnOrAfter' | 'purchasedOnOrBefore'; date: string } | null;
  cardQuote: string;
};

export type ProductCard = { productId: number; productName: string; cardFile: string };

export const PRODUCT_CARDS: readonly ProductCard[] = [
  { productId: 1, productName: 'Nexon X15', cardFile: 'nexon-x15.md' },
  { productId: 2, productName: 'Nexon X13 Air', cardFile: 'nexon-x13-air.md' },
  { productId: 3, productName: 'Aurix ProBook 14', cardFile: 'aurix-probook-14.md' },
  { productId: 4, productName: 'Velar Slim 17', cardFile: 'velar-slim-17.md' },
  { productId: 5, productName: 'Pixelon P9 Pro', cardFile: 'pixelon-p9-pro.md' },
  { productId: 6, productName: 'Pixelon P9 Lite', cardFile: 'pixelon-p9-lite.md' },
  { productId: 7, productName: 'Nexon Tab S8', cardFile: 'nexon-tab-s8.md' },
  { productId: 8, productName: 'Aurix View 27Q', cardFile: 'aurix-view-27q.md' },
  { productId: 9, productName: 'SonicWave ANC 700', cardFile: 'sonicwave-anc-700.md' },
  { productId: 10, productName: 'Velar Watch 2', cardFile: 'velar-watch-2.md' },
  { productId: 11, productName: 'PrimeLink AX6 Router', cardFile: 'primelink-ax6-router.md' },
  { productId: 12, productName: 'Nexon X15 Creator', cardFile: 'nexon-x15-creator.md' },
];

function issue(
  issueId: string,
  productId: number,
  classification: KnownIssueClassification,
  remedy: Remedy,
  dateCondition: KnownIssue['dateCondition'],
  cardQuote: string,
): KnownIssue {
  const card = PRODUCT_CARDS.find((c) => c.productId === productId);
  if (!card) throw new Error(`No product card for product ${productId}`);
  return {
    issueId,
    productId,
    productName: card.productName,
    cardFile: card.cardFile,
    classification,
    remedy,
    dateCondition,
    cardQuote,
  };
}

export const KNOWN_ISSUES: readonly KnownIssue[] = [
  issue(
    'nexon-x15-battery',
    1,
    'qualifying',
    'battery_or_device_replacement',
    { kind: 'purchasedOnOrAfter', date: '2025-10-01' },
    'Znany problem: w partiach produkcyjnych 2025-Q4 i 2026 przyspieszona degradacja ogniwa baterii - objawy: spadek do <60% pojemnosci w 6 miesiecy, nagle wylaczenia przy 20-30% wskazania. Reklamacje z tym objawem kwalifikuja sie do wymiany baterii lub urzadzenia w ramach gwarancji.',
  ),
  issue(
    'nexon-x15-creator-battery-not-affected',
    12,
    'informational',
    'none',
    null,
    'Wariant Creator NIE jest objety problemem baterii modelu X15 (inne ogniwo, 80 Wh).',
  ),
  issue(
    'aurix-probook-14-oled-flicker',
    3,
    'not_qualifying',
    'firmware_update',
    null,
    'Sporadyczne migotanie ekranu OLED przy 90 Hz po aktualizacji sterownika 31.0.101 - usuwane aktualizacja firmware, nie kwalifikuje sie jako wada sprzetowa.',
  ),
  issue(
    'aurix-view-27q-dead-subpixels',
    8,
    'not_qualifying',
    'within_norm',
    null,
    'Do 3 martwych subpikseli miesci sie w normie ISO - nie kwalifikuje sie do reklamacji.',
  ),
  issue(
    'pixelon-p9-pro-back-glass',
    5,
    'user_damage',
    'paid_repair_offer',
    null,
    'Szklo tylne podatne na pekniecia przy upadku z <1 m - uszkodzenie mechaniczne, nie podlega gwarancji, mozliwa platna naprawa.',
  ),
  issue(
    'velar-watch-2-diving',
    10,
    'user_damage',
    'none',
    null,
    'Uszczelnienie 5 ATM - uszkodzenia po nurkowaniu z aparatura nie podlegaja gwarancji.',
  ),
  issue(
    'sonicwave-anc-700-earcup-crackle',
    9,
    'qualifying',
    'unit_replacement',
    { kind: 'purchasedOnOrBefore', date: '2024-10-31' },
    'Pierwsze partie (do 2024-10): trzeszczenie prawej sluchawki przy ANC - wada uznawana, wymiana na nowy egzemplarz.',
  ),
  issue(
    'nexon-x13-air-hinges',
    2,
    'informational',
    'none',
    null,
    'Zawiasy wrazliwe na otwieranie za rog pokrywy.',
  ),
  issue(
    'nexon-tab-s8-stylus-separate',
    7,
    'informational',
    'none',
    null,
    'Rysik sprzedawany osobno - brak rysika nie jest brakiem kompletu.',
  ),
];

export function cardForProduct(productId: number): ProductCard | null {
  return PRODUCT_CARDS.find((c) => c.productId === productId) ?? null;
}

export function issuesForProduct(productId: number): KnownIssue[] {
  return KNOWN_ISSUES.filter((i) => i.productId === productId);
}

export function evaluateDateCondition(
  issue: KnownIssue,
  purchaseDateIso: string,
): boolean | 'not_applicable' {
  const cond = issue.dateCondition;
  if (!cond) return 'not_applicable';
  const cmp = compareIso(purchaseDateIso, cond.date);
  return cond.kind === 'purchasedOnOrAfter' ? cmp >= 0 : cmp <= 0;
}
