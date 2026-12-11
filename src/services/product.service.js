import crypto from 'node:crypto';
import * as storage from './storage.service.js';
import * as products from '../models/product.store.js';
import * as brands from '../models/brand.store.js';
import * as categories from '../models/category.store.js';
import { MAX_IMAGES } from '../models/product.model.js';
import AppError from '../utils/AppError.js';
import { slugify, uniqueSlug } from '../utils/slug.js';
import { categoryTreeIds } from './category.service.js';
import * as stock from './stock.service.js';

const notFound = () => new AppError(404, 'Product not found');

const loadProduct = async (id) => {
  const product = await products.findById(id);
  if (!product) throw notFound();
  return product;
};

const freeSlug = (title) => uniqueSlug(slugify(title, 'product'), (slug) => products.slugExists(slug));

const assertBrandExists = async (id) => {
  if (!(await brands.findById(id))) throw new AppError(400, 'Brand not found');
};
const assertCategoryExists = async (id) => {
  if (!(await categories.findById(id))) throw new AppError(400, 'Category not found');
};

// An active product must have something to sell.
const assertSellable = (doc) => {
  if (doc.status === 'active' && !doc.variants.some((v) => v.isActive)) {
    throw new AppError(400, 'An active product needs at least one active variant');
  }
};

/**
 * The stock to save for an existing variant. Without `stockWas` the value is taken as sent. With it,
 * the staff change (stock - stockWas) is applied to the current stock, so units an order took
 * after the editor was opened stay taken. Never below 0.
 */
const resolveStock = ({ stock, stockWas }, current) =>
  stockWas === undefined || current === undefined ? stock : Math.max(0, current + stock - stockWas);

// Validated variant input -> subdocument data. null compareAtPrice means "none".
const variantData = ({ id, compareAtPrice, stockWas: _was, ...rest }) => ({
  ...(id && { _id: id }),
  ...rest,
  ...(compareAtPrice != null && { compareAtPrice }),
});

// ---- Storefront ----

// category / brand filters take an id or a slug. An unknown one matches nothing (empty page, not 404).
// A category includes the products of all its subcategories.
/** Resolves the category and brand filters to ids; null if either is unknown. */
const resolveScope = async ({ category, brand }) => {
  let categoryIds;
  if (category) {
    const found =
      (categories.isValidId(category) && (await categories.findById(category))) ||
      (await categories.findBySlug(category.toLowerCase()));
    if (!found) return null;
    categoryIds = await categoryTreeIds(found.id);
  }
  let brandId;
  if (brand) {
    const found = await brands.findByIdOrSlug(brand);
    if (!found) return null;
    brandId = found.id;
  }
  return { categories: categoryIds, brand: brandId };
};

export const listPublic = async ({ category, brand, ...query }) => {
  const scope = await resolveScope({ category, brand });
  if (!scope) return { data: [], page: query.page, limit: query.limit, total: 0, totalPages: 0 };
  return products.listPublic({ ...query, ...scope });
};

/** Flavours (with product counts) and the price range for the storefront's filters. */
export const publicFilterOptions = async ({ category, brand, q }) => {
  const scope = await resolveScope({ category, brand });
  if (!scope) return { flavours: [], price: null };
  return products.publicFilterOptions({ q, ...scope });
};

export const getPublic = async (slug) => {
  const product = await products.findActiveBySlug(String(slug).toLowerCase());
  if (!product) throw notFound();
  return product;
};

// ---- Admin ----

export const listAdmin = (query) => products.listAdmin(query);

export const getProduct = loadProduct;

/** Who made a staff change, for the stock history. */
const staff = (admin) => ({ kind: 'admin', id: admin?.id, name: admin?.name });

export const createProduct = async ({ title, slug, brand, category, variants, ...rest }, admin) => {
  await Promise.all([assertBrandExists(brand), assertCategoryExists(category)]);
  if (slug && (await products.slugExists(slug))) throw new AppError(409, 'A product with this slug already exists');
  const status = rest.status ?? 'inactive';
  const data = variants.map(({ id: _ignored, ...v }) => variantData(v));
  assertSellable({ status, variants: data });
  const created = await products.create({ ...rest, title, slug: slug ?? (await freeSlug(title)), brand, category, status, variants: data });
  await stock.recordEdit({
    productId: created.id,
    title: created.title,
    before: new Map(),
    after: new Map(created.variants.map((v) => [v.id, v])),
    by: staff(admin),
    note: 'New product',
  });
  return created;
};

