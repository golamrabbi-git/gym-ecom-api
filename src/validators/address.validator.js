import { z } from 'zod';
import mongoose from 'mongoose';
import { DISTRICTS } from '../constants/locations.js';
import { atLeastOne, nameSchema, phoneSchema } from './common.js';

const text = (field, min, max) => {
  const message = min ? `${field} is required (${min}-${max} characters)` : `${field} can be at most ${max} characters`;
  return z.string({ error: message }).trim().min(min, message).max(max, message);
};

// Optional text: empty means "none". On updates, null or '' removes it.
const optionalText = (field, max) =>
  text(field, 0, max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null));

// The fields of a delivery address. The division is worked out from the district.
export const addressFields = {
  name: nameSchema,
  phone: phoneSchema,
  district: z.enum(DISTRICTS, { error: 'Choose a district' }),
  area: text('Area or thana', 2, 80),
  street: text('Street address', 5, 200),
  note: optionalText('Note', 200),
};

/** An address typed at checkout (copied onto the order). */
export const addressSchema = z.object(addressFields, { error: 'Address is required' });

const savedExtras = {
  label: optionalText('Label', 30),
  isDefault: z.boolean({ error: 'isDefault must be true or false' }).optional(),
};

export const createAddressSchema = z.object({ ...addressFields, ...savedExtras });

export const updateAddressSchema = z
  .object(Object.fromEntries(Object.entries({ ...addressFields, ...savedExtras }).map(([k, s]) => [k, s.optional()])))
  .refine(atLeastOne([...Object.keys(addressFields), ...Object.keys(savedExtras)]), { message: 'Send at least one field to change' });

export const addressIdSchema = z
  .string({ error: 'addressId must be an address id' })
  .refine(mongoose.isValidObjectId, 'addressId must be an address id');
