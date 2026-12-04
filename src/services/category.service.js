import crypto from 'node:crypto';
import * as storage from './storage.service.js';
import * as categories from '../models/category.store.js';
import * as products from '../models/product.store.js';
import AppError from '../utils/AppError.js';
import { slugify, uniqueSlug } from '../utils/slug.js';

const notFound = () => new AppError(404, 'Category not found');

const loadCategory = async (id) => {
  const category = await categories.findById(id);
  if (!category) throw notFound();
  return category;
};

const freeSlug = (title, exceptId) =>
  uniqueSlug(slugify(title, 'category'), (slug) => categories.slugExists(slug, exceptId));

const assertParentExists = async (parentId) => {
  if (!(await categories.findById(parentId))) throw new AppError(400, 'Parent category not found');
};

// Moving a category under itself or one of its own subcategories would create a loop.
const assertNoCycle = async (id, newParentId) => {
  let current = newParentId;
  while (current) {
    if (current === id) throw new AppError(400, 'A category cannot be moved under itself or one of its subcategories');
    current = (await categories.findById(current))?.parent ?? null;
  }
};

// [{ id, title, slug }] from the top-level category down to the direct parent.
const ancestorsOf = async (category) => {
  const chain = [];
  let current = category.parent;
  while (current) {
    const parent = await categories.findById(current);
    if (!parent) break;
    chain.unshift({ id: parent.id, title: parent.title, slug: parent.slug });
    current = parent.parent;
  }
  return chain;
};

// ---- Reads ----

export const listCategories = ({ parent, ...rest }) =>
  categories.list({ ...rest, parent: parent === 'root' ? null : parent });

// Nested tree: top-level categories, each with `children` (recursively).
export const getTree = async () => {
  const all = await categories.findAll();
  const byId = new Map(all.map((c) => [c.id, { ...c, children: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = node.parent && byId.get(node.parent);
    (parent ? parent.children : roots).push(node);
  }
  return roots;
};

// A category's id followed by the ids of all its subcategories, at every depth.
export const categoryTreeIds = async (id) => {
  const all = await categories.findAll();
  const childrenOf = new Map();
  for (const c of all) {
    if (!c.parent) continue;
    if (!childrenOf.has(c.parent)) childrenOf.set(c.parent, []);
    childrenOf.get(c.parent).push(c.id);
  }
  const ids = [];
  const visit = (current) => {
    ids.push(current);
    for (const child of childrenOf.get(current) ?? []) visit(child);
  };
  visit(id);
  return ids;
};

// Storefront tree: each category also gets `productCount` (active products in it and all its
// subcategories) and `coverImages` (up to 3 product photos from the same, for cards).
export const getPublicTree = async () => {
  const [tree, stats] = await Promise.all([getTree(), products.activeStatsBy('category')]);
  const decorate = (node) => {
    node.children.forEach(decorate);
    const own = stats.get(node.id) ?? { count: 0, images: [] };
    node.productCount = own.count + node.children.reduce((sum, c) => sum + c.productCount, 0);
    node.coverImages = [...new Set([...own.images, ...node.children.flatMap((c) => c.coverImages)])].slice(0, products.COVER_IMAGES);
  };
  tree.forEach(decorate);
  return tree;
};

// Storefront detail: as getCategory, with productCount and coverImages on the category and its subcategories.
export const getPublicCategory = async (idOrSlug) => {
  const category = await getCategory(idOrSlug);
  const find = (nodes) => {
    for (const n of nodes) {
      if (n.id === category.id) return n;
      const hit = find(n.children);
      if (hit) return hit;
    }
    return null;
  };
  const node = find(await getPublicTree());
  const byId = new Map((node?.children ?? []).map((c) => [c.id, c]));
  return {
    ...category,
    productCount: node?.productCount ?? 0,
    coverImages: node?.coverImages ?? [],
    children: category.children.map((c) => ({
      ...c,
      productCount: byId.get(c.id)?.productCount ?? 0,
      coverImages: byId.get(c.id)?.coverImages ?? [],
    })),
  };
};

// By id or slug, with its direct subcategories and the path to it (for breadcrumbs).
export const getCategory = async (idOrSlug) => {
  const category =
    (categories.isValidId(idOrSlug) && (await categories.findById(idOrSlug))) ||
    (await categories.findBySlug(String(idOrSlug).toLowerCase()));
  if (!category) throw notFound();
  const [children, ancestors] = await Promise.all([categories.findChildren(category.id), ancestorsOf(category)]);
  return { ...category, ancestors, children };
};

// ---- Writes (admin) ----

export const createCategory = async ({ title, slug, description, parent }) => {
  if (parent) await assertParentExists(parent);
  if (slug && (await categories.slugExists(slug))) throw new AppError(409, 'A category with this slug already exists');
  return categories.create({
    title,
    slug: slug ?? (await freeSlug(title)),
    description,
    parent,
  });
};

export const updateCategory = async (id, fields) => {
  await loadCategory(id);
  if (fields.parent) {
    await assertParentExists(fields.parent);
    await assertNoCycle(id, fields.parent);
  }
  if (fields.slug && (await categories.slugExists(fields.slug, id))) {
    throw new AppError(409, 'A category with this slug already exists');
  }
  return categories.update(id, fields);
};

// Refuses while subcategories or products exist, so nothing is orphaned or deleted by surprise.
export const deleteCategory = async (id) => {
  await loadCategory(id);
  const childCount = await categories.countChildren(id);
  if (childCount) {
    throw new AppError(409, `This category has ${childCount} subcategor${childCount === 1 ? 'y' : 'ies'}. Move or delete them first`);
  }
  const productCount = await products.countByCategory(id);
  if (productCount) {
    throw new AppError(409, `${productCount} product${productCount === 1 ? ' is' : 's are'} in this category. Move or delete ${productCount === 1 ? 'it' : 'them'} first`);
  }
  const removed = await categories.remove(id);
  await storage.deleteFileByUrl(removed?.image);
};

export const setImage = async (id, file) => {
  const before = await loadCategory(id);
  const { url } = await storage.uploadFile({
    key: `categories/${id}/${crypto.randomUUID()}.${file.extension}`,
    body: file.buffer,
    contentType: file.detectedType,
    cacheControl: 'public, max-age=31536000, immutable', // each upload gets a new key
  });
  const category = await categories.update(id, { image: url });
  await storage.deleteFileByUrl(before.image);
  return category;
};

export const removeImage = async (id) => {
  const before = await loadCategory(id);
  const category = await categories.update(id, { image: null });
  await storage.deleteFileByUrl(before.image);
  return category;
};
