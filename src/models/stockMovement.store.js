import mongoose from 'mongoose';
import StockMovement from './stockMovement.model.js';
import { escapeRegex } from '../utils/query.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

const toPlain = (doc) => ({
  id: doc._id.toString(),
  productId: doc.product.toString(),
  variantId: doc.variant.toString(),
  title: doc.title,
  sku: doc.sku,
  weight: doc.weight,
  flavour: doc.flavour,
  change: doc.change,
  stockAfter: doc.stockAfter,
  reason: doc.reason,
  orderNumber: doc.orderNumber ?? null,
  note: doc.note ?? null,
  by: { kind: doc.by.kind, id: doc.by.id?.toString() ?? null, name: doc.by.name ?? null },
  createdAt: doc.createdAt.toISOString(),
});

/** Saves movements (skipping zero changes). Pass the session to commit them with the stock change. */
export const record = async (movements, session) => {
  const rows = movements.filter((m) => m.change !== 0);
  if (rows.length) await StockMovement.insertMany(rows, { session });
};

export const list = async ({ product, variant, reason, q, from, to, page, limit }) => {
  const filter = {};
  if (product && mongoose.isValidObjectId(product)) filter.product = product;
  if (variant && mongoose.isValidObjectId(variant)) filter.variant = variant;
  if (reason) filter.reason = reason;
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lt: to }) };
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ sku: re }, { title: re }, { orderNumber: re }];
  }
  const [docs, total] = await Promise.all([
    StockMovement.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    StockMovement.countDocuments(filter),
  ]);
  return { data: docs.map(toPlain), page, limit, total, totalPages: Math.ceil(total / limit) };
};
