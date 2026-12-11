import { z } from 'zod';
import { atLeastOne } from './common.js';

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
