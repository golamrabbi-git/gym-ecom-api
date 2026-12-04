import * as categoryService from '../services/category.service.js';

// Bodies and queries are validated by the validate() middleware on each route.

// ---- Public + admin reads ----
export const tree = async (_req, res) => res.json({ categories: await categoryService.getTree() });

export const get = async (req, res) => res.json({ category: await categoryService.getCategory(req.params.idOrSlug) });

// ---- Storefront: the same, with product counts and cover photos ----
export const publicTree = async (_req, res) => res.json({ categories: await categoryService.getPublicTree() });

export const publicGet = async (req, res) =>
  res.json({ category: await categoryService.getPublicCategory(req.params.idOrSlug) });

// ---- Admin ----
export const list = async (req, res) => res.json(await categoryService.listCategories(req.validatedQuery));

export const create = async (req, res) => {
  res.status(201).json({ category: await categoryService.createCategory(req.body) });
};

export const update = async (req, res) => {
  res.json({ category: await categoryService.updateCategory(req.params.id, req.body) });
};

export const remove = async (req, res) => {
  await categoryService.deleteCategory(req.params.id);
  res.status(204).end();
};

export const uploadImage = async (req, res) => {
  res.json({ category: await categoryService.setImage(req.params.id, req.file) });
};

export const deleteImage = async (req, res) => {
  res.json({ category: await categoryService.removeImage(req.params.id) });
};
