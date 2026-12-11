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
    // The store's details, printed on invoices and packing slips. Empty = not printed.
    profile: {
      name: { type: String, trim: true, maxlength: 80 },
      address: { type: String, trim: true, maxlength: 200 },
      phone: { type: String, trim: true, maxlength: 40 },
      email: { type: String, trim: true, maxlength: 254 },
      // A short line under the totals, e.g. the return policy.
      invoiceNote: { type: String, trim: true, maxlength: 300 },
    },
    updatedBy: {
      id: { type: mongoose.Schema.Types.ObjectId },
      name: { type: String },
    },
  },
  { timestamps: true },
);

export default mongoose.model('Settings', settingsSchema);
