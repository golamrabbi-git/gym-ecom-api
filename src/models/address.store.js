import mongoose from 'mongoose';
import Address from './address.model.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

export const toPlain = (doc) =>
  doc && {
    id: doc._id.toString(),
    label: doc.label ?? null,
    name: doc.name,
    phone: doc.phone,
    division: doc.division,
    district: doc.district,
    area: doc.area,
    street: doc.street,
    note: doc.note ?? null,
    isDefault: !!doc.isDefault,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

const owned = (userId, id) => (mongoose.isValidObjectId(id) ? { _id: id, user: userId } : null);

/** The customer's addresses: the default first, then the most recently changed. */
export const listByUser = async (userId, session) =>
  (await Address.find({ user: userId }).sort({ isDefault: -1, updatedAt: -1 }).session(session ?? null).lean()).map(toPlain);

export const countByUser = (userId, session) => Address.countDocuments({ user: userId }).session(session ?? null);

export const findOwned = async (userId, id, session) => {
  const filter = owned(userId, id);
  return filter && toPlain(await Address.findOne(filter).session(session ?? null).lean());
};

export const create = async (userId, fields, session) => {
  const [doc] = await Address.create([{ ...fields, user: userId }], { session });
  return toPlain(doc.toObject());
};

/** Changes an address (only the customer's own). `null` fields are removed. Returns null if not found. */
export const update = async (userId, id, fields, session) => {
  const filter = owned(userId, id);
  if (!filter) return null;
  const $set = {};
  const $unset = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === null) $unset[key] = '';
    else $set[key] = value;
  }
  const doc = await Address.findOneAndUpdate(
    filter,
    { ...(Object.keys($set).length && { $set }), ...(Object.keys($unset).length && { $unset }) },
    { returnDocument: 'after', session },
  ).lean();
  return toPlain(doc);
};

export const remove = async (userId, id, session) => {
  const filter = owned(userId, id);
  return filter && toPlain(await Address.findOneAndDelete(filter, { session }).lean());
};

/** Makes one address the default and clears the flag on the others. */
export const setDefault = async (userId, id, session) => {
  await Address.updateMany({ user: userId, _id: { $ne: id }, isDefault: true }, { $set: { isDefault: false } }, { session });
  await Address.updateOne({ _id: id, user: userId }, { $set: { isDefault: true } }, { session });
};

/** The most recently changed address, to become the default when the default is deleted. */
export const latestOf = async (userId, session) =>
  toPlain(await Address.findOne({ user: userId }).sort({ updatedAt: -1 }).session(session ?? null).lean());

export const removeByUser = (userId) => Address.deleteMany({ user: userId });
