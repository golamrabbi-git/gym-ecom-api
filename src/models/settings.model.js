import mongoose from 'mongoose';

// Store-wide settings staff can change: one document, `_id: 'store'`. Values not saved yet fall
// back to the defaults in config (see settings.store.js).
const settingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'store' },
    // Whole taka. The inside-Dhaka rate applies to addresses in Dhaka district.
    delivery: {
      insideDhaka: { type: Number, min: 0 },
      outsideDhaka: { type: Number, min: 0 },
      // Orders with a subtotal at or above this ship free. 0 = off.
      freeOver: { type: Number, min: 0 },
    },
    updatedBy: {
      id: { type: mongoose.Schema.Types.ObjectId },
      name: { type: String },
    },
  },
  { timestamps: true },
);

export default mongoose.model('Settings', settingsSchema);
