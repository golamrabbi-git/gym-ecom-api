import mongoose from 'mongoose';
import * as carts from '../models/cart.store.js';
import * as products from '../models/product.store.js';
import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from '../models/cart.model.js';
import AppError from '../utils/AppError.js';

// Design: docs/cart.md. Stock counts are never revealed to the customer, not even in errors.

const BUYABLE = new Set(['ok', 'price_changed']);

const isSellable = (live) => !!live && live.product.status === 'active' && live.variant.isActive;

/** The snapshot stored on a line: what the customer saw when they last added, changed or accepted it. */
const snapshotOf = ({ product, variant }) => ({
  product: product.id,
  title: product.title,
  slug: product.slug,
  image: product.image ?? undefined,
  sku: variant.sku,
  weight: variant.weight,
  flavour: variant.flavour,
  price: variant.price,
});

export const statusOf = (item, live) => {
  if (!isSellable(live)) return 'unavailable';
  if (live.variant.stock <= 0) return 'out_of_stock';
  if (item.quantity > live.variant.stock) return 'insufficient_stock';
  if (live.variant.price !== item.price) return 'price_changed';
  return 'ok';
};

/** The response shape: every line checked against the live catalog (docs/cart.md, "Response shape"). */
const present = async (cart) => {
  const live = await products.findByVariantIds(cart.items.map((i) => i.variant));
  const items = cart.items.map((item) => {
    const found = live.get(item.variant);
    const status = statusOf(item, found);
    const current = status === 'unavailable' ? null : found;
    const unitPrice = current ? current.variant.price : item.price;
    return {
      variantId: item.variant,
      productId: item.product,
      title: current?.product.title ?? item.title,
      slug: current?.product.slug ?? item.slug,
      image: current ? current.product.image : item.image,
      sku: current?.variant.sku ?? item.sku,
      weight: current?.variant.weight ?? item.weight,
      flavour: current?.variant.flavour ?? item.flavour,
      unitPrice,
      compareAtPrice: current?.variant.compareAtPrice ?? null,
      quantity: item.quantity,
      lineTotal: current ? unitPrice * item.quantity : 0,
      status,
      previousPrice: status === 'price_changed' ? item.price : null,
    };
  });
  return {
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal: items.filter((i) => BUYABLE.has(i.status)).reduce((sum, i) => sum + i.lineTotal, 0),
    hasIssues: items.some((i) => i.status !== 'ok'),
    updatedAt: cart.updatedAt,
  };
};

/** Live data for one variant the customer wants more of; refuses anything that can't be bought. */
const sellableVariant = async (variantId) => {
  const live = (await products.findByVariantIds([variantId])).get(variantId);
  if (!isSellable(live)) throw new AppError(404, 'Product not available');
  if (live.variant.stock <= 0) throw new AppError(409, 'Out of stock');
  return live;
};

const findLine = (doc, variantId) => doc.items.find((i) => i.variant.toString() === variantId);

const assertQuantity = (quantity, live) => {
  if (quantity > MAX_QUANTITY_PER_LINE) {
    throw new AppError(400, `You can order at most ${MAX_QUANTITY_PER_LINE} of one item`);
  }
  if (quantity > live.variant.stock) throw new AppError(409, 'Not enough stock');
};

const assertRoomFor = (doc) => {
  if (doc.items.length >= MAX_CART_LINES) {
    throw new AppError(400, `Your cart can hold at most ${MAX_CART_LINES} different items`);
  }
};

export const getCart = async (userId) => present(await carts.findByUser(userId));

/**
 * A guest's browser cart, checked the same way as a saved cart (statuses, live prices, subtotal).
 * Nothing is stored. Duplicate variants are combined and quantities capped at the per-line limit.
 * Lines whose product is gone have no title: the storefront shows what it saved when adding.
 */
export const previewCart = async ({ items }) => {
  const lines = new Map();
  for (const { variantId, quantity, price } of items) {
    const line = lines.get(variantId) ?? { quantity: 0, price };
    line.quantity = Math.min(line.quantity + quantity, MAX_QUANTITY_PER_LINE);
    lines.set(variantId, line);
  }
  const live = await products.findByVariantIds([...lines.keys()]);
  const cartItems = [...lines].map(([variantId, { quantity, price }]) => {
    const found = live.get(variantId);
    return {
      product: found?.product.id ?? null,
      variant: variantId,
      quantity,
      title: found?.product.title ?? null,
      slug: found?.product.slug ?? null,
      image: found?.product.image ?? null,
      sku: found?.variant.sku ?? null,
      weight: found?.variant.weight ?? null,
      flavour: found?.variant.flavour ?? null,
      // Without the price the guest saw, compare against the current one (no price_changed flag).
      price: price ?? found?.variant.price ?? 0,
    };
  });
  return present({ items: cartItems, updatedAt: null });
};

