// Fact resolution (ADR-001 section 3.4): turns validated form input plus sample data into CaseFacts.
import type { CaseFacts, CaseInput, OrderWarning } from '@/domain/types';
import {
  findProductByName,
  getCustomerHistory,
  getOrder,
  getProduct,
  type OrderWithItems,
  type Product,
} from '@/server/db';
import type { Db } from '@/server/db/repositories/shared';
import { ApiError } from '@/server/http/errors';

export interface ResolvedFacts {
  facts: CaseFacts;
  productKnown: boolean;
}

const HISTORY_LIMIT = 5;
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function distinctProductIds(order: OrderWithItems): number[] {
  return [...new Set(order.items.map((i) => i.productId))];
}

function pickOrderProduct(db: Db, order: OrderWithItems, selected: number | undefined): Product | null {
  const ids = distinctProductIds(order);
  if (selected !== undefined) {
    if (!ids.includes(selected)) {
      throw new ApiError(400, 'PRODUCT_NOT_IN_ORDER', `Wybrany produkt nie należy do zamówienia ${order.id}`);
    }
    return getProduct(db, selected);
  }
  if (ids.length === 1) return getProduct(db, ids[0]);
  if (ids.length === 0) return null;
  throw new ApiError(400, 'PRODUCT_SELECTION_REQUIRED', `Zamówienie ${order.id} zawiera kilka produktów — wybierz produkt, którego dotyczy zgłoszenie`);
}

function warningsFor(input: CaseInput, order: OrderWithItems, product: Product | null): OrderWarning[] {
  const warnings: OrderWarning[] = [];
  if (product && !sameText(input.category, product.category)) {
    warnings.push({ field: 'category', formValue: input.category, orderValue: product.category });
  }
  if (product && !sameText(input.model, product.name)) {
    warnings.push({ field: 'model', formValue: input.model, orderValue: product.name });
  }
  if (input.purchaseDate !== order.orderDate) {
    warnings.push({ field: 'purchaseDate', formValue: input.purchaseDate, orderValue: order.orderDate });
  }
  return warnings;
}

export function resolveFacts(db: Db, input: CaseInput): ResolvedFacts {
  const orderNumberInput = input.orderNumber ?? null;
  const order = orderNumberInput === null ? null : getOrder(db, Number(orderNumberInput));

  if (order) {
    const product = pickOrderProduct(db, order, input.productId);
    const history = getCustomerHistory(db, order.customerId, HISTORY_LIMIT);
    return {
      productKnown: product !== null,
      facts: {
        orderState: order.status === 'completed' ? 'verified_completed' : 'verified_not_completed',
        orderNumberInput,
        orderId: order.id,
        orderStatus: order.status,
        orderDate: order.orderDate,
        customerId: order.customerId,
        customerName: order.customerName,
        productId: product?.id ?? null,
        productName: product?.name ?? null,
        productCategory: product?.category ?? null,
        effectivePurchaseDate: order.orderDate,
        orderWarnings: warningsFor(input, order, product),
        history: { count: history.count, last: history.entries },
      },
    };
  }

  // not_found / not_provided: the form values stand in for the order; the product is matched by name.
  const product = findProductByName(db, input.category, input.model);
  return {
    productKnown: product !== null,
    facts: {
      orderState: orderNumberInput === null ? 'not_provided' : 'not_found',
      orderNumberInput,
      orderId: null,
      orderStatus: null,
      orderDate: null,
      customerId: null,
      customerName: null,
      productId: product?.id ?? null,
      productName: product?.name ?? null,
      productCategory: product?.category ?? null,
      effectivePurchaseDate: input.purchaseDate,
      orderWarnings: [],
      history: { count: 0, last: [] },
    },
  };
}
