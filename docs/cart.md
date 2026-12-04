# Cart — design

Status: implemented on the `cart` branch. Requirements: [REQUIREMENTS.md](REQUIREMENTS.md#cart-planned-v1).

The cart holds **variants**, not products: one line per variant, with a quantity. It is checked against the live catalog every time it is read, so a customer always sees the current price and availability. Checkout (orders) will refuse a cart that has problems; this doc covers the cart only.

## Decisions

| Topic | Decision |
| --- | --- |
| Who has a server cart | Logged-in customers only. One cart per customer, created on the first add |
| Guest cart | Guests can add to the cart too. Their cart lives in the browser's local storage until they log in or sign up, then is sent to `POST /api/cart/merge` and cleared from the browser |
| After an order | Placing an order empties the server cart |
| Line key | The variant id. A variant appears at most once; adding it again increases the quantity |
| Quantity per line | 1 to **10** (`MAX_QUANTITY_PER_LINE`) |
| Lines per cart | At most **50** (`MAX_CART_LINES`) |
| Stock counts | Never revealed. Asking for more than is in stock is refused with "Not enough stock", without the number |
| Price shown | Always the variant's current price |
| Price changes | The cart remembers the price the customer last saw. If the current price differs, the line is flagged until the customer accepts the new prices |
| Removed products | Lines stay, flagged `unavailable`, and still show the title and options saved when added |
| Deleting a customer | Deletes their cart |
| Admin panel | No cart screens in v1 |

## Guest checkout

A guest shops with a browser cart and only identifies themselves at checkout, by phone:

1. The guest enters their phone. The storefront calls `POST /api/auth/check-phone { phone }`, which returns `{ exists }`.
2. `exists: true` → the storefront asks for the password and calls `POST /api/auth/login { phone, password }`.
3. `exists: false` → the storefront asks for a name and password and calls `POST /api/auth/register { name, phone, password }`.
4. With the new tokens it calls `POST /api/cart/merge` with the browser cart, then clears the browser cart.
5. Checkout continues with the server cart. Placing the order empties it.

`check-phone` reveals only whether a phone is registered, and it is rate limited together with login and register (20 requests per 15 minutes per IP).

## Data model

Collection `carts`, one document per customer.

```js
Cart {
  user: ObjectId (unique)
  items: [{
    product: ObjectId        // for fast lookup
    variant: ObjectId        // the line key
    quantity: Number         // 1..10
    // Snapshot from the last time the customer added, changed or accepted this line.
    // Used to show removed products and to detect price changes.
    title, slug, image, sku, weight, flavour
    price: Number            // the price the customer last saw
    addedAt: Date
  }]
  createdAt, updatedAt
}
```

The cart never stores stock, totals or availability: those are worked out from the catalog on every read.

## Line status

Every line in a response has a `status`. Only `ok` lines are ready for checkout.

| Status | When | What the customer does |
| --- | --- | --- |
| `ok` | Product and variant active, enough stock, price unchanged | Nothing |
| `price_changed` | The current price differs from the price last seen. `previousPrice` is included | Accept the new prices (`POST /cart/accept-prices`) or remove the line |
| `insufficient_stock` | In stock, but not enough for this quantity | Lower the quantity |
| `out_of_stock` | Stock is 0 | Remove the line, or wait |
| `unavailable` | Product or variant deleted or made inactive | Remove the line |

When several apply, the first in this order wins: `unavailable`, `out_of_stock`, `insufficient_stock`, `price_changed`.

## Response shape

Every cart endpoint returns `{ cart }`:

```json
{
  "items": [
    {
      "variantId": "…",
      "productId": "…",
      "title": "Optimum Nutrition Gold Standard 100% Whey Protein",
      "slug": "on-gold-standard-100-whey",
      "image": "https://…/main.webp",
      "sku": "ON-GSW-5LB-DRC",
      "weight": "5lb",
      "flavour": "Double Rich Chocolate",
      "unitPrice": 21990,
      "compareAtPrice": 23500,
      "quantity": 2,
      "lineTotal": 43980,
      "status": "ok",
      "previousPrice": null
    }
  ],
  "itemCount": 2,
  "subtotal": 43980,
  "hasIssues": false,
  "updatedAt": "2026-12-05T10:00:00.000Z"
}
```

- `unitPrice` and `compareAtPrice` are the live values. For an `unavailable` line, `unitPrice` is the saved price, and `lineTotal` is 0.
- `itemCount` = the sum of quantities over all lines.
- `subtotal` = the sum of `lineTotal` over `ok` and `price_changed` lines, at current prices. Delivery and discounts are added at checkout.
- `hasIssues` = any line is not `ok`. Checkout will be refused while it is true.
- A customer without a cart gets an empty one: `items: []`, totals 0, `updatedAt: null`.

## Endpoints

All at `/api/cart`, customer access token required (`Authorization: Bearer …`), except `POST /preview`.

| Method & path | Body | Result |
| --- | --- | --- |
| `GET /` | — | The cart |
| `POST /items` | `{ variantId, quantity? = 1 }` | Adds the variant, or increases its quantity |
| `PATCH /items/:variantId` | `{ quantity }` | Sets the line's quantity (1-10) |
| `DELETE /items/:variantId` | — | Removes the line |
| `DELETE /` | — | Empties the cart |
| `POST /accept-prices` | — | Sets every line's remembered price to the current price, clearing `price_changed` |
| `POST /merge` | `{ items: [{ variantId, quantity }] }` (up to 50) | Adds the guest cart's lines. Returns `{ cart, skipped }` |
| `POST /preview` (no login) | `{ items: [{ variantId, quantity, price? }] }` (up to 50) | Checks a guest's browser cart without storing it. `price` is what the guest saw when adding, used only for `price_changed`. Lines whose product is gone have `title: null`; the storefront shows what it saved |

### Rules on add and quantity change

- The product and variant must be active (404 `Product not available` otherwise).
- The variant must be in stock (409 `Out of stock`), and the new quantity must not exceed its stock (409 `Not enough stock`).
- The new quantity must be 10 or less (400). A new line is refused when the cart already has 50 lines (400).
- Adding or changing a line refreshes its snapshot, so its remembered price becomes the current price.
- Lowering a quantity, or removing a line, is always allowed, even for an unavailable product.

### Merge

Merging never fails because of one bad line. For each guest line:

- Unknown, inactive or out-of-stock variants are skipped, with a reason (`unavailable` or `out_of_stock`).
- Quantities are added to any existing line, then capped at 10 and at the available stock. A capped line is merged and listed in `skipped` with reason `quantity_reduced`.
- Lines beyond the 50-line limit are skipped with reason `cart_full`.
- Duplicate variants in the request are combined first.

The response is `{ cart, skipped: [{ variantId, reason }] }`. The storefront clears its browser cart after a successful merge.

## Concurrency

Every change loads the cart, applies it, and saves with Mongoose optimistic concurrency (a version check). If another request changed the cart in between, the change is retried after a short random pause, up to 5 times, so several quick taps on "add" all count.

## Later

- Checkout (orders) will re-run the same checks, take the stock, and empty the cart once the order is placed.
- Saved-for-later and cart reminders are not planned for v1.
