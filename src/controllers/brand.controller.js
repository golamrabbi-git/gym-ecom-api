import * as brandService from '../services/brand.service.js';

// Bodies and queries are validated by the validate() middleware on each route.

export const list = async (req, res) => res.json({ brands: await brandService.listBrands(req.validatedQuery) });

// Storefront: with product counts and cover photos.
export const publicList = async (req, res) => res.json({ brands: await brandService.listPublicBrands(req.validatedQuery) });

export const get = async (req, res) => res.json({ brand: await brandService.getBrand(req.params.idOrSlug) });

export const create = async (req, res) => res.status(201).json({ brand: await brandService.createBrand(req.body) });

export const update = async (req, res) => res.json({ brand: await brandService.updateBrand(req.params.id, req.body) });

export const remove = async (req, res) => {
  await brandService.deleteBrand(req.params.id);
  res.status(204).end();
};

export const uploadLogo = async (req, res) => res.json({ brand: await brandService.setLogo(req.params.id, req.file) });

export const deleteLogo = async (req, res) => res.json({ brand: await brandService.removeLogo(req.params.id) });
