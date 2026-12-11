import mongoose from 'mongoose';
import * as addresses from '../models/address.store.js';
import { MAX_ADDRESSES } from '../models/address.model.js';
import { divisionOf } from '../constants/locations.js';
import AppError from '../utils/AppError.js';

// A customer's address book. Exactly one address is the default while they have any: the first one
// saved becomes it, and deleting the default promotes the most recently changed of the rest.

const notFound = () => new AppError(404, 'Address not found');
const inTransaction = (work) => mongoose.connection.transaction(work);

/** Fields as stored: the division is always worked out from the district. */
const toFields = ({ isDefault: _ignored, ...fields }) => ({
  ...fields,
  ...(fields.district && { division: divisionOf(fields.district) }),
});

export const list = (userId) => addresses.listByUser(userId);

/** Adds an address. Pass `session` to save it as part of a larger transaction (checkout). */
export const create = async (userId, input, session) => {
  const work = async (s) => {
    const count = await addresses.countByUser(userId, s);
    if (count >= MAX_ADDRESSES) {
      throw new AppError(400, `You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.`);
    }
    const created = await addresses.create(userId, toFields(input), s);
    if (count === 0 || input.isDefault) await addresses.setDefault(userId, created.id, s);
    return created.id;
  };
  const id = session ? await work(session) : await inTransaction(work);
  return addresses.findOwned(userId, id, session);
};

export const update = async (userId, id, input) => {
  const result = await inTransaction(async (session) => {
    const updated = await addresses.update(userId, id, toFields(input), session);
    if (!updated) throw notFound();
    if (input.isDefault) await addresses.setDefault(userId, id, session);
    return updated.id;
  });
  return addresses.findOwned(userId, result);
};

export const makeDefault = async (userId, id) => {
  await inTransaction(async (session) => {
    if (!(await addresses.findOwned(userId, id, session))) throw notFound();
    await addresses.setDefault(userId, id, session);
  });
  return addresses.listByUser(userId);
};

export const remove = async (userId, id) => {
  await inTransaction(async (session) => {
    const removed = await addresses.remove(userId, id, session);
    if (!removed) throw notFound();
    if (removed.isDefault) {
      const next = await addresses.latestOf(userId, session);
      if (next) await addresses.setDefault(userId, next.id, session);
    }
  });
  return addresses.listByUser(userId);
};

export const findOwned = (userId, id, session) => addresses.findOwned(userId, id, session);

export const count = (userId, session) => addresses.countByUser(userId, session);
