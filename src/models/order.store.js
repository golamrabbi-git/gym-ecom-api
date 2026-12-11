import mongoose from 'mongoose';
import Order, { NEXT_PAYMENT_STATUSES, NEXT_STATUSES, ORDER_STATUSES } from './order.model.js';
import { nextSequence } from './counter.model.js';
import AppError from '../utils/AppError.js';
import { escapeRegex } from '../utils/query.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

const itemOf = (i) => ({
  productId: i.product.toString(),
  variantId: i.variant.toString(),
  title: i.title,
  slug: i.slug,
  image: i.image ?? null,
  sku: i.sku,
  weight: i.weight,
  flavour: i.flavour,
  unitPrice: i.unitPrice,
  compareAtPrice: i.compareAtPrice ?? null,
  quantity: i.quantity,
  lineTotal: i.lineTotal,
});

const addressOf = (a) => ({
  name: a.name,
  phone: a.phone,
  division: a.division,
  district: a.district,
  area: a.area,
  street: a.street,
  note: a.note ?? null,
});

const common = (doc) => ({
  number: doc.number,
  status: doc.status,
  paymentStatus: doc.paymentStatus,
  paymentMethod: doc.paymentMethod,
  items: doc.items.map(itemOf),
  itemCount: doc.items.reduce((sum, i) => sum + i.quantity, 0),
  address: addressOf(doc.address),
  subtotal: doc.subtotal,
  deliveryCharge: doc.deliveryCharge,
  discount: doc.discount ?? 0,
  coupon: doc.coupon?.code ? { code: doc.coupon.code, type: doc.coupon.type, value: doc.coupon.value } : null,
  total: doc.total,
  trackingNumber: doc.trackingNumber ?? null,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

/**
 * What the customer sees: no staff notes and no staff names. The timeline lists each status the
 * order reached, oldest first.
 */
export const toCustomer = (doc) =>
  doc && {
    ...common(doc),
    timeline: doc.history
      .filter((e) => e.type === 'placed' || e.type === 'status')
      .map((e) => ({ status: e.type === 'placed' ? 'pending' : e.status, at: e.at.toISOString() })),
    canCancel: doc.status === 'pending',
  };

/** Everything, for the admin panel, including what staff can change it to next. */
export const toAdmin = (doc) =>
  doc && {
    id: doc._id.toString(),
    ...common(doc),
    userId: doc.user.toString(),
    customer: { name: doc.customer.name, phone: doc.customer.phone, email: doc.customer.email ?? null },
    stockReturned: !!doc.stockReturned,
    history: doc.history.map((e) => ({
      type: e.type,
      status: e.status ?? null,
      paymentStatus: e.paymentStatus ?? null,
      trackingNumber: e.trackingNumber ?? null,
      note: e.note ?? null,
      by: { kind: e.by.kind, id: e.by.id?.toString() ?? null, name: e.by.name ?? null },
      at: e.at.toISOString(),
    })),
    nextStatuses: NEXT_STATUSES[doc.status],
    nextPaymentStatuses: NEXT_PAYMENT_STATUSES[doc.paymentStatus],
  };

export const NUMBER_PATTERN = /^[A-Z]{1,6}-\d{4}-\d{6,}$/;

/** A new readable order number, e.g. GE-2026-000123. Numbers restart at 1 each year. */
export const nextNumber = async (prefix, session) => {
  const year = new Date().getFullYear();
  const seq = await nextSequence(`order-${year}`, session);
  return `${prefix}-${year}-${String(seq).padStart(6, '0')}`;
};

export const create = async (fields, session) => {
  const [doc] = await Order.create([fields], { session });
  return doc.toObject();
};

/** One order by number; with `userId`, only if it belongs to that customer. Returns the raw object. */
export const findByNumber = async (number, { userId, session } = {}) => {
  if (!NUMBER_PATTERN.test(number)) return null;
  if (userId && !mongoose.isValidObjectId(userId)) return null;
  return Order.findOne({ number, ...(userId && { user: userId }) })
    .session(session ?? null)
    .lean();
};

/**
 * Loads an order (inside `session`), lets `change(doc)` edit it, and saves. `change` must be
 * synchronous and may throw an AppError to refuse. Returns `{ before, order }` as raw objects,
 * or null if there is no such order.
 */
export const modifyByNumber = async (number, { userId, session }, change) => {
  if (!NUMBER_PATTERN.test(number)) return null;
  const doc = await Order.findOne({ number, ...(userId && { user: userId }) }).session(session);
  if (!doc) return null;
  const before = doc.toObject();
  change(doc);
  try {
    await doc.save({ session });
  } catch (err) {
    if (err instanceof mongoose.Error.VersionError) {
      throw new AppError(409, 'The order was changed by someone else. Reload it and try again.');
    }
    throw err;
  }
  return { before, order: doc.toObject() };
};

const page = async (filter, { page: p, limit }, map) => {
  const [docs, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((p - 1) * limit).limit(limit).lean(),
    Order.countDocuments(filter),
  ]);
  return { data: docs.map(map), page: p, limit, total, totalPages: Math.ceil(total / limit) };
};

export const listByUser = (userId, { page: p, limit }) => page({ user: userId }, { page: p, limit }, toCustomer);

const adminFilter = ({ q, status, paymentStatus, from, to }) => {
  const filter = {};
  if (status) filter.status = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lt: to }) };
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    // Phones are stored as +8801...: match a search typed as 01... too.
    const digits = q.replace(/\D/g, '');
    const phone = digits.length >= 4 ? new RegExp(escapeRegex(digits.replace(/^0/, ''))) : re;
    filter.$or = [
      { number: re },
      { 'customer.name': re },
      { 'address.name': re },
      { 'customer.phone': phone },
      { 'address.phone': phone },
    ];
  }
  return filter;
};

/** Staff list, newest first, plus how many orders match in each status (ignoring the status filter). */
export const listAdmin = async ({ page: p, limit, ...filters }) => {
  const [result, counts] = await Promise.all([
    page(adminFilter(filters), { page: p, limit }, toAdmin),
    Order.aggregate([{ $match: adminFilter({ ...filters, status: undefined }) }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const statusCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
  for (const { _id, n } of counts) statusCounts[_id] = n;
  return { ...result, statusCounts };
};

/** How many of this customer's orders used the coupon, not counting cancelled ones. */
export const countCouponUses = (userId, code, session) =>
  Order.countDocuments({ user: userId, 'coupon.code': code, status: { $ne: 'cancelled' } }).session(session ?? null);
