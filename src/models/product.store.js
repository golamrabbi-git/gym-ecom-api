import mongoose from 'mongoose';
import Product from './product.model.js';
import AppError from '../utils/AppError.js';
import { escapeRegex } from '../utils/query.js';

const { ObjectId } = mongoose.Types;

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

const BRAND_FIELDS = 'name slug logo';
const CATEGORY_FIELDS = 'title slug';

const refOf = (ref, fields) => {
  if (!ref) return null;
  if (ref instanceof ObjectId) return { id: ref.toString() }; // not populated (or the target is gone)
  return { id: ref._id.toString(), ...Object.fromEntries(fields.split(' ').map((f) => [f, ref[f] ?? null])) };
};

const variantToAdmin = (v) => ({
  id: v._id.toString(),
  sku: v.sku,
  weight: v.weight,
  flavour: v.flavour,
  price: v.price,
  compareAtPrice: v.compareAtPrice ?? null,
  stock: v.stock,
  isActive: v.isActive,
});

/** Everything, for the admin panel (stock counts and inactive variants included). */
const toAdmin = (doc) =>
  doc && {
    id: doc._id.toString(),
    title: doc.title,
    slug: doc.slug,
    brand: refOf(doc.brand, BRAND_FIELDS),
    category: refOf(doc.category, CATEGORY_FIELDS),
    description: doc.description ?? null,
    keyFeatures: doc.keyFeatures ?? [],
    images: (doc.images ?? []).map(({ url, alt }) => ({ url, alt: alt ?? '' })),
    options: { weights: doc.options?.weights ?? [], flavours: doc.options?.flavours ?? [] },
    variants: (doc.variants ?? []).map(variantToAdmin),
    status: doc.status,
    isFeatured: doc.isFeatured,
    inStock: doc.inStock,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

/** Storefront shape: active variants only, and inStock instead of the stock count. */
const toPublic = (doc) => {
  const variants = (doc.variants ?? []).filter((v) => v.isActive);
  const unique = (values) => [...new Set(values)];
  return {
    id: doc._id.toString(),
    title: doc.title,
    slug: doc.slug,
    brand: refOf(doc.brand, BRAND_FIELDS),
    category: refOf(doc.category, CATEGORY_FIELDS),
    description: doc.description ?? null,
    keyFeatures: doc.keyFeatures ?? [],
    images: (doc.images ?? []).map(({ url, alt }) => ({ url, alt: alt ?? '' })),
    options: { weights: unique(variants.map((v) => v.weight)), flavours: unique(variants.map((v) => v.flavour)) },
    variants: variants.map((v) => ({
      id: v._id.toString(),
      sku: v.sku,
      weight: v.weight,
      flavour: v.flavour,
      price: v.price,
      compareAtPrice: v.compareAtPrice ?? null,
      inStock: v.stock > 0,
    })),
    isFeatured: doc.isFeatured,
    inStock: doc.inStock,
  };
};

const rethrowDuplicate = (err) => {
  if (err.code === 11000) {
    if (err.keyValue && 'slug' in err.keyValue) throw new AppError(409, 'A product with this slug already exists');
    const sku = err.keyValue?.['variants.sku'];
    throw new AppError(409, `SKU ${sku ? `${sku} ` : ''}is already used by another product`);
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    throw new AppError(400, first?.message ?? 'Invalid product');
  }
  throw err;
};

const populated = (query) => query.populate('brand', BRAND_FIELDS).populate('category', CATEGORY_FIELDS);

export const isValidId = (id) => mongoose.isValidObjectId(id);

/**
 * Active products grouped by `field` ('category' or 'brand'): how many there are, and the main
 * photos of up to COVER_IMAGES of them (featured first, then newest), for category and brand cards.
 * Returns a Map keyed by the category or brand id.
 */
export const COVER_IMAGES = 3;
export const activeStatsBy = async (field) => {
  const rows = await Product.aggregate([
    { $match: { status: 'active' } },
    { $sort: { isFeatured: -1, createdAt: -1 } },
    { $project: { key: `$${field}`, image: { $arrayElemAt: ['$images.url', 0] } } },
    { $group: { _id: '$key', count: { $sum: 1 }, images: { $push: '$image' } } },
  ]);
  return new Map(
    rows.map((r) => [r._id.toString(), { count: r.count, images: r.images.filter(Boolean).slice(0, COVER_IMAGES) }]),
  );
};

export const slugExists = async (slug, exceptId) =>
  Boolean(await Product.exists({ slug, ...(exceptId && { _id: { $ne: exceptId } }) }));

export const countByCategory = (categoryId) => Product.countDocuments({ category: categoryId });
export const countByBrand = (brandId) => Product.countDocuments({ brand: brandId });

/**
 * For the cart: the live catalog data behind each variant id, as a Map of
 * variantId -> { product: { id, title, slug, status, image }, variant: { id, sku, weight, flavour, price,
 * compareAtPrice, stock, isActive } }. Ids that match no variant are absent from the Map.
 */
export const findByVariantIds = async (variantIds, session) => {
  const ids = [...new Set(variantIds)].filter((id) => mongoose.isValidObjectId(id));
  if (!ids.length) return new Map();
  const docs = await Product.find({ 'variants._id': { $in: ids } })
    .select('title slug status images variants')
    .session(session ?? null)
    .lean();
  const wanted = new Set(ids);
  const found = new Map();
  for (const doc of docs) {
    const product = {
      id: doc._id.toString(),
      title: doc.title,
      slug: doc.slug,
      status: doc.status,
      image: doc.images?.[0]?.url ?? null,
    };
    for (const v of doc.variants) {
      const id = v._id.toString();
      if (wanted.has(id)) found.set(id, { product, variant: variantToAdmin(v) });
    }
  }
  return found;
};

// inStock is derived from the variants. Stock changes below use $inc (no document save), so they
// work it out again here, in the same session.
const refreshInStock = (productIds, session) =>
  Product.updateMany(
    { _id: { $in: [...new Set(productIds)] } },
    [
      {
        $set: {
          inStock: {
            $anyElementTrue: [
              { $map: { input: '$variants', as: 'v', in: { $and: ['$$v.isActive', { $gt: ['$$v.stock', 0] }] } } },
            ],
          },
        },
      },
    ],
    { session, updatePipeline: true },
  );

/**
 * Changes one variant's stock by `delta` with $inc (never a read-then-write), only if `guard`
 * extra conditions hold. Bumps the product's version so a staff edit saved at the same moment
 * retries on fresh data instead of overwriting it. Returns the stock after, or null if nothing matched.
 */
const incStock = async (product, variant, delta, session, guard = {}) => {
  const doc = await Product.findOneAndUpdate(
    { _id: product, variants: { $elemMatch: { _id: variant, ...guard.variant } }, ...guard.product },
    { $inc: { 'variants.$[v].stock': delta, __v: 1 } },
    {
      arrayFilters: [{ 'v._id': new ObjectId(variant) }],
      projection: { variants: { $elemMatch: { _id: new ObjectId(variant) } } },
      returnDocument: 'after',
      session,
    },
  ).lean();
  return doc ? doc.variants[0].stock : null;
};

/**
 * Takes stock for an order: `lines` is [{ product, variant, quantity }]. Each variant loses its
 * quantity only if it is still active, its product is active and enough is left. Returns
 * `{ failed, stockAfter }`: the variant ids that could not be taken, and variantId -> stock after.
 * Run it in a transaction and abort if any failed, so either every line is taken or none is.
 */
export const takeStock = async (lines, session) => {
  const failed = [];
  const stockAfter = new Map();
  for (const { product, variant, quantity } of lines) {
    const after = await incStock(product, variant, -quantity, session, {
      product: { status: 'active' },
      variant: { isActive: true, stock: { $gte: quantity } },
    });
    if (after === null) failed.push(variant);
    else stockAfter.set(variant, after);
  }
  if (lines.length && !failed.length) await refreshInStock(lines.map((l) => l.product), session);
  return { failed, stockAfter };
};

/**
 * Puts stock back (cancelled or returned order). Variants deleted since are skipped.
 * Returns variantId -> stock after, for the variants that still exist.
 */
export const returnStock = async (lines, session) => {
  const stockAfter = new Map();
  for (const { product, variant, quantity } of lines) {
    const after = await incStock(product, variant, quantity, session);
    if (after !== null) stockAfter.set(variant, after);
  }
  if (lines.length) await refreshInStock(lines.map((l) => l.product), session);
  return stockAfter;
};

export const findById = async (id) => {
  if (!isValidId(id)) return null;
  return toAdmin(await populated(Product.findById(id)).lean());
};

export const findActiveBySlug = async (slug) => {
  const doc = await populated(Product.findOne({ slug, status: 'active' })).lean();
  return doc && toPublic(doc);
};

export const create = async (fields) => {
  try {
    const doc = await Product.create(fields);
    return findById(doc._id.toString());
  } catch (err) {
    return rethrowDuplicate(err);
  }
};

/**
 * Loads the product document, lets `change(doc)` modify it, then saves, so validators and the
 * derived fields (options, inStock) always run. Returns the admin shape, or null if not found.
 * `change` may throw an AppError to refuse the change; nothing is saved then.
 */
export const modify = async (id, change) => {
  if (!isValidId(id)) return null;
  for (let attempt = 1; ; attempt += 1) {
    const doc = await Product.findById(id);
    if (!doc) return null;
    await change(doc);
    try {
      await doc.save();
      return findById(id);
    } catch (err) {
      // An order changed the stock between loading and saving: redo the change on fresh data.
      if (err instanceof mongoose.Error.VersionError && attempt < 3) continue;
      if (err instanceof mongoose.Error.VersionError) throw new AppError(409, 'The product changed while saving. Please try again.');
      return rethrowDuplicate(err);
    }
  }
};

export const remove = async (id) => {
  if (!isValidId(id)) return null;
  return toAdmin(await Product.findByIdAndDelete(id).lean());
};

// ---- Admin list ----

export const listAdmin = async ({ q, status, category, brand, page, limit }) => {
  const filter = {};
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: re }, { slug: re }, { 'variants.sku': re }];
  }
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (brand) filter.brand = brand;
  const [docs, total] = await Promise.all([
    populated(Product.find(filter)).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);
  return { data: docs.map(toAdmin), page, limit, total, totalPages: Math.ceil(total / limit) };
};

