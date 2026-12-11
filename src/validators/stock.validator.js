import { z } from 'zod';
import { MOVEMENT_REASONS } from '../models/stockMovement.model.js';
import { enumSchema, paginationShape } from './common.js';
import { day } from './order.validator.js';

// Stock history filters. `q` matches SKU, product title or order number.
export const stockMovementQuerySchema = z.object({
  ...paginationShape,
  product: z.string().optional(),
  variant: z.string().optional(),
  reason: enumSchema(MOVEMENT_REASONS, 'reason').optional(),
  from: day('from', false),
  to: day('to', true),
});
