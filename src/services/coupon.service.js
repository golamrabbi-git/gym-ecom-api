import * as coupons from '../models/coupon.store.js';
import * as orders from '../models/order.store.js';
import * as carts from './cart.service.js';
import AppError from '../utils/AppError.js';
import { dhakaDate } from '../utils/dhaka.js';

// Design: docs/REQUIREMENTS.md, "Coupons". A coupon takes money off the cart subtotal, never off delivery.

const notFound = () => new AppError(404, 'Coupon not found');
const taka = (n) => `৳${n.toLocaleString('en-IN')}`;

/** The discount a coupon gives on a subtotal: whole taka, never more than the subtotal. */
export const discountFor = (coupon, subtotal) => {
  const raw = coupon.type === 'percent' ? Math.floor((subtotal * coupon.value) / 100) : coupon.value;
  const capped = coupon.type === 'percent' && coupon.maxDiscount ? Math.min(raw, coupon.maxDiscount) : raw;
  return Math.min(capped, subtotal);
};

/** What the customer may see about a coupon. */
const publicView = (c) => ({
  code: c.code,
  description: c.description,
  type: c.type,
  value: c.value,
  maxDiscount: c.maxDiscount,
  minSubtotal: c.minSubtotal,
});

/**
 * Finds a coupon and checks this customer can use it on this subtotal. Throws `status` with a
 * `couponCode` detail saying why not. Returns `{ coupon, discount }`.
 */
export const resolve = async (code, { userId, subtotal, session, status = 400 }) => {
  const refuse = (message) => new AppError(status, message, [{ field: 'couponCode', message }]);
  const coupon = await coupons.findByCode(code, session);
  const today = dhakaDate();
  if (!coupon || !coupon.isActive) throw refuse("This coupon code isn't valid");
  if (coupon.startsOn && today < coupon.startsOn) throw refuse("This coupon isn't active yet");
  if (coupon.endsOn && today > coupon.endsOn) throw refuse('This coupon has expired');
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) throw refuse('This coupon has been fully used');
  if (subtotal < coupon.minSubtotal) throw refuse(`Spend at least ${taka(coupon.minSubtotal)} to use this coupon`);
  if ((await orders.countCouponUses(userId, coupon.code, session)) >= coupon.perCustomerLimit) {
    throw refuse(coupon.perCustomerLimit === 1 ? "You've already used this coupon" : `You've used this coupon ${coupon.perCustomerLimit} times already`);
  }
  return { coupon, discount: discountFor(coupon, subtotal) };
};

/** Checkout: what the code would take off the customer's current cart. */
export const checkForCart = async (userId, code) => {
  const cart = await carts.getCart(userId);
  if (!cart.items.length) throw new AppError(400, 'Your cart is empty');
  const { coupon, discount } = await resolve(code, { userId, subtotal: cart.subtotal });
  return { coupon: publicView(coupon), discount, subtotal: cart.subtotal };
};

/**
 * Counts one use inside the order's transaction. Fails (409) if the last use went to someone else
 * a moment earlier.
 */
export const takeUse = async (coupon, session) => {
  if (!(await coupons.takeUse(coupon.id, session))) {
    const message = 'This coupon has been fully used';
    throw new AppError(409, message, [{ field: 'couponCode', message }]);
  }
};

/** Gives the use back when an order with a coupon is cancelled. */
export const returnUse = (code, session) => coupons.returnUse(code, session);

// ---- Staff ----

export const listCoupons = (query) => coupons.list(query, dhakaDate());

export const getCoupon = async (id) => {
  const coupon = await coupons.findById(id);
  if (!coupon) throw notFound();
  return coupon;
};

const staff = (admin) => ({ id: admin.id, name: admin.name });

/** Rules that involve more than one field (checked on the combined, saved values). */
const assertConsistent = (c) => {
  const bad = (field, message) => new AppError(400, message, [{ field, message }]);
  if (c.type === 'percent' && c.value > 100) throw bad('value', 'A percentage can be at most 100');
  if (c.type === 'fixed' && c.maxDiscount) throw bad('maxDiscount', 'A cap only applies to percentage coupons');
  if (c.startsOn && c.endsOn && c.endsOn < c.startsOn) throw bad('endsOn', 'The end date must be on or after the start date');
};

export const createCoupon = async (input, admin) => {
  assertConsistent(input);
  const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== null && v !== undefined));
  return coupons.create({ ...data, updatedBy: staff(admin) });
};

export const updateCoupon = async (id, fields, admin) => {
  const updated = await coupons.modify(id, (doc) => {
    if (fields.code && fields.code !== doc.code && doc.usedCount > 0) {
      throw new AppError(409, "A coupon that has been used can't change its code. Create a new coupon instead.", [
        { field: 'code', message: 'Already used, so the code is fixed' },
      ]);
    }
    for (const [key, value] of Object.entries(fields)) doc.set(key, value === null ? undefined : value);
    // Switching to a fixed amount drops a percentage cap.
    if (fields.type === 'fixed' && fields.maxDiscount === undefined) doc.set('maxDiscount', undefined);
    assertConsistent(doc.toObject());
    doc.updatedBy = staff(admin);
  });
  if (!updated) throw notFound();
  return updated;
};

/** Only coupons never used can be deleted; used ones are switched off instead, so orders keep their record. */
export const deleteCoupon = async (id) => {
  const coupon = await coupons.findById(id);
  if (!coupon) throw notFound();
  if (coupon.usedCount > 0) throw new AppError(409, 'This coupon has been used, so it can only be switched off');
  await coupons.remove(id);
};
