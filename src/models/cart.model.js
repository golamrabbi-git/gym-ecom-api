import mongoose from 'mongoose';

export const MAX_QUANTITY_PER_LINE = 10;
export const MAX_CART_LINES = 50;

// One line = one variant. The snapshot fields are copied from the catalog when the customer
// adds, changes or accepts the line: they show a product that has since been removed, and
// `price` is the price the customer last saw (a different current price flags the line).
const cartItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, required: true },
    quantity: { type: Number, required: true, min: 1, max: MAX_QUANTITY_PER_LINE },
    title: { type: String, required: true },
    slug: { type: String, required: true },
    image: { type: String },
    sku: { type: String, required: true },
    weight: { type: String, required: true },
    flavour: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// One cart per customer. Stock, totals and availability are never stored: they are
// worked out from the catalog on every read.
const cartSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: {
      type: [cartItemSchema],
      default: [],
      validate: [(items) => items.length <= MAX_CART_LINES, `A cart can hold at most ${MAX_CART_LINES} items`],
    },
  },
  // Version check on every save: two requests changing the same cart at once can't overwrite each other.
  { timestamps: true, optimisticConcurrency: true },
);

export default mongoose.model('Cart', cartSchema);
