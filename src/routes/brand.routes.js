import { Router } from 'express';
import * as brand from '../controllers/brand.controller.js';
import { validate } from '../middlewares/validate.js';
import { brandListQuerySchema } from '../validators/brand.validator.js';

// Public, read-only (storefront brand filter). Mounted at /api/brands.
const router = Router();

router.get('/', validate({ query: brandListQuerySchema }), brand.publicList); // with product counts and cover photos

export default router;
