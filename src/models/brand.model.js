import mongoose from 'mongoose';

const brandSchema = new mongoose.Schema(
  {
    // Unique, case-insensitive (see index below).
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 1000 },
    // Public URL of a logo stored in R2. Set only by uploading (PUT /api/admin/brands/:id/logo).
    logo: { type: String, trim: true, maxlength: 2048 },
  },
  { timestamps: true },
);

brandSchema.index({ name: 1 }, { name: 'name_unique', unique: true, collation: { locale: 'en', strength: 2 } });

export default mongoose.model('Brand', brandSchema);
