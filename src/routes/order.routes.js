import { Router } from 'express';
import * as order from '../controllers/order.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { myOrdersQuerySchema, placeOrderSchema } from '../validators/order.validator.js';

// The customer's orders. Mounted at /api/orders. Staff routes are under /api/admin/orders.
const router = Router();

// Public: delivery rates, payment methods and districts for the checkout form.
router.get('/checkout-options', order.checkoutOptions);

router.use(authenticate);

router.get('/', validate({ query: myOrdersQuerySchema }), order.listMine);
// Places the customer's cart as an order (cash on delivery).
router.post('/', validate({ body: placeOrderSchema }), order.place);
// The address of the latest order, to fill in checkout. Must stay above /:number.
router.get('/last-address', order.lastAddress);
router.get('/:number', order.getMine);
router.post('/:number/cancel', order.cancelMine);

export default router;
