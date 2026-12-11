# Gym E-commerce — Requirements

As of 2026-12-05. Online version: https://claude.ai/artifact/BJ2vTNa7XBeLcscAPWzD6j

## Overview

An online store for gym supplements in Bangladesh. Customers browse protein, creatine and other supplements by category and brand, order a specific weight and flavour, and pay by cash on delivery or online. Staff manage the catalog and orders from an admin panel.

The catalog, account foundation, cart, ordering with cash on delivery, saved addresses and delivery settings are built. Online payment and notifications are next. Prices are whole taka (BDT).

| Part | What it is | Status |
| --- | --- | --- |
| API (`gym-ecom-api`) | Express + MongoDB (Atlas), port 5050. Serves both the storefront and the admin panel | Built: accounts, catalog, cart, orders (cash on delivery) |
| Admin panel (`gym-ecom-admin`) | React (Vite) + shadcn/ui, port 5173 | Built: users, admins, products, categories, brands, orders |
| Storefront (`gym-ecom-web`) | React (Vite) + shadcn/ui, port 5174 | Built: catalog, cart, sign-in by phone, account, checkout with cash on delivery, order history |
| File storage | Cloudflare R2 for images and uploads | Built |

In this document, **Built** means implemented and tested against the running API. **Planned** means a requirement for a later phase.

## Users and roles

Customers and staff are separate account types with separate logins and tokens. A customer token never works on admin routes, and an admin token never works on customer routes. **Built.**

| Who | Signs in with | Can do |
| --- | --- | --- |
| Guest | Nothing | Browse the catalog and fill a cart in the browser. Signs in or signs up by phone at checkout |
| Customer | Phone or email + password | Manage their profile, avatar, cart and saved addresses; place, follow and cancel orders |
| Support (staff) | Email + password | Read users, products, categories, brands; read and update orders |
| Admin (staff) | Email + password | Everything support can, plus manage users, the catalog and files; read admins |
| Super admin (staff) | Email + password | Every permission. Creates admins and grants or revokes single permissions. Exactly one; can't be suspended, demoted or deleted |

Access is permission-based, not role-based. A role only sets the default permissions; the super admin can change them per admin. Permissions are named `area:action`, for example `products:update`. Current areas: users, admins, permissions, products, categories, brands, orders, settings, files.

The admin panel hides menu items, pages and buttons the admin lacks permission for. The API enforces the same rules independently.

## Authentication and accounts (Built)

Both account types use a short-lived access token (15 minutes) and a refresh token (7 days). Each refresh issues a new refresh token and revokes the old one; expired tokens are removed automatically.

**Customers**

- Register with name, phone and password; email is optional.
- Phone is required and unique. Bangladeshi numbers are accepted as `01712345678` or `+8801712345678` and stored as `+8801712345678`.
- Log in with phone or email. View and edit their profile; upload or remove an avatar (JPG, PNG or WebP, up to 2 MB).
- An admin can suspend, reactivate, edit or delete a customer.

**Staff (admins)**

- Log in with email. In the admin panel the refresh token is an httpOnly cookie that page scripts can't read, and the access token is kept in memory only.
- The panel refreshes the token automatically and serializes refreshes across browser tabs, because reusing a refresh token is treated as theft and ends every session.
- The super admin is created on first start from the server settings. The default password is refused in production.
- Staff can change their own password, which signs out their other sessions.

## Catalog (Built)

The catalog has categories, brands and products. Each product has one brand, one category, and one or more variants; a customer always buys a variant.

**Categories**

- Title (required, up to 80 characters), optional description, optional image.
- Nested to any depth: a subcategory is a category with a parent. A title is unique among siblings.
- A category can't be moved under itself or its own subcategories. It can't be deleted while it has subcategories or products.

**Brands**

- Name (unique, ignoring case), optional description, optional logo.
- A brand can't be deleted while products use it.

**Products**

| Field | Rule |
| --- | --- |
| Title | Required, up to 150 characters |
| Slug | Unique web address; generated from the title unless set |
| Brand, category | Required. Listed in its own category and on every parent category's page |
| Description | Optional, up to 5,000 characters |
| Key features | Up to 10 lines of 150 characters; also used for nutrition facts |
| Images | Up to 8; the first is the main image |
| Status | Active (on the storefront) or inactive (hidden, the default). An active product needs an active variant |
| Featured | Marks the product for a homepage row |

**Variants** — one per weight and flavour combination, 1 to 100 per product.

