import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import * as category from '../controllers/category.controller.js';
import * as brand from '../controllers/brand.controller.js';
import * as product from '../controllers/product.controller.js';
import * as order from '../controllers/order.controller.js';
import * as settings from '../controllers/settings.controller.js';
import * as report from '../controllers/report.controller.js';
import * as coupon from '../controllers/coupon.controller.js';
import * as invoice from '../controllers/invoice.controller.js';
import { authenticateAdmin, requirePermission as can } from '../middlewares/adminAuth.js';
import { adminAuthLimiter, uploadLimiter } from '../middlewares/rateLimit.js';
import { FILE_TYPES, IMAGE_TYPES, uploadSingle } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import { adminLoginSchema, optionalRefreshTokenSchema } from '../validators/auth.validator.js';
import {
  adminListQuerySchema,
  changePasswordSchema,
  createAdminSchema,
  deleteFileSchema,
  permissionsSchema,
  updateAdminSchema,
  updateUserSchema,
  userListQuerySchema,
} from '../validators/admin.validator.js';
import {
  categoryListQuerySchema,
  createCategorySchema,
  updateCategorySchema,
} from '../validators/category.validator.js';
import { brandListQuerySchema, createBrandSchema, updateBrandSchema } from '../validators/brand.validator.js';
import {
  adminProductListQuerySchema,
  createProductSchema,
  updateImagesSchema,
  updateProductSchema,
  updateVariantSchema,
} from '../validators/product.validator.js';
import { adminOrderListQuerySchema, updateOrderSchema } from '../validators/order.validator.js';
import { updateDeliverySchema, updateProfileSchema } from '../validators/settings.validator.js';
import { stockMovementQuerySchema } from '../validators/stock.validator.js';
import { couponListQuerySchema, createCouponSchema, updateCouponSchema } from '../validators/coupon.validator.js';

const router = Router();

// Auth (public)
router.post('/auth/login', adminAuthLimiter, validate({ body: adminLoginSchema }), admin.login);
// refreshToken comes from the body, or from the admin_rt cookie when X-Auth-Mode: cookie is sent.
router.post('/auth/refresh', adminAuthLimiter, validate({ body: optionalRefreshTokenSchema }), admin.refresh);
router.post('/auth/logout', validate({ body: optionalRefreshTokenSchema }), admin.logout);

// Everything below needs a valid admin token.
router.use(authenticateAdmin);

router.get('/auth/me', admin.me);
router.patch('/auth/me/password', validate({ body: changePasswordSchema }), admin.changePassword);
router.get('/permissions', admin.listPermissions);

router.get('/admins', can('admins:read'), validate({ query: adminListQuerySchema }), admin.listAdmins);
router.post('/admins', can('admins:create'), validate({ body: createAdminSchema }), admin.createAdmin);
router.get('/admins/:id', can('admins:read'), admin.getAdmin);
router.patch('/admins/:id', can('admins:update'), validate({ body: updateAdminSchema }), admin.updateAdmin);
router.patch('/admins/:id/permissions', can('permissions:manage'), validate({ body: permissionsSchema }), admin.setPermissions);
router.delete('/admins/:id', can('admins:delete'), admin.deleteAdmin);

router.get('/users', can('users:read'), validate({ query: userListQuerySchema }), admin.listUsers);
router.get('/users/:id', can('users:read'), admin.getUser);
router.patch('/users/:id', can('users:update'), validate({ body: updateUserSchema }), admin.updateUser);
router.delete('/users/:id', can('users:delete'), admin.deleteUser);

// Categories. A subcategory is a category with a `parent`. /categories/tree must stay above /categories/:idOrSlug.
router.get('/categories', can('categories:read'), validate({ query: categoryListQuerySchema }), category.list);
router.get('/categories/tree', can('categories:read'), category.tree);
router.get('/categories/:idOrSlug', can('categories:read'), category.get);
router.post('/categories', can('categories:create'), validate({ body: createCategorySchema }), category.create);
router.patch('/categories/:id', can('categories:update'), validate({ body: updateCategorySchema }), category.update);
router.delete('/categories/:id', can('categories:delete'), category.remove);
// multipart/form-data, field "image": JPG, PNG or WebP up to 5 MB
router.put('/categories/:id/image', can('categories:update'), uploadLimiter, uploadSingle('image', { maxMB: 5, types: IMAGE_TYPES }), category.uploadImage);
router.delete('/categories/:id/image', can('categories:update'), category.deleteImage);

