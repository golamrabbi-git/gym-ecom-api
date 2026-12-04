import { Router } from 'express';
import * as product from '../controllers/product.controller.js';
import { validate } from '../middlewares/validate.js';
import { publicFilterOptionsQuerySchema, publicProductListQuerySchema } from '../validators/product.validator.js';

// Public, read-only (storefront). Mounted at /api/products. Only active products are visible.
const router = Router();

// ?category=&brand= (id or slug), flavour, minPrice, maxPrice, inStock, featured, q, sort, page, limit
router.get('/', validate({ query: publicProductListQuerySchema }), product.listPublic);
// What the filters can offer: { flavours: [{ name, count }], price: { min, max } | null }. ?category=&brand=&q=
router.get('/filters', validate({ query: publicFilterOptionsQuerySchema }), product.filterOptions);
router.get('/:slug', product.getPublic);

export default router;