export const addItem = async (userId, { variantId, quantity }) => {
  const live = await sellableVariant(variantId);
  const { cart } = await carts.modify(userId, (doc) => {
    const line = findLine(doc, variantId);
    const next = (line?.quantity ?? 0) + quantity;
    assertQuantity(next, live);
    if (line) {
      Object.assign(line, snapshotOf(live), { quantity: next });
    } else {
      assertRoomFor(doc);
      doc.items.push({ ...snapshotOf(live), variant: variantId, quantity: next, addedAt: new Date() });
    }
  });
  return present(cart);
};

export const updateItem = async (userId, variantId, { quantity }) => {
  const notInCart = () => new AppError(404, 'This item is not in your cart');
  if (!mongoose.isValidObjectId(variantId)) throw notInCart();

  const live = (await products.findByVariantIds([variantId])).get(variantId);

  const { cart } = await carts.modify(userId, (doc) => {
    const line = findLine(doc, variantId);
    if (!line) throw notInCart();
    // Lowering is always allowed (even for a removed product); raising needs a buyable variant.
    if (quantity > line.quantity) {
      if (!isSellable(live)) throw new AppError(404, 'Product not available');
      if (live.variant.stock <= 0) throw new AppError(409, 'Out of stock');
      assertQuantity(quantity, live);
    }
    line.quantity = quantity;
    if (isSellable(live)) Object.assign(line, snapshotOf(live));
  });
  return present(cart);
};

export const removeItem = async (userId, variantId) => {
  const before = await carts.findByUser(userId);
  if (!before.items.some((i) => i.variant === variantId)) return present(before); // already gone
  const { cart } = await carts.modify(userId, (doc) => {
    doc.items = doc.items.filter((i) => i.variant.toString() !== variantId);
  });
  return present(cart);
};

export const clearCart = async (userId) => present(await carts.clear(userId));

/** Accepts the current prices: every buyable line's remembered price (and snapshot) is refreshed. */
export const acceptPrices = async (userId) => {
  const before = await carts.findByUser(userId);
  if (!before.items.length) return present(before);
  const live = await products.findByVariantIds(before.items.map((i) => i.variant));
  const { cart } = await carts.modify(userId, (doc) => {
    for (const line of doc.items) {
      const found = live.get(line.variant.toString());
      if (isSellable(found)) Object.assign(line, snapshotOf(found));
    }
  });
  return present(cart);
};

/**
 * Adds a guest (browser) cart after login. Never fails because of one bad line: lines that
 * can't be added, fully or at all, are reported in `skipped` (docs/cart.md, "Merge").
 */
export const mergeCart = async (userId, { items }) => {
  const wanted = new Map();
  for (const { variantId, quantity } of items) wanted.set(variantId, (wanted.get(variantId) ?? 0) + quantity);
  const live = await products.findByVariantIds([...wanted.keys()]);

  const { cart, result: skipped } = await carts.modify(userId, (doc) => {
    const skippedLines = []; // rebuilt on every attempt
    for (const [variantId, quantity] of wanted) {
      const found = live.get(variantId);
      if (!isSellable(found)) {
        skippedLines.push({ variantId, reason: 'unavailable' });
        continue;
      }
      if (found.variant.stock <= 0) {
        skippedLines.push({ variantId, reason: 'out_of_stock' });
        continue;
      }
      const line = findLine(doc, variantId);
      const existing = line?.quantity ?? 0;
      const target = existing + quantity;
      const allowed = Math.min(target, MAX_QUANTITY_PER_LINE, found.variant.stock);
      if (allowed < target) skippedLines.push({ variantId, reason: 'quantity_reduced' });
      if (allowed <= existing) continue; // nothing to add
      if (line) {
        Object.assign(line, snapshotOf(found), { quantity: allowed });
      } else if (doc.items.length >= MAX_CART_LINES) {
        if (allowed < target) skippedLines.pop(); // one reason per line
        skippedLines.push({ variantId, reason: 'cart_full' });
      } else {
        doc.items.push({ ...snapshotOf(found), variant: variantId, quantity: allowed, addedAt: new Date() });
      }
    }
    return skippedLines;
  });
  return { cart: await present(cart), skipped };
};
