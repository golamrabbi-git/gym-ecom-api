import { z } from 'zod';
import mongoose from 'mongoose';
import { atLeastOne, enumSchema, paginationShape } from './common.js';
import { SLUG_PATTERN } from '../utils/slug.js';
import { MAX_IMAGES, PRODUCT_STATUSES } from '../models/product.model.js';

const MAX_PRICE = 10_000_000; // ৳1 crore: a sanity cap, not a business rule
const MAX_STOCK = 1_000_000;

const idSchema = (field) =>
  z.string({ error: `${field} must be an id` }).refine(mongoose.isValidObjectId, `${field} must be an id`);

const text = (field, min, max) =>
  z
    .string({ error: `${field} is required (${min}-${max} characters)` })
    .trim()
    .min(min, `${field} is required (${min}-${max} characters)`)
    .max(max, `${field} is required (${min}-${max} characters)`);

const titleSchema = text('Title', 1, 150);

const SLUG_MESSAGE = 'Slug must be 1-100 lowercase letters, digits and single hyphens, e.g. on-gold-standard-whey';
const slugSchema = z.string({ error: SLUG_MESSAGE }).trim().toLowerCase().max(100, SLUG_MESSAGE).regex(SLUG_PATTERN, SLUG_MESSAGE);

const descriptionSchema = z
  .string({ error: 'Description must be text (max 5000 characters)' })
  .trim()
  .max(5000, 'Description must be text (max 5000 characters)')
  .transform((v) => v || null);

const keyFeaturesSchema = z
  .array(text('Each key feature', 1, 150), { error: 'keyFeatures must be a list of short texts' })
  .max(10, 'At most 10 key features');

const statusSchema = enumSchema(PRODUCT_STATUSES, 'status');

const priceSchema = (field) =>
  z
    .number({ error: `${field} must be a whole number of taka` })
    .int(`${field} must be a whole number of taka`)
    .min(0, `${field} can't be negative`)
    .max(MAX_PRICE, `${field} is too large`);

const stockSchema = z
  .number({ error: 'Stock must be a whole number' })
  .int('Stock must be a whole number')
  .min(0, "Stock can't be negative")
  .max(MAX_STOCK, 'Stock is too large');

const SKU_MESSAGE = 'SKU must be 1-64 letters, digits and single hyphens, e.g. ON-GSW-5LB-RR';
const skuSchema = z
  .string({ error: SKU_MESSAGE })
  .trim()
  .toUpperCase()
  .max(64, SKU_MESSAGE)
  .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, SKU_MESSAGE);

const compareAtAbovePrice = (v) => v.compareAtPrice == null || v.price === undefined || v.compareAtPrice > v.price;
const COMPARE_AT_MESSAGE = 'compareAtPrice must be greater than price';

const variantSchema = z
  .object({
    id: idSchema('Variant id').optional(), // send an existing variant's id to keep it (updates)
    sku: skuSchema,
    weight: text('Weight', 1, 30),
    flavour: text('Flavour', 1, 60),
    price: priceSchema('Price'),
    compareAtPrice: priceSchema('compareAtPrice').nullable().optional(),
    stock: stockSchema.default(0),
    // The stock the editor showed when it was opened. With it, the change (stock - stockWas) is applied
    // to the current stock, so units an order took meanwhile are never put back by a save.
    stockWas: stockSchema.optional(),
    isActive: z.boolean({ error: 'isActive must be true or false' }).default(true),
  })
  .refine(compareAtAbovePrice, { path: ['compareAtPrice'], message: COMPARE_AT_MESSAGE });

// 1-100 variants; SKUs and weight + flavour pairs unique within the product (case-insensitive).
const variantsSchema = z
  .array(variantSchema, { error: 'variants must be a list' })
  .min(1, 'Add at least one variant')
  .max(100, 'At most 100 variants')
  .superRefine((variants, ctx) => {
    const skus = new Set();
    const combos = new Set();
    variants.forEach((v, i) => {
      if (skus.has(v.sku)) ctx.addIssue({ code: 'custom', path: [i, 'sku'], message: `SKU ${v.sku} is used twice` });
      skus.add(v.sku);
      const combo = `${v.weight.toLowerCase()}|${v.flavour.toLowerCase()}`;
      if (combos.has(combo)) {
        ctx.addIssue({ code: 'custom', path: [i, 'flavour'], message: `${v.weight} / ${v.flavour} is listed twice` });
      }
      combos.add(combo);
    });
  });

