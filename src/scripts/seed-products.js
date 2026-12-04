// Seeds 20 sample products across six categories and nine brands, each with two generated images
// uploaded to R2. Safe to run again: brands, categories and products that already exist (matched by
// slug) are left as they are; an existing product with no images gets its images added.
//   yarn seed:products
// Run `yarn seed:catalog` first if you also want the original Optimum Nutrition whey product.
import 'dotenv/config';
import { connectDB, disconnectDB, syncIndexes } from '../config/db.js';
import * as brandStore from '../models/brand.store.js';
import * as categoryStore from '../models/category.store.js';
import * as productStore from '../models/product.store.js';
import { createBrand } from '../services/brand.service.js';
import { createCategory } from '../services/category.service.js';
import { addImage, createProduct, getProduct } from '../services/product.service.js';
import { packshots } from './lib/packshot.js';

const BRANDS = [
  ['Optimum Nutrition', 'optimum-nutrition', 'Sports nutrition brand known for Gold Standard 100% Whey.'],
  ['MuscleTech', 'muscletech', 'Performance supplements, from whey protein to creatine and pre-workouts.'],
  ['Dymatize', 'dymatize', 'Protein and mass gainers, including the ISO100 hydrolysed whey isolate.'],
  ['BSN', 'bsn', 'Makers of Syntha-6 and other protein blends.'],
  ['Myprotein', 'myprotein', 'Everyday sports nutrition, best known for Impact Whey Protein.'],
  ['Cellucor', 'cellucor', 'Energy and pre-workout supplements, home of C4.'],
  ['Scivation', 'scivation', 'Amino acid supplements, home of XTEND BCAAs.'],
  ['Rule 1', 'rule-1', 'Clean, simple protein formulas.'],
  ['Now Foods', 'now-foods', 'Vitamins, minerals and everyday health supplements.'],
];

const CATEGORIES = [
  ['Whey Protein', 'whey-protein', 'Whey protein powders for muscle recovery and growth.'],
  ['Mass Gainer', 'mass-gainer', 'High-calorie shakes for gaining size and weight.'],
  ['Creatine', 'creatine', 'Creatine monohydrate for strength and power.'],
  ['Pre-Workout', 'pre-workout', 'Energy and focus before training.'],
  ['BCAA & Amino Acids', 'bcaa-amino-acids', 'Branched-chain and essential amino acids for training and recovery.'],
  ['Vitamins & Health', 'vitamins-health', 'Multivitamins, fish oil and everyday health.'],
];

// Container colours per brand (body, lid, label, accent, label text). Generic: no logos or real text.
const PALETTES = {
  'optimum-nutrition': { body: '#1d1d1f', lid: '#c9a227', label: '#1d1d1f', accent: '#c9a227', text: '#f5f5f5' },
  muscletech: { body: '#1b1b1d', lid: '#c8102e', label: '#26262a', accent: '#c8102e', text: '#f2f2f2' },
  dymatize: { body: '#f4f4f2', lid: '#202020', label: '#ffffff', accent: '#d6a01d', text: '#1c1717' },
  bsn: { body: '#202022', lid: '#0b5cad', label: '#2a2a2d', accent: '#0b5cad', text: '#f2f2f2' },
  myprotein: { body: '#e9e6df', lid: '#e9e6df', label: '#ffffff', accent: '#2f6fd1', text: '#1c1717' },
  cellucor: { body: '#151517', lid: '#151517', label: '#151517', accent: '#e4572e', text: '#f2f2f2' },
  scivation: { body: '#f2f2f0', lid: '#14a37f', label: '#ffffff', accent: '#14a37f', text: '#1c1717' },
  'rule-1': { body: '#f3f3f1', lid: '#1f3c88', label: '#ffffff', accent: '#1f3c88', text: '#1c1717' },
  'now-foods': { body: '#fbfaf6', lid: '#2b2b2b', label: '#ffffff', accent: '#3d8b37', text: '#1c1717' },
};