| Field | Rule |
| --- | --- |
| SKU | Unique across all products; letters, digits and hyphens; stored uppercase |
| Weight, flavour | Free text. The pair is unique within a product, ignoring case |
| Price | Whole taka |
| Compare-at price | Optional "was" price; must be above the price |
| Stock | Whole number. Never shown to customers |
| Active | Inactive variants are hidden from the storefront |

The API works out the product's available weights and flavours, and whether it is in stock, on every save.

**Storefront rules**

- Only active products and active variants are shown.
- Each variant shows only in stock or out of stock. Out-of-stock variants are visible but can't be added to the cart.
- Product list filters: category, brand, flavour, price range, in stock, featured, and a title search. Flavour, price and in-stock must all match the same variant.
- Sort by newest, or by price low to high or high to low, using the lowest active variant price. Each card shows a "from" price.

**Out of scope for v1:** reviews, related products, per-flavour images, batch and expiry dates.

## Images and file storage (Built)

Images can only be uploaded, never set by pasting a link, so every image lives in the store's own Cloudflare R2 bucket.

| What | Formats | Max size | Limit |
| --- | --- | --- | --- |
| Customer avatar | JPG, PNG, WebP | 2 MB | 1 |
| Brand logo | JPG, PNG, WebP | 2 MB | 1 |
| Category image | JPG, PNG, WebP | 5 MB | 1 |
| Product images | JPG, PNG, WebP | 5 MB each | 8, with alt text and an order |
| Admin file upload | JPG, PNG, WebP, GIF, PDF | 10 MB | — |

- The real file type is checked from its contents, so a renamed non-image is refused.
- Files get random names; the original file name is never used.
- Replacing or deleting an image, or deleting its product, brand or category, deletes the file from storage.

## Admin panel (Built)

Each page and action appears only when the admin has the permission for it. The panel has light and dark themes, works on mobile, and confirms every action with a message.

| Page | What staff can do |
| --- | --- |
| Dashboard | Revenue, orders, average order, items sold and cash collected for today, 7 days and 30 days; open orders by status; revenue per day for 30 days (chart or table); best sellers; low stock; user and admin counts; their own permissions |
| Store settings | Delivery charges; the store details printed on invoices |
| Coupons | Create percentage (with optional cap) or fixed-amount codes with a minimum order, start and end dates, total and per-customer limits; switch on or off; see how often each was used. Used coupons can't be deleted or change code |
| Stock history | Every stock change with reason, order number, who made it and the stock after; search by SKU, product or order; filter by reason and dates. The product editor shows each product's recent changes |
| Products | Search by title, slug or SKU; filter by status, category, brand; activate, deactivate, feature, delete |
| Product editor | Edit details, key features, the variants table, status, featured, brand, category; upload, reorder, caption and delete images |
| Categories | Browse the tree; create, edit, move, add subcategories, set an image, delete |
| Brands | Search; create, edit, set a logo, delete |
| Users | Search, filter by status; suspend, activate, remove avatar, delete |
| Admins | Create admin or support accounts; suspend, change role, delete |
| Settings | View account details; change password |

A sample brand (Optimum Nutrition), category (Whey Protein) and product with 10 variants can be loaded with `yarn seed:catalog` in `gym-ecom-api`.

## Cart (Built)

Design and API: [cart.md](cart.md).

The cart holds variants, not products, and is checked against the live catalog every time it is read, so it never shows a stale price.

- A logged-in customer's cart is stored on the server and follows them across devices.
- Guests can add to the cart. A guest's cart is kept in the browser's local storage until they log in or sign up, then merged into their account cart and cleared from the browser.
- Placing an order empties the cart.
- Each line is one variant and a quantity. Adding the same variant again increases the quantity.
- At most 10 of one variant per line, and at most 50 lines per cart.
- Only active variants of active products that are in stock can be added.
- When the cart is read, each line shows the current price, and flags anything that changed: a price change, a variant now out of stock or inactive, or a product removed. Flagged lines block checkout until the customer removes or fixes them.
- The cart shows the item subtotal. Delivery charge and discounts are added at checkout.

## Orders and stock (Built: cash on delivery)

An order is a permanent record of what was bought and at what price. Placing an order takes the stock immediately, so two customers can never buy the last unit.

**Placing an order**