export const updateProduct = async (id, { variants, description, ...fields }, admin) => {
  if (fields.brand) await assertBrandExists(fields.brand);
  if (fields.category) await assertCategoryExists(fields.category);
  if (fields.slug && (await products.slugExists(fields.slug, id))) {
    throw new AppError(409, 'A product with this slug already exists');
  }

  let before; // the variants as loaded (re-taken if the save is retried)
  const updated = await products.modify(id, (doc) => {
    before = stock.snapshotVariants(doc.variants);
    doc.set(fields);
    if (description !== undefined) doc.description = description ?? undefined;
    if (variants) {
      // The list replaces the old one. Variants sent with their id keep it (carts and orders point at it).
      const known = new Set(doc.variants.map((v) => v._id.toString()));
      const unknown = variants.find((v) => v.id && !known.has(v.id));
      if (unknown) throw new AppError(400, `Variant ${unknown.id} does not belong to this product`);
      doc.variants = variants.map((v) => variantData({ ...v, stock: resolveStock(v, v.id ? before.get(v.id)?.stock : undefined) }));
    }
    assertSellable(doc);
  });
  if (!updated) throw notFound();
  if (variants) {
    await stock.recordEdit({
      productId: id,
      title: updated.title,
      before,
      after: new Map(updated.variants.map((v) => [v.id, v])),
      by: staff(admin),
    });
  }
  return updated;
};

export const updateVariant = async (id, variantId, fields, admin) => {
  let before;
  const updated = await products.modify(id, (doc) => {
    before = stock.snapshotVariants(doc.variants);
    const variant = doc.variants.id(variantId);
    if (!variant) throw new AppError(404, 'Variant not found');
    if (fields.price !== undefined) variant.price = fields.price;
    if (fields.stock !== undefined) variant.stock = resolveStock(fields, variant.stock);
    if (fields.isActive !== undefined) variant.isActive = fields.isActive;
    if (fields.compareAtPrice !== undefined) variant.compareAtPrice = fields.compareAtPrice ?? undefined;
    if (variant.compareAtPrice != null && variant.compareAtPrice <= variant.price) {
      throw new AppError(400, 'compareAtPrice must be greater than price');
    }
    assertSellable(doc);
  });
  if (!updated) throw notFound();
  if (fields.stock !== undefined) {
    await stock.recordEdit({
      productId: id,
      title: updated.title,
      before,
      after: new Map(updated.variants.map((v) => [v.id, v])),
      by: staff(admin),
    });
  }
  return updated;
};

export const deleteProduct = async (id) => {
  const removed = await products.remove(id);
  if (!removed) throw notFound();
  await Promise.all(removed.images.map((img) => storage.deleteFileByUrl(img.url)));
};

// ---- Images ----

export const addImage = async (id, file, alt) => {
  const before = await loadProduct(id);
  if (before.images.length >= MAX_IMAGES) throw new AppError(400, `A product can have at most ${MAX_IMAGES} images`);

  const { url } = await storage.uploadFile({
    key: `products/${id}/${crypto.randomUUID()}.${file.extension}`,
    body: file.buffer,
    contentType: file.detectedType,
    cacheControl: 'public, max-age=31536000, immutable', // each upload gets a new key
  });
  try {
    const updated = await products.modify(id, (doc) => {
      // Re-checked on the fresh document: two uploads may have raced.
      if (doc.images.length >= MAX_IMAGES) throw new AppError(400, `A product can have at most ${MAX_IMAGES} images`);
      doc.images.push({ url, alt });
    });
    if (!updated) throw notFound();
    return updated;
  } catch (err) {
    await storage.deleteFileByUrl(url); // don't leave an orphan file behind
    throw err;
  }
};

// Reorder images or change alt text: the list must hold exactly the current images, each once.
export const updateImages = async (id, { images }) => {
  const updated = await products.modify(id, (doc) => {
    const current = doc.images.map((img) => img.url);
    const sent = images.map((img) => img.url);
    const sameSet = sent.length === current.length && new Set(sent).size === sent.length && sent.every((u) => current.includes(u));
    if (!sameSet) {
      throw new AppError(400, "images must list exactly the product's current images (upload or delete to change which)");
    }
    doc.images = images.map(({ url, alt }) => ({ url, alt }));
  });
  if (!updated) throw notFound();
  return updated;
};

export const removeImage = async (id, index) => {
  let removedUrl;
  const updated = await products.modify(id, (doc) => {
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= doc.images.length) throw new AppError(404, 'Image not found');
    removedUrl = doc.images[i].url;
    doc.images.splice(i, 1);
  });
  if (!updated) throw notFound();
  await storage.deleteFileByUrl(removedUrl);
  return updated;
};
