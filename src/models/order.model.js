import mongoose from 'mongoose';

// Design: docs/REQUIREMENTS.md, "Orders and stock". An order is a permanent record: every line and
// the address are copies, so later catalog or profile edits never change a past order.

export const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'];
export const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'];
export const PAYMENT_METHODS = ['cod'];

// Where staff can move an order from each status. Customers may only cancel a pending order.
export const NEXT_STATUSES = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

export const NEXT_PAYMENT_STATUSES = {
  unpaid: ['paid'],
  paid: ['unpaid', 'refunded'], // unpaid: undo a mistake
  refunded: [],
};

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, required: true },
    title: { type: String, required: true },
    slug: { type: String, required: true },
    image: { type: String },
    sku: { type: String, required: true },
    weight: { type: String, required: true },
    flavour: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    // What the catalog showed struck through at the time, for the receipt.
    compareAtPrice: { type: Number, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const addressSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    phone: { type: String, required: true, trim: true },
    division: { type: String, required: true },
    district: { type: String, required: true },
    area: { type: String, required: true, trim: true, maxlength: 80 },
    street: { type: String, required: true, trim: true, maxlength: 200 },
    // For the courier, e.g. "Call before coming".
    note: { type: String, trim: true, maxlength: 200 },
  },
  { _id: false },
);

// One entry per change: who made it, when, and what changed. Notes are for staff only.
const eventSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['placed', 'status', 'payment', 'tracking', 'note'], required: true },
    status: { type: String, enum: ORDER_STATUSES },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES },
    trackingNumber: { type: String },
    note: { type: String, maxlength: 500 },
    by: {
      kind: { type: String, enum: ['customer', 'admin', 'system'], required: true },
      id: { type: mongoose.Schema.Types.ObjectId },
      name: { type: String },
    },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // The account holder when the order was placed.
    customer: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String },
    },
    items: { type: [orderItemSchema], required: true },
    address: { type: addressSchema, required: true },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'unpaid' },
    status: { type: String, enum: ORDER_STATUSES, default: 'pending' },
    // Whole taka. total = subtotal + deliveryCharge - discount.
    subtotal: { type: Number, required: true, min: 0 },
    deliveryCharge: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    // The coupon behind `discount`, copied as it was when the order was placed.
    coupon: {
      code: { type: String },
      type: { type: String },
      value: { type: Number },
    },
    total: { type: Number, required: true, min: 0 },
    trackingNumber: { type: String, trim: true, maxlength: 80 },
    // True once the stock of a cancelled or returned order has been put back, so it never happens twice.
    stockReturned: { type: Boolean, default: false },
    history: { type: [eventSchema], default: [] },
  },
  // Version check on every save: two staff changing the same order at once can't overwrite each other.
  { timestamps: true, optimisticConcurrency: true },
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'customer.phone': 1 });
orderSchema.index({ 'address.phone': 1 });
orderSchema.index({ 'coupon.code': 1, user: 1 });

export default mongoose.model('Order', orderSchema);