// ---- Storefront list ----

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { fromPrice: 1, _id: 1 },
  price_desc: { fromPrice: -1, _id: 1 },
};

/**
 * What the storefront's filters can offer for a set of active products (same `q`, `categories`
 * and `brand` meaning as listPublic): each flavour of an active variant with how many products
 * have it (spelling from the first seen, matched case-insensitively), and the active price range.
 */
export const publicFilterOptions = async ({ q, categories, brand }) => {
  const match = { status: 'active' };
  if (q) match.title = new RegExp(escapeRegex(q), 'i');
  if (categories) match.category = { $in: categories.map((id) => new ObjectId(id)) };
  if (brand) match.brand = new ObjectId(brand);

  const [result] = await Product.aggregate([
    { $match: match },
    { $unwind: '$variants' },
    { $match: { 'variants.isActive': true } },
    {
      $facet: {
        flavours: [
          { $group: { _id: { $toLower: '$variants.flavour' }, name: { $first: '$variants.flavour' }, products: { $addToSet: '$_id' } } },
          { $project: { _id: 0, name: 1, count: { $size: '$products' } } },
          { $sort: { count: -1, name: 1 } },
        ],
        price: [{ $group: { _id: null, min: { $min: '$variants.price' }, max: { $max: '$variants.price' } } }],
      },
    },
  ]);
  const price = result.price[0];
  return { flavours: result.flavours, price: price ? { min: price.min, max: price.max } : null };
};

