import { Router } from 'express';
import * as cart from '../controllers/cart.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { addItemSchema, mergeCartSchema, updateItemSchema } from '../validators/cart.validator.js';

// The logged-in customer's cart. Mounted at /api/cart. Design: docs/cart.md
const router = Router();

router.use(authenticate);

router.get('/', cart.get);
router.delete('/', cart.clear);
router.post('/items', validate({ body: addItemSchema }), cart.addItem);
router.patch('/items/:variantId', validate({ body: updateItemSchema }), cart.updateItem);
router.delete('/items/:variantId', cart.removeItem);
router.post('/accept-prices', cart.acceptPrices);
// The guest (browser) cart, sent right after login.
router.post('/merge', validate({ body: mergeCartSchema }), cart.merge);

export default router;
