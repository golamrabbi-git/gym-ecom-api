import mongoose from 'mongoose';
import config from '../config/index.js';
import Cart from '../models/cart.model.js';
import * as orders from '../models/order.store.js';
import * as products from '../models/product.store.js';
import * as users from '../models/user.store.js';
import * as settings from '../models/settings.store.js';
import * as addressBook from './address.service.js';
import { MAX_ADDRESSES } from '../models/address.model.js';
import { NEXT_PAYMENT_STATUSES, NEXT_STATUSES } from '../models/order.model.js';
import { divisionOf, INSIDE_DHAKA_DISTRICT } from '../constants/locations.js';
import { statusOf } from './cart.service.js';
import * as stock from './stock.service.js';
import * as coupons from './coupon.service.js';
import AppError from '../utils/AppError.js';

// Design: docs/REQUIREMENTS.md, "Orders and stock" and "Payments". Stock counts are never revealed
// to the customer, not even in errors.

const notFound = () => new AppError(404, 'Order not found');

/** Runs `work(session)` in a MongoDB transaction; retried by the driver on transient conflicts. */
const inTransaction = (work) => mongoose.connection.transaction(work);

/** The delivery rates staff set (Store settings), for the storefront to show before the order is placed. */
export const deliveryRates = () => settings.deliveryRates();

export const deliveryChargeFor = ({ insideDhaka, outsideDhaka, freeOver }, district, subtotal) => {
  if (freeOver > 0 && subtotal >= freeOver) return 0;
  return district === INSIDE_DHAKA_DISTRICT ? insideDhaka : outsideDhaka;
};

const linesOf = (order) => order.items.map((i) => ({ product: i.product, variant: i.variant.toString(), quantity: i.quantity }));

/**
 * Places the customer's cart as an order. In one transaction: re-checks every line against the
 * live catalog, takes the stock, creates the order and empties the cart. If anything has changed
 * since the customer last saw the cart, nothing happens and they are sent back to review it.
 */
export const placeOrder = async (userId, { addressId, address: typed, saveAddress, paymentMethod, expectedTotal, couponCode }) => {
  const user = await users.findById(userId);
  if (!user) throw new AppError(401, 'Account not found');
  if (user.status !== 'active') throw new AppError(403, 'Your account is suspended');

  const order = await inTransaction(async (session) => {
    // Where it goes: a saved address of this customer, or the one typed at checkout.
    const saved = addressId ? await addressBook.findOwned(userId, addressId, session) : null;
    if (addressId && !saved) {
      throw new AppError(404, 'That address was not found. Choose another one.', [{ field: 'addressId', message: 'Address not found' }]);
    }
    const address = saved
      ? { name: saved.name, phone: saved.phone, district: saved.district, area: saved.area, street: saved.street, note: saved.note ?? undefined }
      : { ...typed, note: typed.note ?? undefined };

    const cart = await Cart.findOne({ user: userId }).session(session).lean();
    const items = cart?.items ?? [];
    if (!items.length) throw new AppError(400, 'Your cart is empty');

    const live = await products.findByVariantIds(
      items.map((i) => i.variant.toString()),
      session,
    );
    const changed = items.some((i) => statusOf({ ...i, variant: i.variant.toString() }, live.get(i.variant.toString())) !== 'ok');
    if (changed) {
      throw new AppError(409, 'Your cart has changed since you last saw it. Please review it before placing the order.', [
        { field: 'cart', message: 'cart_changed' },
      ]);
    }

    const lines = items.map((i) => {
      const { product, variant } = live.get(i.variant.toString());
      return {
        product: product.id,
        variant: variant.id,
        title: product.title,
        slug: product.slug,
        image: product.image ?? undefined,
        sku: variant.sku,
        weight: variant.weight,
        flavour: variant.flavour,
        unitPrice: variant.price,
        compareAtPrice: variant.compareAtPrice ?? undefined,
        quantity: i.quantity,
        lineTotal: variant.price * i.quantity,
      };
    });

    const { failed, stockAfter } = await products.takeStock(
      lines.map(({ product, variant, quantity }) => ({ product, variant, quantity })),
      session,
    );
    if (failed.length) {
      throw new AppError(409, 'Some items sold out while you were checking out. Please review your cart.', [
        { field: 'cart', message: 'cart_changed' },
      ]);
    }

    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    // A coupon is checked again here (dates, limits, minimum) and its use counted in this transaction.
    const applied = couponCode ? await coupons.resolve(couponCode, { userId, subtotal, session, status: 409 }) : null;
    if (applied) await coupons.takeUse(applied.coupon, session);
    const discount = applied?.discount ?? 0;
    // Free delivery is judged on what the customer pays for the goods, after the discount.
    const deliveryCharge = deliveryChargeFor(await settings.deliveryRates(session), address.district, subtotal - discount);
    const total = subtotal - discount + deliveryCharge;
    if (expectedTotal !== undefined && expectedTotal !== total) {
      throw new AppError(409, 'Your total has changed (delivery charge or discount). Please check it and place the order again.', [
        { field: 'total', message: 'total_changed' },
      ]);
    }
    const created = await orders.create(
      {
        number: await orders.nextNumber(config.orders.numberPrefix, session),
        user: userId,
        customer: { name: user.name, phone: user.phone, email: user.email ?? undefined },
        items: lines,
        address: { ...address, division: divisionOf(address.district) },
        paymentMethod,
        subtotal,
        deliveryCharge,
        discount,
        ...(applied && { coupon: { code: applied.coupon.code, type: applied.coupon.type, value: applied.coupon.value } }),
        total,
        history: [{ type: 'placed', by: { kind: 'customer', id: userId, name: user.name } }],
      },
      session,
    );

    await stock.recordOrder(
      { items: lines, stockAfter, sign: -1, reason: 'order', orderNumber: created.number, by: { kind: 'customer', id: userId, name: user.name } },
      session,
    );

    // Save a typed address to the address book, if asked and there is room (never blocks the order).
    if (!saved && saveAddress && (await addressBook.count(userId, session)) < MAX_ADDRESSES) {
      await addressBook.create(userId, typed, session);
    }

    // Bumping the version makes a cart change racing this checkout retry against the empty cart.
    await Cart.updateOne({ user: userId }, { $set: { items: [] }, $inc: { __v: 1 } }, { session });
    return created;
  });

  return orders.toCustomer(order);
};

