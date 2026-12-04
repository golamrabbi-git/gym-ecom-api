import { Router } from 'express';
import * as category from '../controllers/category.controller.js';

// Public, read-only (storefront). Mounted at /api/categories.
const router = Router();

router.get('/', category.publicTree); // nested tree of all categories, with product counts and cover photos
router.get('/:idOrSlug', category.publicGet); // one category with its subcategories and breadcrumb

export default router;
