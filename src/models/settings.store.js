import Settings from './settings.model.js';
import config from '../config/index.js';

// Repository over MongoDB. Returns plain objects; never hands Mongoose documents to callers.

const ID = 'store';

/** Delivery rates: the saved ones, or the config defaults for anything not saved yet. */
const deliveryOf = (doc) => {
  const fallback = config.orders.delivery;
  return {
    insideDhaka: doc?.delivery?.insideDhaka ?? fallback.insideDhaka,
    outsideDhaka: doc?.delivery?.outsideDhaka ?? fallback.outsideDhaka,
    freeOver: doc?.delivery?.freeOver ?? fallback.freeOver,
  };
};

const toPlain = (doc) => ({
  delivery: deliveryOf(doc),
  updatedAt: doc?.updatedAt ? doc.updatedAt.toISOString() : null,
  updatedBy: doc?.updatedBy?.name ? { id: doc.updatedBy.id?.toString() ?? null, name: doc.updatedBy.name } : null,
});

export const get = async (session) => toPlain(await Settings.findById(ID).session(session ?? null).lean());

export const deliveryRates = async (session) => (await get(session)).delivery;

/** Saves the given delivery rates (others keep their value) and who changed them. */
export const updateDelivery = async (rates, by) => {
  const $set = { updatedBy: by };
  for (const [key, value] of Object.entries(rates)) $set[`delivery.${key}`] = value;
  const doc = await Settings.findByIdAndUpdate(ID, { $set }, { upsert: true, returnDocument: 'after' }).lean();
  return toPlain(doc);
};
