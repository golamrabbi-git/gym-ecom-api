import { Router } from 'express';
import * as order from '../controllers/order.controller.js';
import * as coupon from '../controllers/coupon.controller.js';
import * as invoice from '../controllers/invoice.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { myOrdersQuerySchema, placeOrderSchema } from '../validators/order.validator.js';
import { checkCouponSchema } from '../validators/coupon.validator.js';

// The customer's orders. Mounted at /api/orders. Staff routes are under /api/admin/orders.
const router = Router();

// Public: delivery rates, payment methods and districts for the checkout form.
router.get('/checkout-options', order.checkoutOptions);

router.use(authenticate);

router.get('/', validate({ query: myOrdersQuerySchema }), order.listMine);
// What a coupon code would take off the cart (checked again when the order is placed).
router.post('/coupon', validate({ body: checkCouponSchema }), coupon.check);
// Places the customer's cart as an order (cash on delivery).
router.post('/', validate({ body: placeOrderSchema }), order.place);
router.get('/:number', order.getMine);
router.post('/:number/cancel', order.cancelMine);
// The order's invoice as a PDF (?download=1 to save it).
router.get('/:number/invoice', invoice.mine);

export default router;
