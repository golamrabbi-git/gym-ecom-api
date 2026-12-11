# express-app

Basic Express.js API starter.

## Setup

```bash
yarn install
cp .env.example .env
yarn dev        # development with auto-reload (nodemon)
yarn start      # production
```

## Endpoints

- `GET /` — welcome message
- `GET /api/health` — health check

### Auth (`/api/auth`)

| Method & path | Auth | Body | Success |
| --- | --- | --- | --- |
| `POST /register` | — | `{ name, phone, password, email? }` | 201 `{ user, accessToken, refreshToken }` |
| `POST /check-phone` | — | `{ phone }` | 200 `{ exists }`: checkout shows login (true) or sign-up (false). Rate limited with login |
| `POST /login` | — | `{ phone, password }` or `{ email, password }` | 200 `{ user, accessToken, refreshToken }` |
| `POST /refresh` | — | `{ refreshToken }` | 200 `{ accessToken, refreshToken }` (old token is revoked) |
| `POST /logout` | — | `{ refreshToken }` | 204 |
| `GET /me` | Bearer | — | 200 `{ user }` |
| `PATCH /me` | Bearer | any of `{ name, phone, email }` (`null` removes email) | 200 `{ user }` |
| `PUT /me/avatar` | Bearer | multipart/form-data, file in `avatar` (JPG/PNG/WebP, max 2 MB) | 200 `{ user }` |
| `DELETE /me/avatar` | Bearer | — | 200 `{ user }` (avatar `null`, file deleted) |
| `GET /api/protected` | Bearer | — | 200 example protected route |

A user is `{ id, name, phone, email, avatar, status, createdAt, updatedAt }`. `phone` is **required and unique**. Bangladeshi numbers can be sent as `01712345678` or `+8801712345678` (spaces and dashes are ignored) and are always stored and returned as `+8801712345678`; other countries use `+` international format; `email` (unique when set) is optional. `avatar` is `null` until the user uploads an image with `PUT /me/avatar` — it can't be set to a URL.

**Cookie mode (storefront).** With the header `X-Auth-Mode: cookie`, register, login and refresh set the refresh token as an httpOnly cookie `user_rt` (path `/api/auth`) instead of returning it, and refresh/logout read it from that cookie. Without the header, tokens stay in the JSON body (Postman, apps).

Send the access token as `Authorization: Bearer <accessToken>`. Access tokens last 15 minutes and refresh tokens 7 days (set these in `.env`).
Users and refresh tokens are stored in MongoDB (`users` and `refreshtokens` collections). Set `MONGODB_URI` in `.env`; the server won't start without a database connection. Expired refresh tokens are removed automatically by a TTL index.

### Admin (`/api/admin`)

Admins live in their own `admins` collection, with their own tokens. Admins log in with **email** (required, unique); `phone` is optional (unique when set). Admin tokens only work on `/api/admin`, and user tokens never work there.
On first start the server creates **one super admin** from `SUPER_ADMIN_*` in `.env` (default `superadmin@email.com` / `secret123`; change it before production, where the default is refused).