// Sizes: [weight, sku code, price, compareAtPrice?]. Prices are whole taka (BDT); stock is sample data.
const PRODUCTS = [
  // ---- Whey Protein ----
  {
    title: 'MuscleTech Nitro-Tech Whey Gold', slug: 'muscletech-nitro-tech-whey-gold', brand: 'muscletech', category: 'whey-protein',
    sku: 'MT-NTWG', container: 'tub', featured: true,
    sizes: [['5lb', '5LB', 19990, 21500], ['2lb', '2LB', 8990]],
    flavours: ['Double Rich Chocolate', 'Cookies & Cream', 'French Vanilla Creme'],
    description: 'A whey protein powder built on whey peptides and isolate, for recovery after training. Mix one scoop with water or milk.',
    keyFeatures: ['24g of protein per serving', 'Whey peptides and isolate as primary sources', '5.5g of BCAAs per serving', 'Low in sugar'],
  },
  {
    title: 'Dymatize ISO100 Hydrolyzed Whey Protein Isolate', slug: 'dymatize-iso100', brand: 'dymatize', category: 'whey-protein',
    sku: 'DY-ISO', container: 'tub', featured: true,
    sizes: [['5lb', '5LB', 24990, 26500], ['1.6lb', '16LB', 9490]],
    flavours: ['Gourmet Chocolate', 'Fudge Brownie', 'Birthday Cake'],
    description: 'Hydrolysed whey protein isolate that is quick to digest and mixes easily. A good fit for anyone watching fat and carbohydrate intake.',
    keyFeatures: ['25g of protein per serving', 'Hydrolysed whey isolate', 'Under 1g of fat per serving', 'Gluten free'],
  },
  {
    title: 'Rule 1 R1 Protein', slug: 'rule-1-r1-protein', brand: 'rule-1', category: 'whey-protein',
    sku: 'R1-PRO', container: 'tub',
    sizes: [['5lb', '5LB', 21490]],
    flavours: ['Chocolate Fudge', 'Vanilla Creme', 'Lightly Salted Caramel'],
    description: 'A short-ingredient-list protein made from whey isolate and hydrolysed isolate. Nothing extra, just protein.',
    keyFeatures: ['25g of protein per serving', 'Whey isolate and hydrolysed isolate', 'No fillers or added amino acids'],
  },
  {
    title: 'Myprotein Impact Whey Protein', slug: 'myprotein-impact-whey', brand: 'myprotein', category: 'whey-protein',
    sku: 'MP-IWP', container: 'pouch', featured: true,
    sizes: [['2.2lb', '1KG', 6990, 7500], ['5.5lb', '25KG', 15490]],
    flavours: ['Chocolate Smooth', 'Vanilla', 'Salted Caramel', 'Unflavoured'],
    description: 'An everyday whey protein concentrate with a wide range of flavours. Easy to add to shakes, oats and baking.',
    keyFeatures: ['21g of protein per serving', 'Whey protein concentrate', 'Resealable pouch'],
  },
  {
    title: 'BSN Syntha-6 Protein Powder', slug: 'bsn-syntha-6', brand: 'bsn', category: 'whey-protein',
    sku: 'BSN-S6', container: 'tub',
    sizes: [['5lb', '5LB', 17990, 18990]],
    flavours: ['Chocolate Milkshake', 'Vanilla Ice Cream', 'Strawberry Milkshake'],
    description: 'A blend of fast and slow proteins with a milkshake-like taste, suited to any time of day.',
    keyFeatures: ['22g of protein per serving', 'Blend of whey, casein and milk proteins', 'Creamy milkshake texture'],
  },
  {
    title: 'Optimum Nutrition Gold Standard 100% Isolate', slug: 'on-gold-standard-isolate', brand: 'optimum-nutrition', category: 'whey-protein',
    sku: 'ON-GSI', container: 'tub',
    sizes: [['5lb', '5LB', 25990], ['1.6lb', '16LB', 10490]],
    flavours: ['Chocolate Bliss', 'Rich Vanilla'],
    description: 'Whey protein isolate from the Gold Standard range, with less fat and lactose per serving than a standard whey.',
    keyFeatures: ['25g of protein per serving', 'Whey protein isolate', 'Low in fat and sugar'],
  },
  // ---- Mass Gainer ----
  {
    title: 'Optimum Nutrition Serious Mass', slug: 'on-serious-mass', brand: 'optimum-nutrition', category: 'mass-gainer',
    sku: 'ON-SM', container: 'pouch', featured: true,
    sizes: [['12lb', '12LB', 19490, 20990], ['6lb', '6LB', 10990]],
    flavours: ['Chocolate', 'Vanilla', 'Banana'],
    description: 'A high-calorie weight gainer for hard gainers and anyone needing extra calories between meals.',
    keyFeatures: ['Over 1,000 calories per serving', '50g of protein per serving', 'Added vitamins and minerals'],
  },
  {
    title: 'MuscleTech Mass-Tech Extreme 2000', slug: 'muscletech-mass-tech-extreme-2000', brand: 'muscletech', category: 'mass-gainer',
    sku: 'MT-MTX', container: 'tub',
    sizes: [['6lb', '6LB', 12490]],
    flavours: ['Triple Chocolate Brownie', 'Vanilla Milkshake'],
    description: 'A mass gainer with a high dose of protein and carbohydrate for serious size goals.',
    keyFeatures: ['80g of protein per serving', 'Over 2,000 calories per serving', 'Creatine added'],
  },
  {
    title: 'Dymatize Super Mass Gainer', slug: 'dymatize-super-mass-gainer', brand: 'dymatize', category: 'mass-gainer',
    sku: 'DY-SMG', container: 'pouch',
    sizes: [['6lb', '6LB', 10490]],
    flavours: ['Gourmet Chocolate', 'Gourmet Vanilla'],
    description: 'Calories, protein and carbohydrate in one shake, for gaining weight without forcing down extra meals.',
    keyFeatures: ['Over 1,200 calories per serving', '52g of protein per serving', 'Easy to mix'],
  },
  // ---- Creatine ----
  {
    title: 'Optimum Nutrition Micronized Creatine Powder', slug: 'on-micronized-creatine', brand: 'optimum-nutrition', category: 'creatine',
    sku: 'ON-MC', container: 'jar', featured: true,
    sizes: [['600g', '600G', 4990, 5490], ['300g', '300G', 2790]],
    flavours: ['Unflavoured'],
    description: 'Pure creatine monohydrate, micronised to mix easily into water or your protein shake.',
    keyFeatures: ['5g of creatine monohydrate per serving', 'Micronised for easy mixing', 'Unflavoured'],
  },
  {
    title: 'MuscleTech Platinum 100% Creatine', slug: 'muscletech-platinum-creatine', brand: 'muscletech', category: 'creatine',
    sku: 'MT-PC', container: 'jar',
    sizes: [['400g', '400G', 2990]],
    flavours: ['Unflavoured'],
    description: 'Ultra-pure micronised creatine monohydrate for strength and power.',
    keyFeatures: ['5g of creatine per serving', '80 servings per tub', 'Unflavoured'],
  },
  {
    title: 'Myprotein Creatine Monohydrate', slug: 'myprotein-creatine-monohydrate', brand: 'myprotein', category: 'creatine',
    sku: 'MP-CM', container: 'pouch',
    sizes: [['500g', '500G', 2690], ['250g', '250G', 1490]],
    flavours: ['Unflavoured'],
    description: 'Simple, unflavoured creatine monohydrate powder at an everyday price.',
    keyFeatures: ['3g of creatine per serving', 'Unflavoured', 'Resealable pouch'],
  },
  // ---- Pre-Workout ----
  {
    title: 'Cellucor C4 Original Pre-Workout', slug: 'cellucor-c4-original', brand: 'cellucor', category: 'pre-workout',
    sku: 'CL-C4', container: 'jar', featured: true,
    sizes: [['30 servings', '30S', 3990, 4490], ['60 servings', '60S', 6990]],
    flavours: ['Fruit Punch', 'Icy Blue Razz', 'Cherry Limeade'],
    description: 'An energy and focus pre-workout. Take one scoop 20 to 30 minutes before training. Contains caffeine.',
    keyFeatures: ['150mg of caffeine per serving', 'Beta-alanine and creatine nitrate', 'Contains caffeine: not for children'],
  },
  {
    title: 'Optimum Nutrition Gold Standard Pre-Workout', slug: 'on-gold-standard-pre-workout', brand: 'optimum-nutrition', category: 'pre-workout',
    sku: 'ON-GSP', container: 'jar',
    sizes: [['30 servings', '30S', 4290]],
    flavours: ['Blueberry Lemonade', 'Fruit Punch', 'Green Apple'],
    description: 'A pre-workout with caffeine for energy and creatine for performance. Contains caffeine.',
    keyFeatures: ['175mg of caffeine per serving', '3g of creatine per serving', 'Contains caffeine: not for children'],
  },
  {
    title: 'MuscleTech Vapor X5 Next Gen', slug: 'muscletech-vapor-x5', brand: 'muscletech', category: 'pre-workout',
    sku: 'MT-VX5', container: 'jar',
    sizes: [['30 servings', '30S', 3790]],
    flavours: ['Miami Vice', 'Blue Raspberry'],
    description: 'A pre-workout for energy, pumps and focus. Contains caffeine.',
    keyFeatures: ['Caffeine for energy', 'Creatine and beta-alanine', 'Contains caffeine: not for children'],
  },
  // ---- BCAA & Amino Acids ----
  {
    title: 'Scivation XTEND Original BCAA', slug: 'scivation-xtend-original-bcaa', brand: 'scivation', category: 'bcaa-amino-acids',
    sku: 'SV-XT', container: 'jar',
    sizes: [['30 servings', '30S', 3490], ['90 servings', '90S', 8990, 9990]],
    flavours: ['Mango Madness', 'Blue Raspberry Ice', 'Watermelon Explosion'],
    description: 'A sugar-free BCAA drink to sip during training, with electrolytes for hydration.',
    keyFeatures: ['7g of BCAAs per serving', 'Electrolytes added', 'Zero sugar'],
  },
  {
    title: 'Optimum Nutrition BCAA 5000 Powder', slug: 'on-bcaa-5000-powder', brand: 'optimum-nutrition', category: 'bcaa-amino-acids',
    sku: 'ON-BCAA', container: 'jar',
    sizes: [['345g', '345G', 3290]],
    flavours: ['Unflavoured', 'Fruit Punch'],
    description: 'Branched-chain amino acids in the 2:1:1 ratio of leucine, isoleucine and valine.',
    keyFeatures: ['5g of BCAAs per serving', '2:1:1 ratio', 'Instantised for easy mixing'],
  },
  // ---- Vitamins & Health ----
  {
    title: 'Optimum Nutrition Opti-Men Multivitamin', slug: 'on-opti-men', brand: 'optimum-nutrition', category: 'vitamins-health',
    sku: 'ON-OM', container: 'bottle', featured: true,
    sizes: [['150 tablets', '150T', 4490], ['90 tablets', '90T', 2990]],
    flavours: ['Unflavoured'],
    description: 'A daily multivitamin for active men, with vitamins, minerals and botanicals in each serving.',
    keyFeatures: ['Vitamins and minerals in each serving', 'Three tablets a day with meals', '50 days per 150-tablet bottle'],
  },
  {
    title: 'Now Foods Omega-3 Fish Oil', slug: 'now-foods-omega-3', brand: 'now-foods', category: 'vitamins-health',
    sku: 'NF-O3', container: 'bottle',
    sizes: [['200 softgels', '200S', 2990], ['100 softgels', '100S', 1690]],
    flavours: ['Unflavoured'],
    description: 'Molecularly distilled fish oil with EPA and DHA, for everyday heart and joint health.',
    keyFeatures: ['180mg EPA and 120mg DHA per softgel', 'Molecularly distilled', 'One to two softgels a day'],
  },
  {
    title: 'Now Foods Vitamin D3 5000 IU', slug: 'now-foods-vitamin-d3-5000', brand: 'now-foods', category: 'vitamins-health',
    sku: 'NF-D3', container: 'bottle',
    sizes: [['120 softgels', '120S', 1490]],
    flavours: ['Unflavoured'],
    description: 'High-potency vitamin D3 for bones, muscles and the immune system. One softgel a day with food.',
    keyFeatures: ['5000 IU of vitamin D3 per softgel', 'One softgel a day', '120-day supply'],
  },
];

