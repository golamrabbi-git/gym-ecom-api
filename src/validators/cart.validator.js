import { z } from 'zod';
import mongoose from 'mongoose';
import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from '../models/cart.model.js';

const variantIdSchema = z
  .string({ error: 'variantId must be a variant id' })
  .refine(mongoose.isValidObjectId, 'variantId must be a variant id');

const QUANTITY_MESSAGE = `Quantity must be a whole number from 1 to ${MAX_QUANTITY_PER_LINE}`;
const quantitySchema = z
  .number({ error: QUANTITY_MESSAGE })
  .int(QUANTITY_MESSAGE)
  .min(1, QUANTITY_MESSAGE)
  .max(MAX_QUANTITY_PER_LINE, QUANTITY_MESSAGE);

export const addItemSchema = z.object({
  variantId: variantIdSchema,
  quantity: quantitySchema.default(1),
});

export const updateItemSchema = z.object({ quantity: quantitySchema });

// A guest cart from the browser. Quantities over the limit are accepted here and capped by the merge,
// so one stale line never makes the whole merge fail.
export const mergeCartSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: variantIdSchema,
        quantity: z.number({ error: 'Quantity must be a whole number' }).int('Quantity must be a whole number').min(1).max(1000),
      }),
      { error: 'items must be a list' },
    )
    .max(MAX_CART_LINES, `At most ${MAX_CART_LINES} items`),
});

// A guest (browser) cart to price and check without logging in. `price` is the price the guest
// saw when adding, used only to flag a price change; it is never charged.
export const previewCartSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: variantIdSchema,
        quantity: z.number({ error: 'Quantity must be a whole number' }).int('Quantity must be a whole number').min(1).max(1000),
        price: z.number().int().min(0).optional(),
      }),
      { error: 'items must be a list' },
    )
    .max(MAX_CART_LINES, `At most ${MAX_CART_LINES} items`),
});