const IMAGES_UPLOAD_ONLY = 'Images can only be added by uploading to POST /api/admin/products/:id/images';
const noImagesSchema = z.never({ error: IMAGES_UPLOAD_ONLY }).optional();

export const createProductSchema = z.object({
  title: titleSchema,
  slug: slugSchema.optional(), // generated from the title when left out
  brand: idSchema('brand'),
  category: idSchema('category'),
  description: descriptionSchema.optional().transform((v) => v ?? undefined),
  keyFeatures: keyFeaturesSchema.optional(),
  variants: variantsSchema,
  status: statusSchema.optional(), // default inactive
  isFeatured: z.boolean({ error: 'isFeatured must be true or false' }).optional(),
  images: noImagesSchema,
});

const UPDATE_FIELDS = ['title', 'slug', 'brand', 'category', 'description', 'keyFeatures', 'variants', 'status', 'isFeatured'];
export const updateProductSchema = z
  .object({
    title: titleSchema.optional(),
    slug: slugSchema.optional(),
    brand: idSchema('brand').optional(),
    category: idSchema('category').optional(),
    description: descriptionSchema.nullable().optional(), // null or "" removes it
    keyFeatures: keyFeaturesSchema.optional(),
    variants: variantsSchema.optional(), // replaces the whole list; send `id` to keep a variant
    status: statusSchema.optional(),
    isFeatured: z.boolean({ error: 'isFeatured must be true or false' }).optional(),
    images: noImagesSchema,
  })
  .refine(atLeastOne(UPDATE_FIELDS), { message: `Provide at least one of: ${UPDATE_FIELDS.join(', ')}` });

// Quick edit of one variant (price / stock from the product table).
const VARIANT_FIELDS = ['price', 'compareAtPrice', 'stock', 'isActive'];
export const updateVariantSchema = z
  .object({
    price: priceSchema('Price').optional(),
    compareAtPrice: priceSchema('compareAtPrice').nullable().optional(), // null removes it
    stock: stockSchema.optional(),
    stockWas: stockSchema.optional(), // see variantSchema
    isActive: z.boolean({ error: 'isActive must be true or false' }).optional(),
  })
  .refine(atLeastOne(VARIANT_FIELDS), { message: `Provide at least one of: ${VARIANT_FIELDS.join(', ')}` });

const altSchema = z.string({ error: 'alt must be text (max 150 characters)' }).trim().max(150, 'alt must be text (max 150 characters)');

// Multipart text field sent with an image upload.
export const imageUploadFieldsSchema = z.object({ alt: altSchema.optional().default('') });

// Reorder images or change their alt text. The list must hold exactly the product's current images.
export const updateImagesSchema = z.object({
  images: z
    .array(z.object({ url: z.string({ error: 'Each image needs its url' }), alt: altSchema.optional().default('') }), {
      error: 'images must be a list of { url, alt }',
    })
    .max(MAX_IMAGES, `At most ${MAX_IMAGES} images`),
});

export const adminProductListQuerySchema = z.object({
  ...paginationShape,
  status: statusSchema.optional(),
  category: idSchema('category').optional(),
  brand: idSchema('brand').optional(),
});

// Lenient number for query strings: missing or invalid -> undefined.
const optionalInt = z
  .any()
  .optional()
  .transform((v) => {
    const n = Number.parseInt(v, 10);
    return Number.isNaN(n) || n < 0 ? undefined : n;
  });
const flag = z
  .any()
  .optional()
  .transform((v) => v === 'true' || v === '1');

export const publicFilterOptionsQuerySchema = z.object({
  category: z.string().trim().max(100).optional(), // id or slug
  brand: z.string().trim().max(100).optional(), // id or slug
  q: paginationShape.q,
});

export const publicProductListQuerySchema = z.object({
  ...paginationShape,
  category: z.string().trim().max(100).optional(), // id or slug
  brand: z.string().trim().max(100).optional(), // id or slug
  flavour: z.string().trim().max(60).optional(),
  minPrice: optionalInt,
  maxPrice: optionalInt,
  inStock: flag,
  featured: flag,
  sort: enumSchema(['newest', 'price_asc', 'price_desc'], 'sort').default('newest'),
});