// Brands
router.get('/brands', can('brands:read'), validate({ query: brandListQuerySchema }), brand.list);
router.get('/brands/:idOrSlug', can('brands:read'), brand.get);
router.post('/brands', can('brands:create'), validate({ body: createBrandSchema }), brand.create);
router.patch('/brands/:id', can('brands:update'), validate({ body: updateBrandSchema }), brand.update);
router.delete('/brands/:id', can('brands:delete'), brand.remove);
// multipart/form-data, field "logo": JPG, PNG or WebP up to 2 MB
router.put('/brands/:id/logo', can('brands:update'), uploadLimiter, uploadSingle('logo', { maxMB: 2, types: IMAGE_TYPES }), brand.uploadLogo);
router.delete('/brands/:id/logo', can('brands:update'), brand.deleteLogo);

// Products (variants embedded). Images are managed only through the /images routes.
router.get('/products', can('products:read'), validate({ query: adminProductListQuerySchema }), product.list);
router.get('/products/:id', can('products:read'), product.get);
router.post('/products', can('products:create'), validate({ body: createProductSchema }), product.create);
router.patch('/products/:id', can('products:update'), validate({ body: updateProductSchema }), product.update);
router.delete('/products/:id', can('products:delete'), product.remove);
router.patch('/products/:id/variants/:variantId', can('products:update'), validate({ body: updateVariantSchema }), product.updateVariant);
// multipart/form-data, field "image" (JPG, PNG or WebP up to 5 MB) + optional text field "alt"; appended to the list
router.post('/products/:id/images', can('products:update'), uploadLimiter, uploadSingle('image', { maxMB: 5, types: IMAGE_TYPES }), product.addImage);
router.patch('/products/:id/images', can('products:update'), validate({ body: updateImagesSchema }), product.updateImages);
router.delete('/products/:id/images/:index', can('products:update'), product.removeImage);

// Orders, by number (e.g. GE-2026-000123). PATCH changes status, payment status, tracking number and/or adds a note.
router.get('/orders', can('orders:read'), validate({ query: adminOrderListQuerySchema }), order.list);
router.get('/orders/:number', can('orders:read'), order.get);
// PDFs: the invoice, and the packing slip (what to pack and what the courier collects).
router.get('/orders/:number/invoice', can('orders:read'), invoice.staffInvoice);
router.get('/orders/:number/packing-slip', can('orders:read'), invoice.packingSlip);
router.patch('/orders/:number', can('orders:update'), validate({ body: updateOrderSchema }), order.update);

// Coupons. Used coupons can't be deleted or change code, only be switched off.
router.get('/coupons', can('coupons:read'), validate({ query: couponListQuerySchema }), coupon.list);
router.get('/coupons/:id', can('coupons:read'), coupon.get);
router.post('/coupons', can('coupons:create'), validate({ body: createCouponSchema }), coupon.create);
router.patch('/coupons/:id', can('coupons:update'), validate({ body: updateCouponSchema }), coupon.update);
router.delete('/coupons/:id', can('coupons:delete'), coupon.remove);

// Reports for the dashboard, and the stock history (every change to a variant's stock).
router.get('/reports/sales', can('orders:read'), report.sales);
router.get('/reports/stock', can('products:read'), report.stockLevels);
router.get('/stock-movements', can('products:read'), validate({ query: stockMovementQuerySchema }), report.stockMovements);

// Store settings. Delivery rates apply to orders placed after the change.
router.get('/settings', can('settings:read'), settings.get);
router.patch('/settings/delivery', can('settings:update'), validate({ body: updateDeliverySchema }), settings.updateDelivery);
// Store name, address and contacts, printed on invoices.
router.patch('/settings/profile', can('settings:update'), validate({ body: updateProfileSchema }), settings.updateProfile);

// multipart/form-data, field "file": JPG, PNG, WebP, GIF or PDF up to 10 MB
router.post('/files', can('files:upload'), uploadLimiter, uploadSingle('file', { maxMB: 10, types: FILE_TYPES }), admin.uploadFile);
router.delete('/files', can('files:delete'), validate({ body: deleteFileSchema }), admin.deleteFile);

export default router;
