import mongoose from 'mongoose';

// A category is a subcategory when it has a parent. Top-level categories have parent: null.
const categorySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    // URL-friendly identifier, unique across all categories. Generated from the title unless given.
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 1000 },
    // Public URL of an image stored in R2. Set only by uploading (PUT /api/admin/categories/:id/image).
    image: { type: String, trim: true, maxlength: 2048 },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
  },
  { timestamps: true },
);

// No two categories under the same parent may share a title (case-insensitive).
categorySchema.index(
  { parent: 1, title: 1 },
  { name: 'title_unique_per_parent', unique: true, collation: { locale: 'en', strength: 2 } },
);

export default mongoose.model('Category', categorySchema);
