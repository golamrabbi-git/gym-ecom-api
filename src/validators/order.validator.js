import { z } from 'zod';
import { DISTRICTS } from '../constants/locations.js';
import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES } from '../models/order.model.js';
import { atLeastOne, enumSchema, nameSchema, paginationShape, phoneSchema } from './common.js';

const text = (field, min, max) => {
  const message = min ? `${field} is required (${min}-${max} characters)` : `${field} can be at most ${max} characters`;
  return z.string({ error: message }).trim().min(min, message).max(max, message);
};

export const addressSchema = z.object(
  {
    name: nameSchema,
    phone: phoneSchema,
    district: z.enum(DISTRICTS, { error: 'Choose a district' }),
    area: text('Area or thana', 2, 80),
    street: text('Street address', 5, 200),
    note: text('Note', 0, 200)
      .optional()
      .transform((v) => v || undefined),
  },
  { error: 'Address is required' },
);

export const placeOrderSchema = z.object({
  address: addressSchema,
  paymentMethod: enumSchema(PAYMENT_METHODS, 'paymentMethod').default('cod'),
});

export const myOrdersQuerySchema = z.object({ page: paginationShape.page, limit: paginationShape.limit });

// A day written as YYYY-MM-DD. `to` is inclusive, so it becomes the start of the next day.
const day = (field, nextDay) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+06:00`) : new Date(NaN); // Dhaka time
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: 'custom', message: `${field} must be a date like 2026-12-31` });
        return z.NEVER;
      }
      if (nextDay) d.setUTCDate(d.getUTCDate() + 1);
      return d;
    });

export const adminOrderListQuerySchema = z.object({
  ...paginationShape,
  status: enumSchema(ORDER_STATUSES, 'status').optional(),
  paymentStatus: enumSchema(PAYMENT_STATUSES, 'paymentStatus').optional(),
  from: day('from', false),
  to: day('to', true),
});

export const updateOrderSchema = z
  .object({
    status: enumSchema(ORDER_STATUSES, 'status').optional(),
    paymentStatus: enumSchema(PAYMENT_STATUSES, 'paymentStatus').optional(),
    // null removes it.
    trackingNumber: z
      .string({ error: 'Tracking number can be at most 80 characters' })
      .trim()
      .max(80, 'Tracking number can be at most 80 characters')
      .transform((v) => v || null)
      .nullable()
      .optional(),
    note: text('Note', 0, 500)
      .optional()
      .transform((v) => v || undefined),
    // For status "returned": put the items back in stock.
    restock: z.boolean({ error: 'restock must be true or false' }).optional(),
  })
  .refine(atLeastOne(['status', 'paymentStatus', 'trackingNumber', 'note']), {
    message: 'Send at least one of: status, paymentStatus, trackingNumber, note',
  });
