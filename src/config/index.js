import 'dotenv/config';

const env = process.env.NODE_ENV || 'development';

const resolveSecret = (name, devFallback) => {
  const value = process.env[name];
  if (value && value.length >= 32) return value;

  if (env === 'production') {
    throw new Error(`${name} must be set and at least 32 characters long in production`);
  }
  console.warn(`[config] ${name} is missing or shorter than 32 chars; using an insecure dev fallback`);
  return devFallback;
};

const wholeTaka = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number of taka (0 or more)`);
  return n;
};

const DEFAULT_SUPER_ADMIN_PASSWORD = 'secret123';

const superAdmin = {
  name: process.env.SUPER_ADMIN_NAME || 'Super Admin',
  email: (process.env.SUPER_ADMIN_EMAIL || 'superadmin@email.com').trim().toLowerCase(),
  phone: process.env.SUPER_ADMIN_PHONE || undefined, // optional
  password: process.env.SUPER_ADMIN_PASSWORD || DEFAULT_SUPER_ADMIN_PASSWORD,
};

if (env === 'production' && superAdmin.password === DEFAULT_SUPER_ADMIN_PASSWORD) {
  throw new Error('SUPER_ADMIN_PASSWORD must be changed from the default in production');
}

export default {
  port: process.env.PORT || 5050,
  // The store's name until staff set it in Store settings (printed on invoices).
  store: { name: process.env.STORE_NAME || 'Gym Store' },
  env,
  mongoUri: process.env.MONGODB_URI,
  jwt: {
    accessSecret: resolveSecret('JWT_ACCESS_SECRET', 'dev-access-secret-change-me-0123456789abcdef'),
    refreshSecret: resolveSecret('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me-0123456789abcdef'),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  adminJwt: {
    accessExpiresIn: process.env.ADMIN_JWT_ACCESS_EXPIRES_IN || '10m',
    refreshExpiresIn: process.env.ADMIN_JWT_REFRESH_EXPIRES_IN || '1d',
  },
  superAdmin,
  // How many proxies sit in front of the API (e.g. 2 for Vercel rewrite -> Render). Lets req.ip,
  // and so the rate limits, see the visitor's address instead of the proxy's. 0 = none (local).
  trustProxy: Math.max(0, Number.parseInt(process.env.TRUST_PROXY ?? '0', 10) || 0),
  // Browser origins allowed to call the API with credentials (cookies). Comma-separated.
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // httpOnly cookie that carries the admin refresh token for the admin panel.
  adminCookie: {
    name: 'admin_rt',
    // 'strict' works when panel and API share a site (e.g. localhost:5173 + localhost:5050,
    // or admin.example.com + api.example.com). Use 'none' (requires HTTPS) for different sites.
    sameSite: process.env.ADMIN_COOKIE_SAMESITE || 'strict',
    secure: env === 'production' || process.env.ADMIN_COOKIE_SAMESITE === 'none',
  },
  // httpOnly cookie that carries the customer refresh token for the storefront. Same rules as above.
  userCookie: {
    name: 'user_rt',
    sameSite: process.env.USER_COOKIE_SAMESITE || 'strict',
    secure: env === 'production' || process.env.USER_COOKIE_SAMESITE === 'none',
  },
  // Orders: readable numbers like GE-2026-000123, and flat delivery rates in whole taka.
  orders: {
    numberPrefix: (process.env.ORDER_NUMBER_PREFIX || 'GE').toUpperCase(),
    delivery: {
      insideDhaka: wholeTaka('DELIVERY_INSIDE_DHAKA', 70),
      outsideDhaka: wholeTaka('DELIVERY_OUTSIDE_DHAKA', 130),
      // Orders with a subtotal at or above this ship free. 0 turns it off.
      freeOver: wholeTaka('FREE_DELIVERY_OVER', 0),
    },
  },
  r2: {
    accountId: process.env.R2_ACCOUNT_ID,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET,
    endpoint: process.env.R2_ENDPOINT,
    publicUrl: process.env.R2_PUBLIC_URL?.replace(/\/+$/, ''),
  },
};
