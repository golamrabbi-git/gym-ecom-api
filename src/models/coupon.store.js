import mongoose from 'mongoose';
import Coupon from './coupon.model.js';
import AppError from '../utils/AppError.js';
import { escapeRegex } from '../utils/query.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

const toPlain = (doc) =>
  doc && {
    id: doc._id.toString(),
    code: doc.code,
    description: doc.description ?? null,
    type: doc.type,
    value: doc.value,
    maxDiscount: doc.maxDiscount ?? null,
    minSubtotal: doc.minSubtotal ?? 0,
    startsOn: doc.startsOn ?? null,
    endsOn: doc.endsOn ?? null,
    usageLimit: doc.usageLimit ?? null,
    perCustomerLimit: doc.perCustomerLimit ?? 1,
    usedCount: doc.usedCount ?? 0,
    isActive: doc.isActive,
    updatedBy: doc.updatedBy?.name ? { id: doc.updatedBy.id?.toString() ?? null, name: doc.updatedBy.name } : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

const rethrowDuplicate = (err) => {
  if (err.code === 11000) {
    throw new AppError(409, 'A coupon with this code already exists', [{ field: 'code', message: 'This code is already used' }]);
  }
  throw err;
};

const isValidId = (id) => mongoose.isValidObjectId(id);

export const findById = async (id) => (isValidId(id) ? toPlain(await Coupon.findById(id).lean()) : null);

export const findByCode = async (code, session) => toPlain(await Coupon.findOne({ code: code.toUpperCase() }).session(session ?? null).lean());

/**
 * Filters: `q` matches code or description; `state` is active (on and within its dates), scheduled,
 * expired or inactive (switched off). `today` is the Dhaka date.
 */
export const list = async ({ q, state, page, limit }, today) => {
  const filter = {};
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ code: re }, { description: re }];
  }
  if (state === 'inactive') filter.isActive = false;
  if (state === 'scheduled') Object.assign(filter, { isActive: true, startsOn: { $gt: today } });
  if (state === 'expired') Object.assign(filter, { isActive: true, endsOn: { $lt: today } });
  if (state === 'active') {
    filter.isActive = true;
    filter.$and = [
      { $or: [{ startsOn: null }, { startsOn: { $lte: today } }] },
      { $or: [{ endsOn: null }, { endsOn: { $gte: today } }] },
    ];
  }
  const [docs, total] = await Promise.all([
    Coupon.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Coupon.countDocuments(filter),
  ]);
  return { data: docs.map(toPlain), page, limit, total, totalPages: Math.ceil(total / limit) };
};

export const create = async (data) => {
  try {
    return toPlain((await Coupon.create(data)).toObject());
  } catch (err) {
    return rethrowDuplicate(err);
  }
};

/** `change(doc)` edits the loaded document; null values in it are removed by the caller. */
export const modify = async (id, change) => {
  if (!isValidId(id)) return null;
  const doc = await Coupon.findById(id);
  if (!doc) return null;
  await change(doc);
  try {
    await doc.save();
  } catch (err) {
    return rethrowDuplicate(err);
  }
  return toPlain(doc.toObject());
};

export const remove = async (id) => (isValidId(id) ? (await Coupon.deleteOne({ _id: id })).deletedCount === 1 : false);

/** Counts one use, only if the coupon is still under its total limit. Returns false if it is used up. */
export const takeUse = async (id, session) => {
  const res = await Coupon.updateOne(
    { _id: id, $expr: { $or: [{ $eq: [{ $ifNull: ['$usageLimit', null] }, null] }, { $lt: ['$usedCount', '$usageLimit'] }] } },
    { $inc: { usedCount: 1 } },
    { session },
  );
  return res.modifiedCount === 1;
};

/** Gives a use back (the order was cancelled). */
export const returnUse = (code, session) =>
  Coupon.updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
