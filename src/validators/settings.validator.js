import { z } from 'zod';
import { atLeastOne, emailSchema } from './common.js';

const MAX_TAKA = 1_000_000;
const taka = (field) => {
  const message = `${field} must be a whole number of taka from 0 to ${MAX_TAKA.toLocaleString('en')}`;
  return z.number({ error: message }).int(message).min(0, message).max(MAX_TAKA, message);
};

export const updateDeliverySchema = z
  .object({
    insideDhaka: taka('Inside Dhaka rate').optional(),
    outsideDhaka: taka('Outside Dhaka rate').optional(),
    // 0 turns free delivery off.
    freeOver: taka('Free delivery threshold').optional(),
  })
  .refine(atLeastOne(['insideDhaka', 'outsideDhaka', 'freeOver']), { message: 'Send at least one rate to change' });

// Optional text: empty or null clears it.
const optionalText = (field, max) =>
  z
    .string({ error: `${field} can be at most ${max} characters` })
    .trim()
    .max(max, `${field} can be at most ${max} characters`)
    .transform((v) => v || null)
    .nullable()
    .optional();

const PROFILE_FIELDS = ['name', 'address', 'phone', 'email', 'invoiceNote'];
export const updateProfileSchema = z
  .object({
    name: z.string({ error: 'Store name is required (1-80 characters)' }).trim().min(1, 'Store name is required (1-80 characters)').max(80, 'Store name is required (1-80 characters)').optional(),
    address: optionalText('Address', 200),
    phone: optionalText('Phone', 40),
    email: z.union([z.literal('').transform(() => null), emailSchema]).nullable().optional(),
    invoiceNote: optionalText('Invoice note', 300),
  })
  .refine(atLeastOne(PROFILE_FIELDS), { message: `Send at least one of: ${PROFILE_FIELDS.join(', ')}` });
