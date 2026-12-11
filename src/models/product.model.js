import mongoose from 'mongoose';

export const PRODUCT_STATUSES = ['active', 'inactive'];
export const MAX_IMAGES = 8;

// One sellable weight + flavour combination, with its own SKU, price and stock.
// Embedded in the product: variants are always read and saved together with it.
const variantSchema = new mongoose.Schema({
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 64 },
  weight: { type: String, required: true, trim: true, maxlength: 30 },
  flavour: { type: String, required: true, trim: true, maxlength: 60 },
  // Whole taka (BDT). The store has one currency, kept in store settings, not here.
  price: { type: Number, required: true, min: 0 },
  // Original price shown struck through; always greater than price when set.
  compareAtPrice: { type: Number, min: 0 },
  // Units on hand. Admin only: the storefront sees inStock, never the count.
  stock: { type: Number, required: true, min: 0, default: 0 },
  isActive: { type: Boolean, default: true },
});

const imageSchema = new mongoose.Schema(
  {
    // Public URL of a file stored in R2 under products/<productId>/. Set only by uploading.
    url: { type: String, required: true, maxlength: 2048 },
    alt: { type: String, trim: true, maxlength: 150, default: '' },
  },
  { _id: false },
);

const productSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 100 },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true },
    // Its own category. The storefront also lists it on every parent category's page.
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    description: { type: String, trim: true, maxlength: 5000 },
    keyFeatures: { type: [{ type: String, trim: true, maxlength: 150 }], default: [] },
    // The first image is the main one. One set per product, not per flavour.
    images: { type: [imageSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    // Derived from variants on every save (see pre-validate below); never sent by clients.
    options: {
      weights: { type: [String], default: [] },
      flavours: { type: [String], default: [] },
    },
    inStock: { type: Boolean, default: false },
    status: { type: String, enum: PRODUCT_STATUSES, default: 'inactive' },
    isFeatured: { type: Boolean, default: false },
  },
  // Version check on every save. Stock changes from orders bump the version too, so a staff edit
  // never saves over stock an order took a moment earlier (product.store.js retries instead).
  { timestamps: true, optimisticConcurrency: true },
);

// Keep derived fields in step with the variants. Order = first appearance in the admin's variant list.
productSchema.pre('validate', function deriveFields() {
  const unique = (values) => [...new Set(values)];
  this.options = {
    weights: unique(this.variants.map((v) => v.weight)),
    flavours: unique(this.variants.map((v) => v.flavour)),
  };
  this.inStock = this.variants.some((v) => v.isActive && v.stock > 0);
});

// SKUs are unique across all products (uniqueness within one product is checked by the validator).
productSchema.index({ 'variants.sku': 1 }, { name: 'sku_unique', unique: true });
// Cart and checkout look products up by a variant id.
productSchema.index({ 'variants._id': 1 });
// Storefront category pages, sorted / filtered by price.
productSchema.index({ status: 1, category: 1, 'variants.price': 1 });
productSchema.index({ status: 1, brand: 1 });
// Homepage rows, newest first.
productSchema.index({ status: 1, isFeatured: 1, createdAt: -1 });

export default mongoose.model('Product', productSchema);
