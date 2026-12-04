import crypto from 'node:crypto';
import * as storage from './storage.service.js';
import * as brands from '../models/brand.store.js';
import * as products from '../models/product.store.js';
import AppError from '../utils/AppError.js';
import { slugify, uniqueSlug } from '../utils/slug.js';

const notFound = () => new AppError(404, 'Brand not found');

const loadBrand = async (id) => {
  const brand = await brands.findById(id);
  if (!brand) throw notFound();
  return brand;
};

const freeSlug = (name) => uniqueSlug(slugify(name, 'brand'), (slug) => brands.slugExists(slug));

export const listBrands = (query) => brands.list(query);

// Storefront list: each brand also gets `productCount` (active products) and `coverImages`
// (up to 3 of their product photos, for cards).
export const listPublicBrands = async (query) => {
  const [list, stats] = await Promise.all([brands.list(query), products.activeStatsBy('brand')]);
  return list.map((b) => ({ ...b, productCount: stats.get(b.id)?.count ?? 0, coverImages: stats.get(b.id)?.images ?? [] }));
};

export const getBrand = async (idOrSlug) => {
  const brand = await brands.findByIdOrSlug(idOrSlug);
  if (!brand) throw notFound();
  return brand;
};

export const createBrand = async ({ name, slug, description }) => {
  if (slug && (await brands.slugExists(slug))) throw new AppError(409, 'A brand with this slug already exists');
  return brands.create({ name, slug: slug ?? (await freeSlug(name)), description });
};

export const updateBrand = async (id, fields) => {
  await loadBrand(id);
  if (fields.slug && (await brands.slugExists(fields.slug, id))) {
    throw new AppError(409, 'A brand with this slug already exists');
  }
  return brands.update(id, fields);
};

// Refused while products still use the brand, so no product is left pointing at nothing.
export const deleteBrand = async (id) => {
  await loadBrand(id);
  const count = await products.countByBrand(id);
  if (count) {
    throw new AppError(409, `${count} product${count === 1 ? ' uses' : 's use'} this brand. Move or delete ${count === 1 ? 'it' : 'them'} first`);
  }
  const removed = await brands.remove(id);
  await storage.deleteFileByUrl(removed?.logo);
};

export const setLogo = async (id, file) => {
  const before = await loadBrand(id);
  const { url } = await storage.uploadFile({
    key: `brands/${id}/${crypto.randomUUID()}.${file.extension}`,
    body: file.buffer,
    contentType: file.detectedType,
    cacheControl: 'public, max-age=31536000, immutable', // each upload gets a new key
  });
  const brand = await brands.update(id, { logo: url });
  await storage.deleteFileByUrl(before.logo);
  return brand;
};

export const removeLogo = async (id) => {
  const before = await loadBrand(id);
  const brand = await brands.update(id, { logo: null });
  await storage.deleteFileByUrl(before.logo);
  return brand;
};