// Every 7th variant is out of stock and every 11th is low, so the storefront shows those states too.
const buildVariants = (p) =>
  p.sizes.flatMap(([weight, code, price, compareAtPrice], si) =>
    p.flavours.map((flavour, fi) => {
      const n = si * p.flavours.length + fi + p.title.length;
      const flavourCode = flavour.split(/[^A-Za-z]+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 4);
      return {
        sku: `${p.sku}-${code}-${flavourCode}`,
        weight,
        flavour,
        price,
        ...(compareAtPrice && { compareAtPrice }),
        stock: n % 7 === 0 ? 0 : n % 11 === 0 ? 2 : 8 + (n % 5) * 3,
        isActive: true,
      };
    }),
  );

const ensure = async (label, find, create) => {
  const existing = await find();
  if (existing) return existing;
  const created = await create();
  console.log(`${label} created: ${created.name ?? created.title}`);
  return created;
};

const addImages = async (product, p) => {
  const [front, detail] = packshots(p.container, PALETTES[p.brand]);
  const file = (buffer) => ({ buffer, extension: 'png', detectedType: 'image/png' });
  await addImage(product.id, file(front), p.title);
  await addImage(product.id, file(detail), `${p.title}, close-up`);
};

const run = async () => {
  await connectDB();
  await syncIndexes();

  const brandIds = {};
  for (const [name, slug, description] of BRANDS) {
    const brand = await ensure('Brand', () => brandStore.findBySlug(slug), () => createBrand({ name, slug, description }));
    brandIds[slug] = brand.id;
  }
  const categoryIds = {};
  for (const [title, slug, description] of CATEGORIES) {
    const category = await ensure('Category', () => categoryStore.findBySlug(slug), () =>
      createCategory({ title, slug, description, parent: null }),
    );
    categoryIds[slug] = category.id;
  }

  let created = 0;
  for (const p of PRODUCTS) {
    if (await productStore.slugExists(p.slug)) {
      const existing = await productStore.findActiveBySlug(p.slug);
      if (existing && existing.images.length === 0) {
        await addImages(await getProduct(existing.id), p);
        console.log(`Images added:    ${p.title}`);
      } else {
        console.log(`Product exists:  ${p.title}`);
      }
      continue;
    }
    const product = await createProduct({
      title: p.title,
      slug: p.slug,
      brand: brandIds[p.brand],
      category: categoryIds[p.category],
      description: p.description,
      keyFeatures: p.keyFeatures,
      status: 'active',
      isFeatured: Boolean(p.featured),
      variants: buildVariants(p),
    });
    await addImages(product, p);
    created++;
    console.log(`Product created: ${p.title} (${product.variants.length} variants, 2 images)`);
  }
  console.log(`Done: ${created} new of ${PRODUCTS.length} products.`);
};

run()
  .catch((err) => {
    console.error('Seeding failed:', err.message, err.details ?? '');
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
