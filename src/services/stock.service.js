import * as movements from '../models/stockMovement.store.js';

// Stock history: every change to a variant's stock is recorded as a movement (who, why, how many,
// and the stock after). Orders record theirs in the same transaction as the stock change.

export const listMovements = (query) => movements.list(query);

const describe = (productId, title, v) => ({
  product: productId,
  variant: v.id ?? v._id?.toString(),
  title,
  sku: v.sku,
  weight: v.weight,
  flavour: v.flavour,
});

/**
 * Movements for an order's lines. `items` are order lines (with product, variant and snapshots),
 * `stockAfter` maps variantId -> stock after, `sign` is -1 for taking and +1 for putting back.
 */
export const recordOrder = ({ items, stockAfter, sign, reason, orderNumber, by }, session) =>
  movements.record(
    items
      .filter((i) => stockAfter.has(i.variant.toString()))
      .map((i) => ({
        product: i.product,
        variant: i.variant,
        title: i.title,
        sku: i.sku,
        weight: i.weight,
        flavour: i.flavour,
        change: sign * i.quantity,
        stockAfter: stockAfter.get(i.variant.toString()),
        reason,
        orderNumber,
        by,
      })),
    session,
  );

/** A snapshot of a product document's variants: variantId -> { sku, weight, flavour, stock }. */
export const snapshotVariants = (variants) =>
  new Map(variants.map((v) => [v._id.toString(), { id: v._id.toString(), sku: v.sku, weight: v.weight, flavour: v.flavour, stock: v.stock }]));

/**
 * Movements for a staff edit: compares the variants before and after. New variants are recorded
 * with their opening stock; deleted variants that still had stock as "variant_removed".
 */
export const recordEdit = ({ productId, title, before, after, by, note }) => {
  const rows = [];
  for (const [id, v] of after) {
    const old = before.get(id);
    const change = v.stock - (old?.stock ?? 0);
    if (change !== 0) {
      rows.push({ ...describe(productId, title, v), change, stockAfter: v.stock, reason: 'adjustment', note: old ? note : (note ?? 'New variant'), by });
    }
  }
  for (const [id, v] of before) {
    if (!after.has(id) && v.stock > 0) {
      rows.push({ ...describe(productId, title, v), change: -v.stock, stockAfter: 0, reason: 'variant_removed', by });
    }
  }
  return movements.record(rows);
};
