import mongoose from 'mongoose';

// Named sequences, e.g. "order-2026" for that year's order numbers.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

const Counter = mongoose.model('Counter', counterSchema);

/** The next number in a sequence, starting at 1. Pass the session to roll back with a transaction. */
export const nextSequence = async (name, session) => {
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', session },
  ).lean();
  return doc.seq;
};

export default Counter;
