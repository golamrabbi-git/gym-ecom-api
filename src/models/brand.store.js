import mongoose from 'mongoose';
import Brand from './brand.model.js';
import AppError from '../utils/AppError.js';
import { escapeRegex, toUpdate } from '../utils/query.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.
const toPlain = (doc) =>
  doc && {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? null,
    logo: doc.logo ?? null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

const rethrowDuplicate = (err) => {
  if (err.code === 11000) {
    if (err.keyValue && 'slug' in err.keyValue) throw new AppError(409, 'A brand with this slug already exists');
    throw new AppError(409, 'A brand with this name already exists');
  }
  throw err;
};

export const isValidId = (id) => mongoose.isValidObjectId(id);

export const findById = async (id) => {
  if (!isValidId(id)) return null;
  return toPlain(await Brand.findById(id).lean());
};

export const findBySlug = async (slug) => toPlain(await Brand.findOne({ slug }).lean());

/** By id or slug. */
export const findByIdOrSlug = async (value) =>
  (isValidId(value) && (await findById(value))) || findBySlug(String(value).toLowerCase());

export const slugExists = async (slug, exceptId) =>
  Boolean(await Brand.exists({ slug, ...(exceptId && { _id: { $ne: exceptId } }) }));

// Brands are few (tens), so they are listed whole, alphabetically.
export const list = async ({ q } = {}) => {
  const filter = q ? { $or: [{ name: new RegExp(escapeRegex(q), 'i') }, { slug: new RegExp(escapeRegex(q), 'i') }] } : {};
  const docs = await Brand.find(filter).collation({ locale: 'en', strength: 2 }).sort({ name: 1 }).lean();
  return docs.map(toPlain);
};

export const create = async ({ name, slug, description }) => {
  try {
    return toPlain(await Brand.create({ name, slug, description }));
  } catch (err) {
    return rethrowDuplicate(err);
  }
};

export const update = async (id, fields) => {
  if (!isValidId(id)) return null;
  try {
    const doc = await Brand.findByIdAndUpdate(id, toUpdate(fields), { returnDocument: 'after', runValidators: true }).lean();
    return toPlain(doc);
  } catch (err) {
    return rethrowDuplicate(err);
  }
};

export const remove = async (id) => {
  if (!isValidId(id)) return null;
  return toPlain(await Brand.findByIdAndDelete(id).lean());
};
