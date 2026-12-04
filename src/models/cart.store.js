import mongoose from 'mongoose';
import Cart from './cart.model.js';
import AppError from '../utils/AppError.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

// Each round lets at least one competing request through, so a burst of N taps needs at most N rounds.
const MAX_ATTEMPTS = 5;
const pause = () => new Promise((resolve) => setTimeout(resolve, 10 + Math.random() * 40));

const toPlain = (doc) => ({
  items: (doc?.items ?? []).map((i) => ({
    product: i.product.toString(),
    variant: i.variant.toString(),
    quantity: i.quantity,
    title: i.title,
    slug: i.slug,
    image: i.image ?? null,
    sku: i.sku,
    weight: i.weight,
    flavour: i.flavour,
    price: i.price,
    addedAt: i.addedAt.toISOString(),
  })),
  updatedAt: doc?.updatedAt ? doc.updatedAt.toISOString() : null,
});

/** The customer's cart, or an empty one if they have none yet. */
export const findByUser = async (userId) => toPlain(await Cart.findOne({ user: userId }).lean());

/**
 * Loads the cart (or a new, empty one), lets `change(doc)` edit its items, and saves.
 * `change` must be synchronous and may throw an AppError to refuse. If another request saved
 * the cart in between (version check) the whole change is retried with fresh data.
 * Returns `{ cart, result }`: the saved cart and whatever `change` returned.
 */
export const modify = async (userId, change) => {
  for (let attempt = 1; ; attempt += 1) {
    const doc = (await Cart.findOne({ user: userId })) ?? new Cart({ user: userId, items: [] });
    const result = change(doc);
    try {
      await doc.save();
      return { cart: toPlain(doc), result };
    } catch (err) {
      // VersionError: changed by another request. 11000: two first adds created the cart at once.
      const conflict = err instanceof mongoose.Error.VersionError || err.code === 11000;
      if (!conflict) throw err;
      if (attempt >= MAX_ATTEMPTS) throw new AppError(409, 'The cart was changed by another request, please try again');
      await pause(); // spread the retries so the same requests don't collide again
    }
  }
};

/** Empties the cart without creating one. */
export const clear = async (userId) => {
  await Cart.updateOne({ user: userId }, { $set: { items: [] }, $inc: { __v: 1 } });
  return findByUser(userId);
};

export const removeByUser = (userId) => Cart.deleteOne({ user: userId });