- A guest identifies themselves at checkout by phone. If the phone is registered, they enter their password and are logged in; if not, they enter a name and password and an account is created. Their browser cart is then merged into the account cart (see [cart.md](cart.md#guest-checkout)).
- Checkout re-checks every cart line against the live catalog: price, stock, and active status. Any change stops the checkout and shows what changed.
- Stock is taken from each variant in the same step, and only if enough is left. If any line fails, nothing is taken.
- Each line stores a snapshot: product title, SKU, weight, flavour, main image, unit price, quantity and line total. Later catalog edits or deletions don't change past orders.
- The order stores the delivery address, phone, delivery charge, discount, item subtotal and grand total.
- Each order gets a readable number, for example `GE-2026-000123`.
- Once the order is placed, the customer's cart is emptied.

**Order status** — the order status and the payment status are tracked separately.

| Order status | Meaning | Set by |
| --- | --- | --- |
| Pending | Placed, not yet checked by staff | System |
| Confirmed | Staff confirmed it, usually by phone for cash on delivery | Staff |
| Processing | Being packed | Staff |
| Shipped | Handed to the courier; tracking number recorded | Staff |
| Delivered | Received by the customer | Staff |
| Cancelled | Stopped before shipping; stock is returned | Customer (while pending) or staff |
| Returned | Sent back after delivery; staff choose whether stock is returned | Staff |

Payment status is one of: unpaid, paid, refunded.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Pending
    Pending --> Confirmed
    Confirmed --> Processing
    Processing --> Shipped
    Shipped --> Delivered
    Pending --> Cancelled: customer or staff
    Confirmed --> Cancelled: staff
    Processing --> Cancelled: staff
    Delivered --> Returned: staff
    Cancelled --> [*]
    Returned --> [*]
    Delivered --> [*]
```

Staff move an order left to right. Cancelling is possible up to processing; once shipped, the order can only be delivered and then returned.

**Rules**

- A customer can cancel their own order only while it is pending.
- Cancelling returns the stock. Unpaid online orders are cancelled automatically after a time limit (proposed: 30 minutes) to release their stock.
- Every status change records who made it and when, with an optional note. Staff see this history on the order page.

**Customer:** see their order list and order details, cancel a pending order.

**Staff:** list orders with search (order number, phone, name) and filters (status, payment status, payment method, date range); view an order; change its status; add notes; record the tracking number. Permissions: `orders:read`, `orders:update`.

## Coupons (Built)

- Customers type a code at checkout and see the discount before placing the order. It is checked again when the order is placed.
- A coupon takes a percentage (optionally capped in taka) or a fixed amount off the item subtotal, never off delivery, and never more than the subtotal.
- Rules: minimum order, start and end dates (Dhaka days), uses across all customers, uses per customer (default once).
- The reason a code can't be used is shown: not valid, not started, expired, fully used, minimum not met, already used.
- The order keeps a copy of the coupon. Cancelling the order gives the use back; a returned order keeps it.
- Free delivery is judged on the subtotal after the discount.

## Invoices (Built)

- Every order has a PDF invoice: store details, order number and date, status, payment, who it's billed to and where it goes, the items with unit prices, subtotal, delivery, discount (with the coupon code) and total. An unpaid cash on delivery order says "Total to pay on delivery"; a paid one is marked PAID. Cancelled and returned orders carry a large stamp.
- Customers download the invoice of their own orders from the order page. Staff open the invoice or the packing slip from the order page in the admin panel, ready to print.
- The packing slip lists the delivery address and courier note, each item with SKU, quantity and a tick box, and what the courier collects. It shows no prices per line.
- Staff set the store name, address, phone, email and a note printed under the totals (for example the return policy) in Store settings.
- PDFs use the built-in PDF fonts, which cover English text only: taka is written "Tk", and Bangla text in an address would not print correctly.

## Payments (Planned, v1)

Version 1 offers cash on delivery first, then SSLCOMMERZ for online payment. An order is marked paid only after the API confirms it with the payment provider, never from the customer's browser alone.

**Cash on delivery (Built)**

- The order is placed as pending and unpaid. Staff confirm it, usually by phone.
- Staff mark it paid when the courier collects the cash, normally at delivery.

**SSLCOMMERZ (build second)** — one integration covering cards, bKash, Nagad, Rocket and internet banking.

1. The customer places the order; it is created as pending and unpaid, and its stock is taken.
2. The API opens a payment session with SSLCOMMERZ and sends the customer to its payment page.
3. SSLCOMMERZ notifies the API directly when the payment completes.
4. The API confirms the payment with SSLCOMMERZ's validation service, checks the amount and transaction ID match the order, and marks it paid. A repeated notice for the same payment changes nothing.
5. The customer returns to the store's success, failure or cancelled page, which only displays the result.
6. A failed or abandoned payment leaves the order unpaid; it is cancelled after the time limit and its stock returned.

**Payment records**

- Every attempt is stored: order, method, amount, provider transaction ID, status, and the provider's full response, so disputes can be checked.
- Refunds are done by staff in the SSLCOMMERZ merchant panel in v1, then recorded on the order with amount, date and note.
- The SSLCOMMERZ store ID and password are server settings, with a sandbox mode for testing.

## Addresses, delivery and notifications (Addresses and delivery built; notifications planned)

**Built:** customers keep up to 10 saved addresses with an optional label (Home, Office) and one default, managed in their account or saved from checkout. At checkout they pick a saved address or type a new one. Delivery rates are set by staff in the admin panel's Store settings (permissions `settings:read`, `settings:update`); the server's environment only supplies the defaults until the first save. If the rates change while a customer is checking out, the order is refused with the new total rather than charged a different amount.

**Addresses**

- A customer can save several addresses and mark one as the default.
- Each address has: recipient name, phone, division, district, area or thana, street address, and an optional note for the courier.
- The order copies the address at checkout, so editing a saved address later doesn't change past orders.

**Delivery charges**

- Two flat rates set by staff: inside Dhaka and outside Dhaka. The rate is chosen from the address's district.
- An optional free-delivery threshold: orders above a set subtotal ship free.
- The charge is calculated by the API at checkout and stored on the order.

**Notifications**

- SMS to the order phone when an order is placed, confirmed, shipped (with the tracking number) and cancelled.
- Email with the same messages when the customer has an email address.
- A failed message is logged and never blocks the order.

## Later phases (Planned)

These follow once customers can order and pay. Phase 2 is ordered by value to the business; phase 3 builds trust specific to supplements.

| Phase | Feature | Requirement summary |
| --- | --- | --- |
| 2 | Courier integration | Book parcels and read tracking from Pathao, Steadfast or RedX |
| 3 | Reviews and ratings | Only from customers whose order was delivered; shown after staff approve them |
| 3 | Wishlist | Customers save products to buy later |
| 3 | Back-in-stock alerts | Customers ask to be told by SMS when an out-of-stock variant returns |
| 3 | Batch and expiry dates | Stock tracked per batch so the oldest sells first and expired stock can't be sold |
| 3 | Related products and bundles | Suggestions on the product page; stacks such as whey + creatine at a combined price |
| 3 | Content pages and banners | Staff edit homepage banners and pages such as About, FAQ and the return policy |

## Non-functional requirements

| Area | Requirement | Status |
| --- | --- | --- |
| Validation | Every request is checked against a schema; errors name the field and reason | Built |
| Data integrity | Unique SKUs, slugs, phones and emails are enforced by the database. Records in use can't be deleted | Built |
| Passwords and tokens | Passwords are hashed. Refresh tokens are single-use; reusing one ends every session | Built |
| File safety | File type is checked from contents; size limits per upload type | Built |
| Money | All amounts are whole taka, calculated by the API, never trusted from the browser | Built for prices; applies to orders |
| Stock | Stock changes in one step that checks availability, so it never goes below zero | Planned |
| Payment safety | Payment confirmed with the provider; repeated notices are ignored | Planned |
| Rate limits | Login, registration, checkout and payment endpoints are limited per IP and per account | Planned |
| Audit | Staff actions on orders, refunds and stock are logged with who and when | Planned |
| SEO | Readable slugs (built); page title and description fields per product and category; sitemap | Partly built |
| Performance | Product lists are paginated and indexed for their filters | Built |

## Open questions

These need a decision before the orders phase starts. The proposed default is used if nothing else is decided.

- [x] Guest checkout: guests shop with a browser cart and, at checkout, log in or sign up by phone (decided).
- [ ] Cash on delivery advance: should customers outside Dhaka pay the delivery charge online first? Proposed: no in v1.
- [ ] Delivery rates: what are the inside-Dhaka and outside-Dhaka charges, and is there a free-delivery threshold?
- [x] Maximum quantity per cart line: 10 (decided for the cart).
- [ ] Unpaid online order time limit. Proposed: 30 minutes.
- [ ] Returns policy: within how many days, and for which reasons (damaged, wrong item, sealed only)?
- [ ] SMS provider for notifications.
- [ ] Order number format. Proposed: `GE-<year>-<6 digits>`.
