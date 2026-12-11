import { z } from 'zod';
import { COUPON_TYPES } from '../models/coupon.model.js';
import { atLeastOne, enumSchema, paginationShape } from './common.js';

const CODE_MESSAGE = 'Code must be 3-30 letters, digits and single hyphens, e.g. EID-25';
export const couponCodeSchema = z
  .string({ error: CODE_MESSAGE })
  .trim()
  .toUpperCase()
  .min(3, CODE_MESSAGE)
  .max(30, CODE_MESSAGE)
  .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, CODE_MESSAGE);

const whole = (field, min, max) =>
  z
    .number({ error: `${field} must be a whole number` })
    .int(`${field} must be a whole number`)
    .min(min, `${field} must be at least ${min}`)
    .max(max, `${field} can be at most ${max.toLocaleString('en')}`);

const DAY_MESSAGE = 'Use a date like 2026-12-31';
const daySchema = z
  .string({ error: DAY_MESSAGE })
  .regex(/^\d{4}-\d{2}-\d{2}$/, DAY_MESSAGE)
  .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), DAY_MESSAGE);

const description = z
  .string({ error: 'Description can be at most 120 characters' })
  .trim()
  .max(120, 'Description can be at most 120 characters')
  .transform((v) => v || null);

// Optional fields take null to remove them (no cap, no dates, unlimited uses).
const fields = {
  code: couponCodeSchema,
  description: description.nullable().optional(),
  type: enumSchema(COUPON_TYPES, 'type'),
  value: whole('Value', 1, 1_000_000),
  maxDiscount: whole('Maximum discount', 1, 1_000_000).nullable().optional(),
  minSubtotal: whole('Minimum order', 0, 1_000_000),
  startsOn: daySchema.nullable().optional(),
  endsOn: daySchema.nullable().optional(),
  usageLimit: whole('Total uses', 1, 1_000_000).nullable().optional(),
  perCustomerLimit: whole('Uses per customer', 1, 1000),
  isActive: z.boolean({ error: 'isActive must be true or false' }),
};

export const createCouponSchema = z.object({
  ...fields,
  minSubtotal: fields.minSubtotal.default(0),
  perCustomerLimit: fields.perCustomerLimit.default(1),
  isActive: fields.isActive.default(true),
});

const FIELD_NAMES = Object.keys(fields);
export const updateCouponSchema = z
  .object(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()])))
  .refine(atLeastOne(FIELD_NAMES), { message: `Provide at least one of: ${FIELD_NAMES.join(', ')}` });

export const couponListQuerySchema = z.object({
  ...paginationShape,
  state: enumSchema(['active', 'scheduled', 'expired', 'inactive'], 'state').optional(),
});

// Checkout: try a code against the cart.
export const checkCouponSchema = z.object({ code: couponCodeSchema });
