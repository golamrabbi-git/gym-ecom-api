import { Router } from 'express';
import * as address from '../controllers/address.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createAddressSchema, updateAddressSchema } from '../validators/address.validator.js';

// The customer's saved delivery addresses. Mounted at /api/addresses.
const router = Router();

router.use(authenticate);

router.get('/', address.list);
router.post('/', validate({ body: createAddressSchema }), address.create);
router.patch('/:id', validate({ body: updateAddressSchema }), address.update);
router.post('/:id/default', address.makeDefault);
// Returns the remaining addresses (the default may have moved).
router.delete('/:id', address.remove);

export default router;
