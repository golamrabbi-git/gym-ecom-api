import mongoose from 'mongoose';

export const MAX_ADDRESSES = 10;

// A customer's saved delivery address. Orders copy the address, so editing or deleting one never
// changes a past order. Exactly one of a customer's addresses is the default (when they have any).
const addressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Optional short name, e.g. "Home" or "Office".
    label: { type: String, trim: true, maxlength: 30 },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    phone: { type: String, required: true, trim: true },
    division: { type: String, required: true },
    district: { type: String, required: true },
    area: { type: String, required: true, trim: true, maxlength: 80 },
    street: { type: String, required: true, trim: true, maxlength: 200 },
    note: { type: String, trim: true, maxlength: 200 },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

addressSchema.index({ user: 1, isDefault: -1, updatedAt: -1 });

export default mongoose.model('Address', addressSchema);
