import mongoose from 'mongoose';

// Why a variant's stock changed.
//   order            taken by a placed order
//   order_cancelled  put back when an order was cancelled
//   order_returned   put back when a returned order was restocked
//   adjustment       set by staff in the product editor (includes new variants and products)
//   variant_removed  the variant was deleted with stock left
export const MOVEMENT_REASONS = ['order', 'order_cancelled', 'order_returned', 'adjustment', 'variant_removed'];

// One change to one variant's stock. Append-only: rows are never edited, so the history can be
// trusted when counting. Product details are copies, so rows stay readable after the product is gone.
const stockMovementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, required: true },
    title: { type: String, required: true },
    sku: { type: String, required: true },
    weight: { type: String, required: true },
    flavour: { type: String, required: true },
    // Units added (+) or removed (-), and the stock right after.
    change: { type: Number, required: true },
    stockAfter: { type: Number, required: true, min: 0 },
    reason: { type: String, enum: MOVEMENT_REASONS, required: true },
    orderNumber: { type: String },
    note: { type: String, maxlength: 200 },
    by: {
      kind: { type: String, enum: ['customer', 'admin', 'system'], required: true },
      id: { type: mongoose.Schema.Types.ObjectId },
      name: { type: String },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

stockMovementSchema.index({ createdAt: -1 });
stockMovementSchema.index({ product: 1, createdAt: -1 });
stockMovementSchema.index({ variant: 1, createdAt: -1 });
stockMovementSchema.index({ reason: 1, createdAt: -1 });
stockMovementSchema.index({ orderNumber: 1 });

export default mongoose.model('StockMovement', stockMovementSchema);
