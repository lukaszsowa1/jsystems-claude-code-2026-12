import { addCalendarMonths, daysBetween } from '../dates';
import { cardForProduct, evaluateDateCondition, issuesForProduct } from '../known-issues';
import type {
  CaseFacts,
  CaseType,
  KnownIssueResult,
  ReasonCategory,
  RuleItem,
  RuleResults,
} from '../types';

export type RuleFacts = Pick<CaseFacts, 'orderState' | 'orderStatus' | 'productId' | 'effectivePurchaseDate'> & {
  caseType: CaseType;
  reasonCategory: ReasonCategory;
  productKnown: boolean;
};

const WINDOW_DAYS = 14;
const WARRANTY_MONTHS = 24;
const NO_CARD_LABEL = 'brak karty produktu — brak danych o znanych problemach';

type Derived = RuleResults['derived'];

function orderItem(facts: RuleFacts): RuleItem {
  const { orderState, orderStatus } = facts;
  switch (orderState) {
    case 'verified_completed':
      return {
        ruleId: 'ORDER',
        status: 'pass',
        code: orderState,
        value: orderStatus,
        labelPl: 'Zamówienie zweryfikowane — zrealizowane',
      };
    case 'verified_not_completed':
      return {
        ruleId: 'ORDER',
        status: 'fail',
        code: orderState,
        value: orderStatus,
        labelPl: `Zamówienie zweryfikowane — niezrealizowane (status: ${orderStatus ?? 'brak'})`,
      };
    case 'not_found':
      return { ruleId: 'ORDER', status: 'not_verified', code: orderState, value: null, labelPl: 'Nie znaleziono zamówienia' };
    case 'not_provided':
      return {
        ruleId: 'ORDER',
        status: 'not_verified',
        code: orderState,
        value: null,
        labelPl: 'Nie podano numeru zamówienia',
      };
  }
}

export function evaluateRules(facts: RuleFacts, businessDate: string): RuleResults {
  const purchase = facts.effectivePurchaseDate;
  const days = daysBetween(purchase, businessDate);
  const inWindow = days <= WINDOW_DAYS;

  const returnWindow: Derived['returnWindow'] =
    facts.caseType === 'return' ? (inWindow ? 'open' : 'closed') : 'not_applicable';

  const warrantyEnd = addCalendarMonths(purchase, WARRANTY_MONTHS);
  const warrantyActive = businessDate <= warrantyEnd;

  const transportWindow: Derived['transportWindow'] =
    facts.reasonCategory === 'damaged in transport' ? (inWindow ? 'within' : 'outside') : 'not_applicable';

  const card = facts.productKnown && facts.productId !== null ? cardForProduct(facts.productId) : null;
  const productCard: Derived['productCard'] = !facts.productKnown ? 'product_unknown' : card ? 'present' : 'absent';

  const knownIssues: KnownIssueResult[] =
    card && facts.productId !== null
      ? issuesForProduct(facts.productId).map((i) => ({
          issueId: i.issueId,
          productId: i.productId,
          cardFile: i.cardFile,
          classification: i.classification,
          remedy: i.remedy,
          dateCondition: i.dateCondition,
          dateConditionMet: evaluateDateCondition(i, purchase),
          cardQuote: i.cardQuote,
        }))
      : [];

  const items: RuleItem[] = [
    orderItem(facts),
    { ruleId: 'DAYS_SINCE_PURCHASE', status: 'pass', code: 'days_since_purchase', value: days, labelPl: `${days} dni od zakupu` },
    returnWindow === 'not_applicable'
      ? { ruleId: 'RETURN_WINDOW', status: 'not_applicable', code: 'not_applicable', value: null, labelPl: 'Dotyczy tylko zwrotów' }
      : {
          ruleId: 'RETURN_WINDOW',
          status: returnWindow === 'open' ? 'pass' : 'fail',
          code: returnWindow,
          value: days,
          labelPl: `${days} dni — ${returnWindow === 'open' ? 'w terminie zwrotu' : 'po terminie zwrotu'}`,
        },
    {
      ruleId: 'WARRANTY',
      status: warrantyActive ? 'pass' : 'fail',
      code: warrantyActive ? 'active' : 'expired',
      value: warrantyEnd,
      labelPl: warrantyActive ? `Gwarancja aktywna (do ${warrantyEnd})` : `Gwarancja wygasła (${warrantyEnd})`,
    },
    transportWindow === 'not_applicable'
      ? {
          ruleId: 'TRANSPORT_WINDOW',
          status: 'not_applicable',
          code: 'not_applicable',
          value: null,
          labelPl: 'Dotyczy tylko uszkodzeń w transporcie',
        }
      : {
          ruleId: 'TRANSPORT_WINDOW',
          status: transportWindow === 'within' ? 'pass' : 'fail',
          code: transportWindow,
          value: days,
          labelPl: `${days} dni — ${transportWindow === 'within' ? 'w terminie zgłoszenia szkody transportowej' : 'po terminie zgłoszenia szkody transportowej'}`,
        },
    productCard === 'present' && card
      ? { ruleId: 'PRODUCT_CARD', status: 'pass', code: 'present', value: card.cardFile, labelPl: `Karta produktu: ${card.cardFile}` }
      : productCard === 'absent'
        ? { ruleId: 'PRODUCT_CARD', status: 'not_applicable', code: 'absent', value: null, labelPl: NO_CARD_LABEL }
        : {
            ruleId: 'PRODUCT_CARD',
            status: 'not_applicable',
            code: 'product_unknown',
            value: null,
            labelPl: 'Nie rozpoznano produktu',
          },
    knownIssues.length > 0
      ? {
          ruleId: 'KNOWN_ISSUES',
          status: 'pass',
          code: 'issues_listed',
          value: knownIssues.length,
          labelPl: `Znane problemy na karcie produktu: ${knownIssues.length}`,
        }
      : {
          ruleId: 'KNOWN_ISSUES',
          status: 'not_applicable',
          code: 'none',
          value: null,
          labelPl: 'Brak znanych problemów dla produktu',
        },
  ];

  return {
    businessDate,
    effectivePurchaseDate: purchase,
    items,
    knownIssues,
    derived: {
      orderState: facts.orderState,
      orderStatus: facts.orderStatus,
      daysSincePurchase: days,
      returnWindow,
      warranty: warrantyActive ? 'active' : 'expired',
      transportWindow,
      productCard,
    },
  };
}
