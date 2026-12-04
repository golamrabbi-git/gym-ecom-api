import * as cartService from '../services/cart.service.js';

// Customer routes: req.user is set by authenticate. Bodies are validated by validate() on each route.

export const get = async (req, res) => res.json({ cart: await cartService.getCart(req.user.id) });

export const addItem = async (req, res) => res.json({ cart: await cartService.addItem(req.user.id, req.body) });

export const updateItem = async (req, res) => {
  res.json({ cart: await cartService.updateItem(req.user.id, req.params.variantId, req.body) });
};

export const removeItem = async (req, res) => {
  res.json({ cart: await cartService.removeItem(req.user.id, req.params.variantId) });
};

export const clear = async (req, res) => res.json({ cart: await cartService.clearCart(req.user.id) });

export const acceptPrices = async (req, res) => res.json({ cart: await cartService.acceptPrices(req.user.id) });

export const merge = async (req, res) => res.json(await cartService.mergeCart(req.user.id, req.body));

// Public: a guest's browser cart, checked against the catalog. Nothing is stored.
export const preview = async (req, res) => res.json({ cart: await cartService.previewCart(req.body) });
