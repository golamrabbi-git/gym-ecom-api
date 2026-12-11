import * as productService from '../services/product.service.js';
import AppError from '../utils/AppError.js';
import { imageUploadFieldsSchema } from '../validators/product.validator.js';

// Bodies and queries are validated by the validate() middleware on each route.

// ---- Storefront ----
export const listPublic = async (req, res) => res.json(await productService.listPublic(req.validatedQuery));

export const filterOptions = async (req, res) => res.json(await productService.publicFilterOptions(req.validatedQuery));

export const getPublic = async (req, res) => res.json({ product: await productService.getPublic(req.params.slug) });

// ---- Admin ----
export const list = async (req, res) => res.json(await productService.listAdmin(req.validatedQuery));

export const get = async (req, res) => res.json({ product: await productService.getProduct(req.params.id) });

export const create = async (req, res) => {
  res.status(201).json({ product: await productService.createProduct(req.body, req.admin) });
};

export const update = async (req, res) => {
  res.json({ product: await productService.updateProduct(req.params.id, req.body, req.admin) });
};

export const updateVariant = async (req, res) => {
  res.json({ product: await productService.updateVariant(req.params.id, req.params.variantId, req.body, req.admin) });
};

export const remove = async (req, res) => {
  await productService.deleteProduct(req.params.id);
  res.status(204).end();
};

// multipart/form-data: the file in "image", optional text field "alt".
// The text fields only exist after multer has parsed the form, so they are validated here.
export const addImage = async (req, res) => {
  const result = imageUploadFieldsSchema.safeParse(req.body ?? {});
  if (!result.success) {
    throw new AppError(400, 'Validation failed', [{ field: 'alt', message: result.error.issues[0].message }]);
  }
  res.status(201).json({ product: await productService.addImage(req.params.id, req.file, result.data.alt) });
};

export const updateImages = async (req, res) => {
  res.json({ product: await productService.updateImages(req.params.id, req.body) });
};

export const removeImage = async (req, res) => {
  res.json({ product: await productService.removeImage(req.params.id, req.params.index) });
};
