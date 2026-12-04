import { z } from 'zod';
import mongoose from 'mongoose';
import { atLeastOne, paginationShape } from './common.js';

const titleSchema = z
  .string({ error: 'Title is required (1-80 characters)' })
  .trim()
  .min(1, 'Title is required (1-80 characters)')
  .max(80, 'Title is required (1-80 characters)');

const SLUG_MESSAGE = 'Slug must be 1-100 lowercase letters, digits and single hyphens, e.g. protein-powder';
const slugSchema = z
  .string({ error: SLUG_MESSAGE })
  .trim()
  .toLowerCase()
  .max(100, SLUG_MESSAGE)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, SLUG_MESSAGE);

// Empty string is treated as "no description".
const descriptionSchema = z
  .string({ error: 'Description must be text (max 1000 characters)' })
  .trim()
  .max(1000, 'Description must be text (max 1000 characters)')
  .transform((v) => v || null);

const objectIdSchema = (field) =>
  z.string({ error: `${field} must be a category id` }).refine(mongoose.isValidObjectId, `${field} must be a category id`);

const IMAGE_UPLOAD_ONLY = 'Image can only be set by uploading a file to PUT /api/admin/categories/:id/image';
const noImageSchema = z.never({ error: IMAGE_UPLOAD_ONLY }).optional();

export const createCategorySchema = z.object({
  title: titleSchema,
  slug: slugSchema.optional(), // generated from the title when left out
  description: descriptionSchema.optional().transform((v) => v ?? undefined),
  parent: objectIdSchema('parent').nullable().optional(), // omit or null = top-level category
  image: noImageSchema,
});

const UPDATE_FIELDS = ['title', 'slug', 'description', 'parent'];
export const updateCategorySchema = z
  .object({
    title: titleSchema.optional(),
    slug: slugSchema.optional(),
    description: descriptionSchema.nullable().optional(), // null or "" removes it
    parent: objectIdSchema('parent').nullable().optional(), // null makes it top-level
    image: noImageSchema,
  })
  .refine(atLeastOne(UPDATE_FIELDS), { message: `Provide at least one of: ${UPDATE_FIELDS.join(', ')}` });

// ?parent=root for top-level categories, ?parent=<id> for that category's subcategories.
export const categoryListQuerySchema = z.object({
  ...paginationShape,
  parent: z
    .union([z.literal('root'), objectIdSchema('parent')], { error: 'parent must be "root" or a category id' })
    .optional(),
});
