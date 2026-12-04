import { z } from 'zod';
import { atLeastOne } from './common.js';
import { SLUG_PATTERN } from '../utils/slug.js';

const nameSchema = z
  .string({ error: 'Name is required (1-80 characters)' })
  .trim()
  .min(1, 'Name is required (1-80 characters)')
  .max(80, 'Name is required (1-80 characters)');

const SLUG_MESSAGE = 'Slug must be 1-100 lowercase letters, digits and single hyphens, e.g. optimum-nutrition';
const slugSchema = z.string({ error: SLUG_MESSAGE }).trim().toLowerCase().max(100, SLUG_MESSAGE).regex(SLUG_PATTERN, SLUG_MESSAGE);

// Empty string is treated as "no description".
const descriptionSchema = z
  .string({ error: 'Description must be text (max 1000 characters)' })
  .trim()
  .max(1000, 'Description must be text (max 1000 characters)')
  .transform((v) => v || null);

const noLogoSchema = z.never({ error: 'Logo can only be set by uploading a file to PUT /api/admin/brands/:id/logo' }).optional();

export const createBrandSchema = z.object({
  name: nameSchema,
  slug: slugSchema.optional(), // generated from the name when left out
  description: descriptionSchema.optional().transform((v) => v ?? undefined),
  logo: noLogoSchema,
});

const UPDATE_FIELDS = ['name', 'slug', 'description'];
export const updateBrandSchema = z
  .object({
    name: nameSchema.optional(),
    slug: slugSchema.optional(),
    description: descriptionSchema.nullable().optional(), // null or "" removes it
    logo: noLogoSchema,
  })
  .refine(atLeastOne(UPDATE_FIELDS), { message: `Provide at least one of: ${UPDATE_FIELDS.join(', ')}` });

export const brandListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().slice(0, 100) : undefined)),
});