/**
 * Active products as cards. `categories` is a list of category ids (a category and all its
 * subcategories); `brand` is an id. Variant filters (flavour, price range,
 * inStock) must all hold for the SAME active variant, e.g. "Chocolate, under ৳10,000, in stock".
 */
export const listPublic = async ({ q, categories, brand, flavour, minPrice, maxPrice, inStock, featured, sort, page, limit }) => {
  const match = { status: 'active' };
  if (q) match.title = new RegExp(escapeRegex(q), 'i');
  if (categories) match.category = { $in: categories.map((id) => new ObjectId(id)) };
  if (brand) match.brand = new ObjectId(brand);
  if (featured) match.isFeatured = true;

  const variant = { isActive: true };
  if (flavour) variant.flavour = new RegExp(`^${escapeRegex(flavour)}$`, 'i');
  if (minPrice !== undefined || maxPrice !== undefined) {
    variant.price = { ...(minPrice !== undefined && { $gte: minPrice }), ...(maxPrice !== undefined && { $lte: maxPrice }) };
  }
  if (inStock) variant.stock = { $gt: 0 };
  match.variants = { $elemMatch: variant };

  const [result] = await Product.aggregate([
    { $match: match },
    {
      $addFields: {
        activeVariants: { $filter: { input: '$variants', as: 'v', cond: '$$v.isActive' } },
      },
    },
    { $addFields: { fromPrice: { $min: '$activeVariants.price' } } },
    { $sort: SORTS[sort] },
    {
      $facet: {
        data: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $lookup: { from: 'brands', localField: 'brand', foreignField: '_id', as: 'brand', pipeline: [{ $project: { name: 1, slug: 1, logo: 1 } }] } },
          { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'category', pipeline: [{ $project: { title: 1, slug: 1 } }] } },
        ],
        total: [{ $count: 'n' }],
      },
    },
  ]);

  const total = result.total[0]?.n ?? 0;
  const data = result.data.map((doc) => {
    const cheapest = doc.activeVariants.reduce((min, v) => (v.price < min.price ? v : min), doc.activeVariants[0]);
    return {
      id: doc._id.toString(),
      title: doc.title,
      slug: doc.slug,
      brand: refOf(doc.brand[0], BRAND_FIELDS),
      category: refOf(doc.category[0], CATEGORY_FIELDS),
      image: doc.images?.[0] ? { url: doc.images[0].url, alt: doc.images[0].alt ?? '' } : null,
      // Lowest active variant price, for "from ৳9,990" on cards.
      fromPrice: doc.fromPrice,
      compareAtPrice: cheapest?.compareAtPrice ?? null,
      inStock: doc.inStock,
      isFeatured: doc.isFeatured,
    };
  });
  return { data, page, limit, total, totalPages: Math.ceil(total / limit) };
};
