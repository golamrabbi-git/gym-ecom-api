import mongoose from 'mongoose';
import Category from './category.model.js';
import AppError from '../utils/AppError.js';
import { escapeRegex, paginate, toUpdate } from '../utils/query.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.
const toPlain = (doc) =>
  doc && {
    id: doc._id.toString(),
    title: doc.title,
    slug: doc.slug,
    description: doc.description ?? null,
    image: doc.image ?? null,
    parent: doc.parent ? doc.parent.toString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

const rethrowDuplicate = (err) => {
  if (err.code === 11000) {
    if (err.keyValue && 'slug' in err.keyValue) throw new AppError(409, 'A category with this slug already exists');
    throw new AppError(409, 'A category with this title already exists under the same parent');
  }
  throw err;
};

export const isValidId = (id) => mongoose.isValidObjectId(id);

export const findById = async (id) => {
  if (!isValidId(id)) return null;
  return toPlain(await Category.findById(id).lean());
};

export const findBySlug = async (slug) => toPlain(await Category.findOne({ slug }).lean());

export const slugExists = async (slug, exceptId) =>
  Boolean(await Category.exists({ slug, ...(exceptId && { _id: { $ne: exceptId } }) }));

export const findChildren = async (parentId) =>
  (await Category.find({ parent: parentId }).sort({ title: 1 }).lean()).map(toPlain);

export const countChildren = (parentId) => Category.countDocuments({ parent: parentId });

// Every category, for building the tree. Category lists are small enough to load at once.
export const findAll = async () => (await Category.find().sort({ title: 1 }).lean()).map(toPlain);

export const create = async ({ title, slug, description, parent }) => {
  try {
    return toPlain(await Category.create({ title, slug, description, parent: parent ?? null }));
  } catch (err) {
    return rethrowDuplicate(err);
  }
};

// parent: undefined = any, null = top-level only, id = direct subcategories of that category.
export const list = async ({ q, parent, page, limit }) => {
  const filter = {};
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: re }, { slug: re }];
  }
  if (parent !== undefined) filter.parent = parent;
  return paginate(Category, filter, { page, limit }, toPlain);
};

export const update = async (id, fields) => {
  if (!isValidId(id)) return null;
  // parent: null means "make top-level", not "remove the field", so it goes to $set.
  const { parent, ...rest } = fields;
  const changes = toUpdate(rest);
  if (parent !== undefined) changes.$set = { ...changes.$set, parent };
  try {
    const doc = await Category.findByIdAndUpdate(id, changes, { returnDocument: 'after', runValidators: true }).lean();
    return toPlain(doc);
  } catch (err) {
    return rethrowDuplicate(err);
  }
};

export const remove = async (id) => {
  if (!isValidId(id)) return null;
  return toPlain(await Category.findByIdAndDelete(id).lean());
};
