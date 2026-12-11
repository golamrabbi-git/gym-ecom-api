import mongoose from 'mongoose';

export const COUPON_TYPES = ['percent', 'fixed'];

// A discount code customers type at checkout. Design: docs/REQUIREMENTS.md, "Coupons".
const couponSchema = new mongoose.Schema(
  {
    // Stored uppercase; customers can type it in any case.
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 120 },
    // percent: `value` % off the subtotal (1-100), optionally capped at `maxDiscount` taka.
    // fixed: `value` taka off the subtotal.
    type: { type: String, enum: COUPON_TYPES, required: true },
    value: { type: Number, required: true, min: 1 },
    maxDiscount: { type: Number, min: 1 },
    // The cart subtotal needed to use it (0 = any).
    minSubtotal: { type: Number, default: 0, min: 0 },
    // Dhaka days, YYYY-MM-DD, both inclusive. Missing = no limit.
    startsOn: { type: String },
    endsOn: { type: String },
    // Uses across all customers (missing = unlimited) and per customer.
    usageLimit: { type: Number, min: 1 },
    perCustomerLimit: { type: Number, min: 1, default: 1 },
    // Orders placed with it, not counting cancelled ones.
    usedCount: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
    updatedBy: { id: { type: mongoose.Schema.Types.ObjectId }, name: { type: String } },
  },
  { timestamps: true },
);

couponSchema.index({ isActive: 1, createdAt: -1 });

export default mongoose.model('Coupon', couponSchema);
