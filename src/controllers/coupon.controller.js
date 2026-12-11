import * as couponService from '../services/coupon.service.js';

// Bodies and queries are validated by validate() on each route (parsed query on req.validatedQuery).

// Customer (req.user): what a code takes off their cart.
export const check = async (req, res) => res.json(await couponService.checkForCart(req.user.id, req.body.code));

// Staff (req.admin).
export const list = async (req, res) => res.json(await couponService.listCoupons(req.validatedQuery));

export const get = async (req, res) => res.json({ coupon: await couponService.getCoupon(req.params.id) });

export const create = async (req, res) => res.status(201).json({ coupon: await couponService.createCoupon(req.body, req.admin) });

export const update = async (req, res) => res.json({ coupon: await couponService.updateCoupon(req.params.id, req.body, req.admin) });

export const remove = async (req, res) => {
  await couponService.deleteCoupon(req.params.id);
  res.status(204).end();
};