| Method & path | Permission |
| --- | --- |
| `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | — |
| `GET /auth/me`, `PATCH /auth/me/password`, `GET /permissions` | any admin |
| `GET /admins`, `GET /admins/:id` | `admins:read` |
| `POST /admins` | `admins:create` |
| `PATCH /admins/:id` (name, phone, role, status; `null` removes phone) | `admins:update` |
| `PATCH /admins/:id/permissions` | `permissions:manage` |
| `DELETE /admins/:id` | `admins:delete` |
| `GET /users`, `GET /users/:id` | `users:read` |
| `PATCH /users/:id` (name, phone, email, status; `avatar: null` removes the avatar) | `users:update` |
| `DELETE /users/:id` | `users:delete` |
| `POST /files` (multipart, file in `file`: JPG/PNG/WebP/GIF/PDF, max 10 MB) | `files:upload` |
| `DELETE /files` `{ key }` | `files:delete` |

Roles: `super_admin` (every permission, can't be suspended, demoted or deleted), `admin`, `support`. Role defaults are in `src/constants/permissions.js`; the super admin can grant or revoke single permissions per admin.

### Categories

Products are grouped into categories. A **subcategory is a category with a `parent`**, so any category can have many subcategories (and those can have their own). Stored in the `categories` collection.

A category is `{ id, title, slug, description, image, parent, createdAt, updatedAt }`:

- `title`: required, 1-80 characters, unique (case-insensitive) among categories with the same parent.
- `slug`: unique URL name. Generated from the title (`Whey Protein` → `whey-protein`, `-2`, `-3`… on collision) unless you send one. It doesn't change when the title does.
- `description`: optional, max 1000 characters. `null` or `""` removes it.
- `image`: optional. Set only by uploading (`PUT …/image`), never by sending a URL.
- `parent`: id of the parent category, or `null` for a top-level category.

Public (no auth), at `/api/categories`:

| Method & path | Success |
| --- | --- |
| `GET /` | 200 `{ categories }`: nested tree, each node has `children`, `productCount` (active products in it and all its subcategories) and `coverImages` (up to 3 of their photos, for cards) |
| `GET /:idOrSlug` | 200 `{ category }` with `children` (direct subcategories) and `ancestors` (breadcrumb, top-level first). The category and each child also have `productCount` and `coverImages` |

Admin, at `/api/admin/categories`:

| Method & path | Body / query | Permission |
| --- | --- | --- |
| `GET /` | `?q=&parent=root\|<id>&page=&limit=` (paginated, flat) | `categories:read` |
| `GET /tree` | (none) | `categories:read` |
| `GET /:idOrSlug` | (none) | `categories:read` |
| `POST /` | `{ title, description?, slug?, parent? }` → 201 `{ category }` | `categories:create` |
| `PATCH /:id` | any of `{ title, description, slug, parent }` (`parent: null` moves it to the top level) | `categories:update` |
| `DELETE /:id` | 204. Refused with 409 while it still has subcategories | `categories:delete` |
| `PUT /:id/image` | multipart/form-data, file in `image` (JPG/PNG/WebP, max 5 MB) | `categories:update` |
| `DELETE /:id/image` | 200 `{ category }` (image `null`, file deleted) | `categories:update` |

A category can't be moved under itself or one of its own subcategories (400). Images are stored at `categories/<categoryId>/<uuid>.<ext>`; replacing or removing the image, or deleting the category, deletes the old file.

### Brands

Stored in the `brands` collection. A brand is `{ id, name, slug, description, logo, createdAt, updatedAt }`. `name` is required and unique (case-insensitive). `slug` is generated from the name unless sent. `logo` is set only by uploading.

| Method & path | Body / query | Permission |
| --- | --- | --- |
| `GET /api/brands` | `?q=` (public, all brands A to Z, each with `productCount` and `coverImages`: up to 3 product photos) | — |
| `GET /api/admin/brands`, `GET /api/admin/brands/:idOrSlug` | `?q=` | `brands:read` |
| `POST /api/admin/brands` | `{ name, slug?, description? }` | `brands:create` |
| `PATCH /api/admin/brands/:id` | any of `{ name, slug, description }` (`null` removes description) | `brands:update` |
| `DELETE /api/admin/brands/:id` | 204. Refused with 409 while products use it | `brands:delete` |
| `PUT /api/admin/brands/:id/logo` | multipart, file in `logo` (JPG/PNG/WebP, max 2 MB) | `brands:update` |
| `DELETE /api/admin/brands/:id/logo` | (none) | `brands:update` |

### Products

Gym supplements, stored in the `products` collection. Each product has a brand, one category, and 1 to 100 **variants**. A variant is one weight + flavour combination with its own SKU, price and stock, embedded in the product.

| Field | Notes |
| --- | --- |
| `title` | Required, 1-150 characters |
| `slug` | Unique; generated from the title unless sent |
| `brand`, `category` | Required ids. On the storefront the product is listed in its own category **and every parent above it** (`?category=` includes all subcategories) |
| `description` | Optional, max 5000 characters |
| `keyFeatures` | Up to 10 short texts (also used for nutrition facts) |
| `images` | Up to 8 `{ url, alt }`, first = main image. Set only through the image endpoints |
| `variants[]` | `{ id, sku, weight, flavour, price, compareAtPrice, stock, isActive }`. On update, an existing variant may also send `stockWas` (the stock the editor loaded): the change `stock - stockWas` is then applied to the current stock, so units an order took meanwhile stay taken. `sku` is unique across all products (stored uppercase). Weight + flavour is unique within the product. Flavour is free text. Prices are whole taka (BDT) |
| `options` | `{ weights, flavours }`, derived from the variants on every save (never sent) |
| `inStock` | Derived: any active variant with stock > 0 |
| `status` | `active` or `inactive` (default). Only active products appear on the storefront. An active product needs at least one active variant |
| `isFeatured` | For a homepage row |

`compareAtPrice` (optional) must be greater than `price`. The storefront never sees stock counts: each variant shows `inStock` instead, and out-of-stock variants are shown but can't be ordered.

Public (no auth), at `/api/products`, active products only:

| Method & path | Notes |
| --- | --- |
| `GET /` | Product cards `{ id, title, slug, brand, category, image, fromPrice, compareAtPrice, inStock, isFeatured }`, paginated. Filters: `category` (id or slug; includes all its subcategories) and `brand` (id or slug), `flavour`, `minPrice`, `maxPrice`, `inStock=true`, `featured=true`, `q`. Flavour, price and inStock must hold for the **same** variant. Sort: `newest` (default), `price_asc`, `price_desc` (by the lowest active variant price) |
| `GET /filters` | What the storefront filters can offer: `{ flavours: [{ name, count }], price: { min, max } \| null }` over active variants. Same `category`, `brand` and `q` as the list; `count` is the number of products with that flavour |
| `GET /:slug` | One product with its active variants, brand and category |

Admin, at `/api/admin/products`:

| Method & path | Body / query | Permission |
| --- | --- | --- |
| `GET /` | `?q=` (title, slug or SKU) `&status=&category=&brand=&page=&limit=` | `products:read` |
| `GET /:id` | (none) | `products:read` |
| `POST /` | `{ title, brand, category, variants, slug?, description?, keyFeatures?, status?, isFeatured? }` → 201 | `products:create` |
| `PATCH /:id` | Any of the above. `variants` replaces the whole list: send a variant's `id` to keep it | `products:update` |
| `PATCH /:id/variants/:variantId` | Any of `{ price, compareAtPrice, stock, stockWas, isActive }` (quick edit) | `products:update` |
| `DELETE /:id` | 204, also deletes its image files | `products:delete` |
| `POST /:id/images` | multipart, file in `image` (JPG/PNG/WebP, max 5 MB) + optional `alt`; appended (max 8) | `products:update` |
| `PATCH /:id/images` | `{ images: [{ url, alt }] }`: reorder or change alt text; must list exactly the current images | `products:update` |
| `DELETE /:id/images/:index` | Removes one image and its file | `products:update` |

Deleting a category is refused (409) while products are in it.

### Cart (`/api/cart`)

The logged-in customer's cart (customer access token required, except `POST /preview`). Design and rules: [docs/cart.md](docs/cart.md).

| Method & path | Body | Notes |
| --- | --- | --- |
| `GET /` | — | The cart, checked against the live catalog |
| `POST /items` | `{ variantId, quantity? }` | Adds a variant, or increases its quantity |
| `PATCH /items/:variantId` | `{ quantity }` | Sets the quantity (1-10). Raising it needs the variant to be buyable |
| `DELETE /items/:variantId` | — | Removes the line |
| `DELETE /` | — | Empties the cart |
| `POST /accept-prices` | — | Accepts current prices, clearing `price_changed` |
| `POST /merge` | `{ items: [{ variantId, quantity }] }` | Adds a guest (browser) cart after login; returns `{ cart, skipped }` |
| `POST /preview` | `{ items: [{ variantId, quantity, price? }] }` | **Public.** Checks a guest's browser cart without storing it; same `{ cart }` shape |

Every endpoint except merge returns `{ cart }` with `items`, `itemCount`, `subtotal`, `hasIssues` and `updatedAt`. Each line has a `status`: `ok`, `price_changed`, `insufficient_stock`, `out_of_stock` or `unavailable`; only `ok` lines are ready for checkout. Up to 10 of one variant and 50 lines per cart. Stock counts are never revealed, not even in errors. Deleting a customer deletes their cart.

### Orders (`/api/orders`)

The logged-in customer's orders (customer access token required, except `GET /checkout-options`). Cash on delivery only for now. Rules: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md#orders-and-stock-built-cash-on-delivery).

| Method & path | Body / query | Notes |
| --- | --- | --- |
| `GET /checkout-options` | — | **Public.** `{ delivery: { insideDhaka, outsideDhaka, freeOver }, paymentMethods, divisions }` (division → districts) |
| `POST /` | `{ addressId }` or `{ address: { name, phone, district, area, street, note? }, saveAddress? }`, plus `expectedTotal?`, `couponCode?`, `paymentMethod?: 'cod'` | Places the cart as an order (201 `{ order }`). In one transaction: re-checks every line, takes the stock, creates the order (with a copy of the address), saves a typed address to the address book if asked, empties the cart. 409 with detail `cart_changed` if the cart changed or an item sold out, `total_changed` if `expectedTotal` no longer matches (delivery rates or discount changed), detail `couponCode` if the coupon no longer applies; 404 `addressId` for an unknown address; 400 if the cart is empty |
| `GET /` | `page`, `limit` | The customer's orders, newest first |
| `GET /:number` | — | One order, e.g. `GE-2026-000001` |
| `GET /:number/invoice` | `?download=1` saves instead of showing | The order's invoice as a PDF (own orders only, 404 otherwise) |
| `POST /coupon` | `{ code }` | What a coupon takes off the current cart: `{ coupon: { code, description, type, value, maxDiscount, minSubtotal }, discount, subtotal }`. 400 with detail `couponCode` and the reason (not valid, not started, expired, fully used, minimum not met, already used) |
| `POST /:number/cancel` | — | Only while pending; the stock goes back. Repeating it is harmless |

The customer's order has a `timeline` of the statuses reached; staff notes and names are never shown to customers.

**Staff (`/api/admin/orders`)**

| Method & path | Body / query | Permission |
| --- | --- | --- |
| `GET /orders` | `page`, `limit`, `q` (number, name or phone), `status`, `paymentStatus`, `from`, `to` (YYYY-MM-DD, Dhaka time, `to` inclusive) | `orders:read`. Also returns `statusCounts` per status for the other filters |
| `GET /orders/:number` | — | `orders:read`. Includes `history` (who, when, notes) and `nextStatuses` / `nextPaymentStatuses` |
| `GET /orders/:number/invoice` | — | `orders:read`. The invoice PDF (`?download=1` to save) |
| `GET /orders/:number/packing-slip` | — | `orders:read`. Packing slip PDF: delivery address and note, items with SKU and a tick box, what the courier collects; no prices per line |
| `PATCH /orders/:number` | Any of `{ status, paymentStatus, trackingNumber, note, restock }` | `orders:update`. Status moves pending → confirmed → processing → shipped → delivered → returned; cancel up to processing. Shipping needs a tracking number. Cancelling returns stock; returning does when `restock: true`. Delivering a cash on delivery order marks it paid |

Delivery charges are set by staff in Store settings (below). Until someone saves them, `DELIVERY_INSIDE_DHAKA` (default 70), `DELIVERY_OUTSIDE_DHAKA` (130) and `FREE_DELIVERY_OVER` (0 = off) apply. Order numbers use `ORDER_NUMBER_PREFIX` (default `GE`) and restart each year.

### Addresses (`/api/addresses`)

The customer's saved delivery addresses (customer access token required). Up to 10. Exactly one is the default while they have any: the first saved becomes it, and deleting the default promotes the most recently changed. Orders keep their own copy, so editing or deleting an address never changes a past order. Deleting a customer deletes their addresses.

| Method & path | Body | Notes |
| --- | --- | --- |
| `GET /` | — | `{ addresses }`, default first, then most recently changed |
| `POST /` | `{ label?, name, phone, district, area, street, note?, isDefault? }` | 201 `{ address }`. The division is worked out from the district |
| `PATCH /:id` | Any of the same fields; `null` removes `label` or `note` | `{ address }` |
| `POST /:id/default` | — | Makes it the default; returns `{ addresses }` |
| `DELETE /:id` | — | Returns the remaining `{ addresses }` |

### Store settings (`/api/admin/settings`)

| Method & path | Body | Permission |
| --- | --- | --- |
| `GET /settings` | — | `settings:read`. `{ settings: { delivery: { insideDhaka, outsideDhaka, freeOver }, profile: { name, address, phone, email, invoiceNote }, updatedAt, updatedBy } }`. The name falls back to `STORE_NAME` until saved |
| `PATCH /settings/delivery` | Any of `{ insideDhaka, outsideDhaka, freeOver }` (whole taka, 0–1,000,000; `freeOver: 0` = off) | `settings:update`. Applies to orders placed afterwards |
| `PATCH /settings/profile` | Any of `{ name, address, phone, email, invoiceNote }`; `null` or `''` clears one (not the name) | `settings:update`. The store details printed on invoices and packing slips |

New permissions `settings:read` and `settings:update` are in the admin role's defaults; existing admins (other than the super admin) need them granted.

### Coupons (`/api/admin/coupons`)

| Method & path | Body / query | Permission |
| --- | --- | --- |
| `GET /coupons` | `page, limit, q` (code or description), `state` (`active`, `scheduled`, `expired`, `inactive`) | `coupons:read` |
| `GET /coupons/:id` | — | `coupons:read` |
| `POST /coupons` | `{ code, type: 'percent' \| 'fixed', value, description?, maxDiscount?, minSubtotal?, startsOn?, endsOn?, usageLimit?, perCustomerLimit?, isActive? }` | `coupons:create` |
| `PATCH /coupons/:id` | Any of the same; `null` removes an optional one | `coupons:update`. A used coupon can't change its code |
| `DELETE /coupons/:id` | — | `coupons:delete`. Only if never used (409 otherwise: switch it off) |

Codes are 3-30 letters, digits and hyphens, stored uppercase. `percent` is 1-100 with an optional taka cap (`maxDiscount`); `fixed` is taka. Dates are Dhaka days, both inclusive. `perCustomerLimit` defaults to 1, `usageLimit` (all customers) to unlimited. The discount comes off the item subtotal, never delivery, and never exceeds it; free delivery is judged on the subtotal after the discount. The use is counted in the order's transaction (the last use can't go to two orders), and a cancelled order gives it back. Orders keep a copy of the coupon (`coupon: { code, type, value }`). New permissions `coupons:*` are in the admin role's defaults (`coupons:read` for support); existing admins other than the super admin need them granted.

### Reports and stock history (`/api/admin`)

| Method & path | Query | Permission |
| --- | --- | --- |
| `GET /reports/sales` | — | `orders:read`. `{ timezone, today, last7Days, last30Days, daily, bestSellers, openOrders }`. Each period has `orders`, `revenue`, `itemsSold`, `averageOrder` (cancelled and returned orders excluded), `collected` (paid) and `cancelled`. `daily` is 30 Dhaka days, oldest first, zeros included. `bestSellers`: top 5 products by units in 30 days |
| `GET /reports/stock` | — | `products:read`. Active variants of active products with 5 or fewer left, lowest first (up to 10), plus `lowCount` and `outCount` |
| `GET /stock-movements` | `page, limit, q` (SKU, title or order number), `product, variant, reason, from, to` (Dhaka days, `to` inclusive) | `products:read`. Paginated, newest first |

Every change to a variant's stock is saved in `stockmovements` with `change` (+/-), `stockAfter`, `reason` (`order`, `order_cancelled`, `order_returned`, `adjustment`, `variant_removed`), the order number, who made it, and a copy of the product title, SKU, weight and flavour. Orders write their rows in the same transaction as the stock change. Rows are never edited.

### File storage (Cloudflare R2)

Avatars and admin uploads are stored in R2 (S3-compatible) using the `R2_*` settings in `.env`, and served from `R2_PUBLIC_URL`.

- Avatars: `avatars/<userId>/<uuid>.<ext>`; category images `categories/<id>/…`, brand logos `brands/<id>/…`, product images `products/<id>/…`; uploaded files: `files/<yyyy>/<mm>/<uuid>.<ext>`. Original file names are never used in keys.
- The type is detected from the file's bytes, not its name or the browser's claim; SVG is never accepted.
- Replacing or removing an avatar, or deleting a user, deletes the old file.
- Without `R2_*` settings the upload endpoints return 503.

Protect your own routes with the middleware:

```js
import { authenticate } from './middlewares/auth.js';                         // users
import { authenticateAdmin, requirePermission } from './middlewares/adminAuth.js'; // admins
router.get('/orders', authenticate, handler);
router.post('/admin/products', authenticateAdmin, requirePermission('products:create'), handler);
```

## Deploying (free setup)

The API runs on Render; the storefront and admin panel run on Vercel and forward `/api/*` to it
(see `vercel.json` in each frontend), so browsers only ever talk to one site and the strict
login cookies keep working without a custom domain.

1. Render: new **Web Service** from this repo, Free plan. Build `yarn install --frozen-lockfile`, start `yarn start`.
   Environment: `NODE_ENV=production`, `TRUST_PROXY=2`, new `JWT_*` secrets, `MONGODB_URI`,
   `SUPER_ADMIN_*` (strong password), `R2_*`, `STORE_NAME`. Leave `PORT` and `CORS_ORIGINS` unset.
2. MongoDB Atlas: Network Access must allow Render (free plan has no fixed IP, so `0.0.0.0/0`).
3. If the service URL is not `https://gym-ecom-api.onrender.com`, change it in both frontends' `vercel.json`.
4. Optional: an uptime monitor on `/api/health` every 10 minutes stops the free instance from sleeping.

With a custom domain later (`api.`, `admin.` and the store on one domain) the frontends can call the
API directly: set `VITE_API_URL` and `CORS_ORIGINS`, and set `TRUST_PROXY=1`.

## Structure

```
src/
  app.js          # Express app & middleware
  server.js       # entry point
  config/         # env config (JWT settings) + MongoDB connection
  routes/         # route definitions
  controllers/    # request handlers
  services/       # business logic (auth, admin, storage/R2)
  models/         # Mongoose models (users, admins, refresh tokens, categories, brands, products, carts, orders, addresses, settings) + repositories
  constants/      # admin roles and permissions
  validators/     # Zod schemas (applied by middlewares/validate.js)
  middlewares/    # auth, rate limit, 404 + error handler
  utils/          # AppError, JWT helpers, slugs
```
