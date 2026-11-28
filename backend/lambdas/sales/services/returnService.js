import { requireShop, shopFor } from '../../../shared/auth/authenticate.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { addEvent } from '../../../shared/events/outbox.js';
import { writeAudit } from '../../../shared/utils/auditLog.js';
import { toCursor } from '../models/paging.js';
import { sameReturn, toReturn } from '../models/return.js';

export function createReturnService({ pool, transaction, returns, sales, stock }) {
  // Waiting and approved requests count too, so several requests can never return more than was sold.
  function checkQuantities(items, saleLines) {
    const sold = new Map(saleLines.map((line) => [line.saleItemId, line]));
    if (items.some(({ saleItemId }) => !sold.has(saleItemId))) {
      throw new AppError(400, 'VALIDATION_ERROR', 'An item does not belong to this sale.');
    }
    const tooMany = items
      .map(({ saleItemId, quantity }) => {
        const line = sold.get(saleItemId);
        return { saleItemId, name: line.name, requested: quantity, left: line.quantity - line.returnedQuantity - line.pendingQuantity };
      })
      .filter(({ requested, left }) => requested > left);
    if (tooMany.length > 0) {
      const [{ name, left }] = tooMany;
      throw new AppError(422, 'RETURN_EXCEEDS_SOLD', left > 0 ? `Only ${left} of ${name} can still be returned.` : `${name} has nothing left to return.`, { items: tooMany });
    }
  }

  const read = async (client, found) => toReturn(found, await returns.findLines(client, [found.id]));

  async function request(user, input) {
    const shopId = requireShop(user);
    return transaction(async (client) => {
      if (!await returns.lockSale(client, input.saleId, shopId)) {
        throw new AppError(404, 'NOT_FOUND', 'This sale is not in this shop. Returns are only accepted where the sale was made.');
      }
      const earlier = await returns.findByRequestId(client, input.requestId);
      if (earlier) {
        const same = earlier.requestedById === user.id && sameReturn(earlier, await returns.findLines(client, [earlier.id]), input);
        if (!same) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request ID was already used for a different return.');
        return { created: false, saleReturn: await read(client, earlier) };
      }
      checkQuantities(input.items, await sales.findLines(client, [input.saleId]));

      const id = await returns.insertReturn(client, { ...input, requestedById: user.id, shopId });
      if (!id) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request ID was already used for a different return.');
      await returns.insertItems(client, id, input.items);
      await writeAudit(client, {
        actorId: user.id, shopId, operation: 'RETURN_REQUESTED', entityType: 'SALE_RETURN', entityId: id,
        metadata: { saleId: input.saleId, reason: input.reason, items: input.items },
      });
      await addEvent(client, {
        type: 'ReturnRequested', aggregateId: id, shopId, payload: { returnId: id, saleId: input.saleId, shopId },
      });
      return { created: true, saleReturn: await read(client, await returns.findById(client, id, shopId)) };
    });
  }

  async function list(user, query) {
    const shopId = shopFor(user, query.shopId);
    const [found, counts] = await Promise.all([returns.findPage(pool, { ...query, shopId }), returns.countByStatus(pool, shopId)]);
    const page = found.slice(0, query.limit);
    const lines = Map.groupBy(await returns.findLines(pool, page.map(({ id }) => id)), ({ returnId }) => returnId);
    return {
      returns: page.map((item) => toReturn(item, lines.get(item.id) ?? [])),
      nextCursor: found.length > page.length ? toCursor(page.at(-1)) : null,
      counts,
    };
  }

  async function get(user, id) {
    const found = await returns.findById(pool, id, shopFor(user, null));
    if (!found) throw new AppError(404, 'NOT_FOUND', 'This return is not in this shop.');
    return read(pool, found);
  }

  // Only a waiting request can be decided, and only once.
  async function lockWaiting(client, id) {
    const found = await returns.lockForDecision(client, id);
    if (!found) throw new AppError(404, 'NOT_FOUND', 'This return does not exist.');
    if (found.status !== 'PENDING') {
      throw new AppError(409, 'INVALID_STATE', `This return was already ${found.status === 'REJECTED' ? 'rejected' : 'processed'}.`);
    }
    return found;
  }

  // Adds up each product, so one product never appears twice in a stock change.
  const byProduct = (lines) => [...Map.groupBy(lines, ({ productId }) => productId)].map(([productId, group]) => {
    const quantity = group.reduce((sum, line) => sum + line.quantity, 0);
    const cost = group.reduce((sum, line) => sum + Number(line.unitCost) * line.quantity, 0) / quantity;
    return { productId, quantity, unitCost: cost.toFixed(4) };
  });

  // The Owner approves: the return is processed at once. Good items go back on the original shop's shelf,
  // damaged or expired ones are kept apart in damaged_stock for Inventory to inspect.
  async function approve(user, id, { decisionReason }) {
    return transaction(async (client) => {
      const found = await lockWaiting(client, id);
      const lines = await returns.findItemsToProcess(client, id);
      const good = lines.filter(({ condition }) => condition === 'RESELLABLE');
      const damaged = lines.filter(({ condition }) => condition !== 'RESELLABLE');

      const restock = byProduct(good).map((item) => ({ ...item, returnId: id, actorId: user.id }));
      if (restock.length) await stock.lockStock(client, found.shopId, restock.map(({ productId }) => productId));
      await stock.restockReturned(client, found.shopId, restock);
      await returns.markRestocked(client, id, found.shopId, good.map(({ saleItemId }) => saleItemId));
      await stock.addDamaged(client, { shopId: found.shopId, returnId: id, actorId: user.id, items: byProduct(damaged) });
      await returns.setDecision(client, { id, status: 'PROCESSED', ownerId: user.id, decisionReason });

      const units = (group) => group.reduce((sum, { quantity }) => sum + quantity, 0);
      await writeAudit(client, {
        actorId: user.id, shopId: found.shopId, operation: 'RETURN_PROCESSED', entityType: 'SALE_RETURN', entityId: id,
        metadata: { saleId: found.saleId, restocked: units(good), keptApart: units(damaged), decisionReason },
      });
      await addEvent(client, {
        type: 'ReturnProcessed', aggregateId: id, shopId: found.shopId,
        payload: { returnId: id, saleId: found.saleId, shopId: found.shopId, restocked: byProduct(good), damaged: byProduct(damaged) },
      });
      return read(client, await returns.findById(client, id, null));
    });
  }

  // The Owner rejects: nothing changes in stock, and the reason is kept.
  async function reject(user, id, { decisionReason }) {
    return transaction(async (client) => {
      const found = await lockWaiting(client, id);
      await returns.setDecision(client, { id, status: 'REJECTED', ownerId: user.id, decisionReason });
      await writeAudit(client, {
        actorId: user.id, shopId: found.shopId, operation: 'RETURN_REJECTED', entityType: 'SALE_RETURN', entityId: id,
        metadata: { saleId: found.saleId, decisionReason },
      });
      await addEvent(client, {
        type: 'ReturnRejected', aggregateId: id, shopId: found.shopId, payload: { returnId: id, saleId: found.saleId, shopId: found.shopId },
      });
      return read(client, await returns.findById(client, id, null));
    });
  }

  return { request, list, get, approve, reject };
}
