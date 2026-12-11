import Order from '../models/order.model.js';
import Product from '../models/product.model.js';

// Numbers for the admin dashboard. Days are Dhaka days (the store's time zone).
// "Sales" are orders that were not cancelled or returned; "collected" is what has been paid.

const TZ = 'Asia/Dhaka';
const TZ_OFFSET_MS = 6 * 60 * 60 * 1000; // Bangladesh has no daylight saving
const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_SALES = ['cancelled', 'returned'];
export const LOW_STOCK = 5;

/** Start of the Dhaka day `daysAgo` days before today, as a Date. */
const dhakaDayStart = (daysAgo = 0) => {
  const now = Date.now() + TZ_OFFSET_MS;
  const startToday = now - (now % DAY_MS) - TZ_OFFSET_MS;
  return new Date(startToday - daysAgo * DAY_MS);
};

/** "2026-12-11" for a Date, in Dhaka time. */
const dhakaDate = (date) => new Date(date.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);

const totalsSince = async (since) => {
  const [row] = await Order.aggregate([
    { $match: { createdAt: { $gte: since } } },
    {
      $group: {
        _id: null,
        orders: { $sum: { $cond: [{ $in: ['$status', NOT_SALES] }, 0, 1] } },
        revenue: { $sum: { $cond: [{ $in: ['$status', NOT_SALES] }, 0, '$total'] } },
        items: { $sum: { $cond: [{ $in: ['$status', NOT_SALES] }, 0, { $sum: '$items.quantity' }] } },
        collected: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$total', 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
      },
    },
  ]);
  const t = row ?? { orders: 0, revenue: 0, items: 0, collected: 0, cancelled: 0 };
  return {
    orders: t.orders,
    revenue: t.revenue,
    itemsSold: t.items,
    averageOrder: t.orders ? Math.round(t.revenue / t.orders) : 0,
    collected: t.collected,
    cancelled: t.cancelled,
  };
};

/** One row per Dhaka day for the last `days` days (today included), zeros where nothing sold. */
const dailySeries = async (days) => {
  const since = dhakaDayStart(days - 1);
  const rows = await Order.aggregate([
    { $match: { createdAt: { $gte: since }, status: { $nin: NOT_SALES } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } },
        orders: { $sum: 1 },
        revenue: { $sum: '$total' },
      },
    },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = dhakaDate(new Date(since.getTime() + i * DAY_MS));
    const r = byDay.get(date);
    return { date, orders: r?.orders ?? 0, revenue: r?.revenue ?? 0 };
  });
};

/** Best-selling products since a date, by units sold. */
const bestSellers = async (since, limit) => {
  const rows = await Order.aggregate([
    { $match: { createdAt: { $gte: since }, status: { $nin: NOT_SALES } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.product',
        title: { $last: '$items.title' },
        image: { $last: '$items.image' },
        quantity: { $sum: '$items.quantity' },
        revenue: { $sum: '$items.lineTotal' },
        orders: { $sum: 1 },
      },
    },
    { $sort: { quantity: -1, revenue: -1 } },
    { $limit: limit },
  ]);
  return rows.map((r) => ({
    productId: r._id.toString(),
    title: r.title,
    image: r.image ?? null,
    quantity: r.quantity,
    revenue: r.revenue,
    orders: r.orders,
  }));
};

const openOrders = async () => {
  const rows = await Order.aggregate([
    { $match: { status: { $in: ['pending', 'confirmed', 'processing', 'shipped'] } } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
  ]);
  const counts = { pending: 0, confirmed: 0, processing: 0, shipped: 0 };
  for (const { _id, n } of rows) counts[_id] = n;
  return counts;
};

/** Sales figures for the dashboard (permission orders:read). */
export const sales = async () => {
  const [today, last7Days, last30Days, daily, top, open] = await Promise.all([
    totalsSince(dhakaDayStart(0)),
    totalsSince(dhakaDayStart(6)),
    totalsSince(dhakaDayStart(29)),
    dailySeries(30),
    bestSellers(dhakaDayStart(29), 5),
    openOrders(),
  ]);
  return { timezone: TZ, today, last7Days, last30Days, daily, bestSellers: top, openOrders: open };
};

/**
 * Stock levels for the dashboard (permission products:read): active variants of active products
 * at or below the low-stock line, lowest first, and how many are out of stock.
 */
export const stockLevels = async ({ limit = 10 } = {}) => {
  const base = [
    { $match: { status: 'active' } },
    { $unwind: '$variants' },
    { $match: { 'variants.isActive': true, 'variants.stock': { $lte: LOW_STOCK } } },
  ];
  const [rows, [counts]] = await Promise.all([
    Product.aggregate([
      ...base,
      { $sort: { 'variants.stock': 1, title: 1 } },
      { $limit: limit },
      {
        $project: {
          title: 1,
          image: { $first: '$images.url' },
          variant: '$variants',
        },
      },
    ]),
    Product.aggregate([
      ...base,
      {
        $group: {
          _id: null,
          low: { $sum: { $cond: [{ $gt: ['$variants.stock', 0] }, 1, 0] } },
          out: { $sum: { $cond: [{ $eq: ['$variants.stock', 0] }, 1, 0] } },
        },
      },
    ]),
  ]);
  return {
    threshold: LOW_STOCK,
    lowCount: counts?.low ?? 0,
    outCount: counts?.out ?? 0,
    variants: rows.map((r) => ({
      productId: r._id.toString(),
      variantId: r.variant._id.toString(),
      title: r.title,
      image: r.image ?? null,
      sku: r.variant.sku,
      weight: r.variant.weight,
      flavour: r.variant.flavour,
      stock: r.variant.stock,
    })),
  };
};
