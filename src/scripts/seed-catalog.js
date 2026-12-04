// Seeds a sample brand, category and product so the catalog isn't empty.
// Safe to run again: anything that already exists (matched by slug) is left as it is.
//   yarn seed:catalog
import 'dotenv/config';
import { connectDB, disconnectDB, syncIndexes } from '../config/db.js';
import * as brandStore from '../models/brand.store.js';
import * as categoryStore from '../models/category.store.js';
import * as productStore from '../models/product.store.js';
import { createBrand } from '../services/brand.service.js';
import { createCategory } from '../services/category.service.js';
import { createProduct } from '../services/product.service.js';

const BRAND = {
  name: 'Optimum Nutrition',
  slug: 'optimum-nutrition',
  description: 'Sports nutrition brand known for Gold Standard 100% Whey.',
};

const CATEGORY = {
  title: 'Whey Protein',
  slug: 'whey-protein',
  description: 'Whey protein powders for muscle recovery and growth.',
};

// Prices are whole taka (BDT). Stock numbers are sample values.
const FLAVOURS = [
  ['Double Rich Chocolate', 'DRC'],
  ['Vanilla Ice Cream', 'VIC'],
  ['Extreme Milk Chocolate', 'EMC'],
  ['Cookies & Cream', 'CNC'],
  ['Delicious Strawberry', 'STR'],
];
const SIZES = [
  { weight: '5lb', code: '5LB', price: 21990, compareAtPrice: 23500, stock: 10 },
  { weight: '2lb', code: '2LB', price: 9990, stock: 15 },
];

const PRODUCT = {
  title: 'Optimum Nutrition Gold Standard 100% Whey Protein',
  slug: 'on-gold-standard-100-whey',
  description:
    'Gold Standard 100% Whey blends whey protein isolate, whey protein concentrate and whey peptides to support muscle recovery after training. Mix one scoop with water or milk.',
  keyFeatures: [
    '24g of protein per serving',
    '5.5g of naturally occurring BCAAs',
    '4g of glutamine and glutamic acid',
    'Whey protein isolate as the primary source',
    'Gluten free',
  ],
  status: 'active',
  isFeatured: true,
  variants: SIZES.flatMap((size) =>
    FLAVOURS.map(([flavour, code], i) => ({
      sku: `ON-GSW-${size.code}-${code}`,
      weight: size.weight,
      flavour,
      price: size.price,
      ...(size.compareAtPrice && { compareAtPrice: size.compareAtPrice }),
      // One out-of-stock variant shows how the storefront handles it.
      stock: size.code === '2LB' && i === FLAVOURS.length - 1 ? 0 : size.stock,
      isActive: true,
    })),
  ),
};

const run = async () => {
  await connectDB();
  await syncIndexes();

  let brand = await brandStore.findBySlug(BRAND.slug);
  if (brand) console.log(`Brand exists:    ${brand.name}`);
  else {
    brand = await createBrand(BRAND);
    console.log(`Brand created:   ${brand.name}`);
  }

  let category = await categoryStore.findBySlug(CATEGORY.slug);
  if (category) console.log(`Category exists: ${category.title}`);
  else {
    category = await createCategory({ ...CATEGORY, parent: null });
    console.log(`Category created: ${category.title}`);
  }

  if (await productStore.slugExists(PRODUCT.slug)) {
    console.log(`Product exists:  ${PRODUCT.title}`);
  } else {
    const product = await createProduct({ ...PRODUCT, brand: brand.id, category: category.id });
    console.log(`Product created: ${product.title} (${product.variants.length} variants, ${product.status})`);
  }
};

run()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
