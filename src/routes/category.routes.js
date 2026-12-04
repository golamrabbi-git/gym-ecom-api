import { Router } from 'express';
import * as category from '../controllers/category.controller.js';

// Public, read-only (storefront). Mounted at /api/categories.
const router = Router();

router.get('/', category.tree); // nested tree of all categories
router.get('/:idOrSlug', category.get); // one category with its subcategories and breadcrumb

export default router;
