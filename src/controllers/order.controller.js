import * as orderService from '../services/order.service.js';
import { DIVISIONS } from '../constants/locations.js';

// Bodies and queries are validated by validate() on each route (parsed query on req.validatedQuery).

// ---- Public ----

/** Delivery rates and the districts an address can use, for the checkout form. */
export const checkoutOptions = (_req, res) =>
  res.json({ delivery: orderService.deliveryRates(), paymentMethods: ['cod'], divisions: DIVISIONS });

// ---- Customer (req.user set by authenticate) ----

export const place = async (req, res) => res.status(201).json({ order: await orderService.placeOrder(req.user.id, req.body) });

export const listMine = async (req, res) => res.json(await orderService.listMyOrders(req.user.id, req.validatedQuery));

export const getMine = async (req, res) => res.json({ order: await orderService.getMyOrder(req.user.id, req.params.number) });

export const lastAddress = async (req, res) => res.json({ address: await orderService.lastAddress(req.user.id) });

export const cancelMine = async (req, res) => {
  res.json({ order: await orderService.cancelMyOrder(req.user.id, req.params.number) });
};

// ---- Staff (req.admin set by authenticateAdmin) ----

export const list = async (req, res) => res.json(await orderService.listOrders(req.validatedQuery));

export const get = async (req, res) => res.json({ order: await orderService.getOrder(req.params.number) });

export const update = async (req, res) => {
  res.json({ order: await orderService.updateOrder(req.params.number, req.body, req.admin) });
};
