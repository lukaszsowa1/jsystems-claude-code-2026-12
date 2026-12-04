import { t } from '@/lib/messages-pl';
import { getDb, getOrder } from '@/server/db';
import { ApiError, handle, parseId } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(_request: Request, ctx: { params: Promise<{ orderId: string }> }): Promise<Response> {
  return handle(async () => {
    const raw = (await ctx.params).orderId;
    const orderId = parseId(raw);
    if (orderId === null) throw new ApiError(400, 'INVALID_ORDER_ID', 'Numer zamówienia musi być dodatnią liczbą całkowitą (do 9 cyfr)');
    const order = getOrder(getDb(), orderId);
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', t.ORDER_NOT_FOUND(orderId));

    const items = new Map<number, { productId: number; name: string; category: string; quantity: number }>();
    for (const i of order.items) {
      const existing = items.get(i.productId);
      if (existing) existing.quantity += i.quantity;
      else items.set(i.productId, { productId: i.productId, name: i.productName, category: i.category, quantity: i.quantity });
    }
    return Response.json({
      orderId: order.id,
      orderDate: order.orderDate,
      status: order.status,
      customer: { id: order.customerId, name: order.customerName },
      items: [...items.values()],
    });
  });
}