export const listMyOrders = (userId, query) => orders.listByUser(userId, query);

export const getMyOrder = async (userId, number) => {
  const order = await orders.findByNumber(number, { userId });
  if (!order) throw notFound();
  return orders.toCustomer(order);
};

/** The customer cancels their own order. Only while it is still pending; the stock goes back. */
export const cancelMyOrder = async (userId, number) => {
  const user = await users.findById(userId);
  const result = await inTransaction(async (session) => {
    const changed = await orders.modifyByNumber(number, { userId, session }, (doc) => {
      if (doc.status === 'cancelled') return; // already done: answer with the order as it is
      if (doc.status !== 'pending') {
        throw new AppError(409, 'This order is already being prepared, so it can no longer be cancelled online. Please call us.');
      }
      doc.status = 'cancelled';
      doc.stockReturned = true;
      doc.history.push({ type: 'status', status: 'cancelled', by: { kind: 'customer', id: userId, name: user?.name } });
    });
    if (!changed) throw notFound();
    if (changed.before.status !== 'cancelled') {
      if (changed.order.coupon?.code) await coupons.returnUse(changed.order.coupon.code, session);
      const stockAfter = await products.returnStock(linesOf(changed.order), session);
      await stock.recordOrder(
        {
          items: changed.order.items,
          stockAfter,
          sign: 1,
          reason: 'order_cancelled',
          orderNumber: number,
          by: { kind: 'customer', id: userId, name: user?.name },
        },
        session,
      );
    }
    return changed.order;
  });
  return orders.toCustomer(result);
};

// ---- Staff ----

export const listOrders = (query) => orders.listAdmin(query);

export const getOrder = async (number) => {
  const order = await orders.findByNumber(number);
  if (!order) throw notFound();
  return orders.toAdmin(order);
};

/**
 * Staff change an order: status, payment status, tracking number and/or a note, in one step.
 * Cancelling returns the stock; returning it does only when `restock` is true. Delivering a cash
 * on delivery order marks it paid, since the courier collected the cash.
 */
export const updateOrder = async (number, { status, paymentStatus, trackingNumber, note, restock }, admin) => {
  const by = { kind: 'admin', id: admin.id, name: admin.name };

  const result = await inTransaction(async (session) => {
    let putBack = false;
    const changed = await orders.modifyByNumber(number, { session }, (doc) => {
      const events = [];

      if (trackingNumber !== undefined && (trackingNumber ?? undefined) !== doc.trackingNumber) {
        doc.trackingNumber = trackingNumber ?? undefined;
        events.push({ type: 'tracking', trackingNumber: trackingNumber ?? undefined });
      }

      if (status && status !== doc.status) {
        if (!NEXT_STATUSES[doc.status].includes(status)) {
          throw new AppError(409, `An order that is ${doc.status} can't be marked ${status}`);
        }
        if (status === 'shipped' && !doc.trackingNumber) {
          throw new AppError(400, 'Add the tracking number before marking the order shipped', [
            { field: 'trackingNumber', message: 'Tracking number is required to ship' },
          ]);
        }
        doc.status = status;
        events.push({ type: 'status', status });
        if ((status === 'cancelled' || (status === 'returned' && restock)) && !doc.stockReturned) {
          doc.stockReturned = true;
          putBack = true;
        }
        if (status === 'delivered' && doc.paymentMethod === 'cod' && doc.paymentStatus === 'unpaid' && !paymentStatus) {
          doc.paymentStatus = 'paid';
          events.push({ type: 'payment', paymentStatus: 'paid', note: 'Cash collected on delivery' });
        }
      }

      if (paymentStatus && paymentStatus !== doc.paymentStatus) {
        if (!NEXT_PAYMENT_STATUSES[doc.paymentStatus].includes(paymentStatus)) {
          throw new AppError(409, `A payment that is ${doc.paymentStatus} can't be marked ${paymentStatus}`);
        }
        doc.paymentStatus = paymentStatus;
        events.push({ type: 'payment', paymentStatus });
      }

      // The note goes on the first change, or stands alone.
      if (note) {
        if (events.length) events[0].note = events[0].note ? `${note} (${events[0].note})` : note;
        else events.push({ type: 'note', note });
      }
      if (!events.length) throw new AppError(400, 'Nothing to change');
      doc.history.push(...events.map((e) => ({ ...e, by })));
    });
    if (!changed) throw notFound();
    // A cancelled order gives its coupon use back (a returned one keeps it: the coupon was used).
    if (changed.before.status !== 'cancelled' && changed.order.status === 'cancelled' && changed.order.coupon?.code) {
      await coupons.returnUse(changed.order.coupon.code, session);
    }
    if (putBack) {
      const stockAfter = await products.returnStock(linesOf(changed.order), session);
      await stock.recordOrder(
        {
          items: changed.order.items,
          stockAfter,
          sign: 1,
          reason: changed.order.status === 'returned' ? 'order_returned' : 'order_cancelled',
          orderNumber: number,
          by,
        },
        session,
      );
    }
    return changed.order;
  });
  return orders.toAdmin(result);
};
