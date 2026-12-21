# Routes and API

| Area             | Routes                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------- |
| Public           | `/`, `/about`, `/how-it-works`, `/contact`, `/privacy`, `/terms`, `/login`, `/register` |
| Shopkeeper       | `/shopkeeper`, `/shopkeeper/profile`, `/shopkeeper/addresses`, `/shopkeeper/settings`   |
| Wholesaler       | `/wholesaler`, `/wholesaler/onboarding`, `/wholesaler/profile`, `/wholesaler/settings`  |
| Delivery partner | `/delivery`, `/delivery/onboarding`, `/delivery/profile`, `/delivery/settings`          |
| Administrator    | `/admin`, `/admin/profile`, `/admin/settings`                                           |
| Session redirect | `/account`                                                                              |

Registration accepts the optional `role` query parameter when it matches a public role. Delivery address management is embedded in the delivery profile and onboarding pages.

## HTTP

Auth.js serves `GET/POST /api/auth/[...nextauth]` using its own protocol. The login form uses the Credentials callback and then visits `/account` for the role redirect. Logout uses the Auth.js sign-out endpoint.

`GET /api/profile` returns the authenticated account and its role-specific profile. The admin role has a null profile extension. Password hashes and driving licence values are excluded.

```json
{
  "success": true,
  "data": { "user": {}, "profile": {} },
  "message": "Profile loaded."
}
```

Unauthenticated calls return 401, suspended or inactive callers receive 403, and unexpected errors return 500. Error responses use the following shape.

```json
{
  "success": false,
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Please sign in to continue."
  }
}
```

## Server actions

| Action                 | Input and result                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `registerAction`       | Name, email, mobile, role, password, confirmation and terms. Redirects to login after creation.     |
| `profileAction`        | Role-specific contact and business or vehicle fields. Uses the same operation for onboarding.       |
| `addressAction`        | Address fields and optional owned address UUID for updates. Creates an address when UUID is absent. |
| `deleteAddressAction`  | Owned UUID to remove.                                                                               |
| `defaultAddressAction` | Owned UUID to select.                                                                               |
| `radiusAction`         | String containing a whole number from 5 to 100. Shopkeeper only.                                    |
| `availabilityAction`   | `OFFLINE` or `AVAILABLE`. Delivery partner only. Online requires eligibility.                       |

Authenticated mutations return `{ message }` on success or `{ error: { code, message, fields? } }` on failure. Registration returns the error object directly when it fails. The Zod schemas define the exact field names. User IDs and ownership come from the authenticated session.

## Phase 2 application routes

- Seller stores `/wholesaler/stores`, `/wholesaler/stores/new`, `/wholesaler/stores/[storeId]` and its `edit`, `products`, `products/new`, `products/import`, `products/[listingId]`, `products/[listingId]/edit`, `inventory` and `inventory/history` subroutes.
- Seller requests and notifications `/wholesaler/product-requests`, `/wholesaler/product-requests/new`, `/wholesaler/product-requests/[requestId]` and `/wholesaler/notifications`.
- Admin `/admin/stores`, `/admin/stores/[storeId]`, `/admin/catalog`, `/admin/catalog/categories`, `/admin/catalog/brands`, `/admin/catalog/products`, `/admin/catalog/products/new`, `/admin/catalog/products/[productId]/edit`, `/admin/catalog/product-requests`, `/admin/catalog/product-requests/[requestId]`, `/admin/delivery-costs`, `/admin/settings`, and `/admin/audit-logs`.

### Phase 2 read API

All paths below use the `/api/trade` prefix.

| Scope                | GET resource paths                                                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wholesaler           | `/stores/mine`, `/stores/:storeId`, `/stores/:storeId/products`, `/stores/:storeId/products/:listingId`, `/stores/:storeId/inventory`, `/stores/:storeId/inventory/:listingId/history`, `/product-requests/mine` |
| Wholesaler and admin | `/catalog/categories`, `/catalog/brands`, `/catalog/products`, `/catalog/products/:productId`                                                                                                                    |
| Admin                | `/admin/stores`, `/admin/stores/:storeId`, `/admin/product-requests`, `/admin/delivery-costs`, `/admin/settings/default-delivery-cost`                                                                           |

List reads return `{ success: true, data: { items, pagination } }` with `page`, `pageSize`, `totalItems` and `totalPages`. Page size defaults to 20 and is capped at 100. Read requests may use `q`, `page`, `pageSize`, `status`, `verification`, `category`, `brand`, `stock` or `sort` according to the resource. The server returns private no-store responses and maps expected errors to 400, 401, 403 or 404. Images use the separate authenticated `GET /api/trade-images/[imageId]` endpoint.

### Phase 2 server actions

`tradeAction` routes explicit operations to role-based services. It covers store creation/edit and status, wholesaler verification, store review, category and brand management, master product management, listing creation/edit/status, stock operations, product requests and review, default and product delivery costs, and notification acknowledgement. Operation-specific input schemas are in the corresponding feature modules.

`importPreviewAction` and `importConfirmAction` accept an owned store ID and bounded CSV data. `selectStoreAction` persists an owned store selection. `uploadTradeImageAction` and `manageTradeImageAction` handle image upload, replacement, removal, and primary-image selection. The CSV template is available at `/wholesaler/stores/template`.

## Phase 3 shopkeeper marketplace

| Pages             | Routes                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Marketplace       | `/shopkeeper`, `/shopkeeper/stores`, `/shopkeeper/stores/[storeSlug]`                                                     |
| Browse and search | `/shopkeeper/products`, `/shopkeeper/products/[listingId]`, `/shopkeeper/categories/[categorySlug]`, `/shopkeeper/search` |
| Shopping lists    | `/shopkeeper/cart`, `/shopkeeper/wishlist`                                                                                |
| Existing account  | `/shopkeeper/profile`, `/shopkeeper/addresses`, `/shopkeeper/settings`                                                    |

Read endpoints use the signed-in shopkeeper's saved location and radius. The `/api/marketplace` prefix supports `GET /location`, `/stores`, `/stores/:slug`, `/stores/:slug/products`, `/products`, `/products/:id`, `/products/:id/alternatives`, `/categories`, `/search` and `/search/suggestions`. Results use the existing private success and pagination contracts. Searches accept bounded `q`, `category`, `brand`, `store`, `pack`, `packages`, `min`, `max`, `distance`, `orderLimit`, `availability`, `sort`, `page` and `pageSize` as applicable. Store lists also accept `open` and `minimum`.

`GET /api/cart` returns groups, validation issues, snapshot-change flags and current Decimal estimates serialized as strings. `GET /api/cart/summary` returns totals and readiness, and `POST /api/cart/validate` recalculates the cart without changing rows. `GET /api/wishlist` returns paginated saved listings and availability.

`marketAction` is the mutation entry point for location selection and pin updates, radius, add and set/increase/decrease quantity, item/store removal, clear, wishlist add/toggle/remove, transactional moves, and recent views. The server derives the user from the session and accepts only the fields relevant to the operation. Browsing never exposes private seller resource endpoints to shopkeepers.

## Phase 4 transaction APIs

Shopkeeper routes include `POST /api/checkout/quote`, `POST /api/checkout/confirm`, checkout detail, status and cancellation, and payment initialization, verification, retry and status under `/api/payments/:checkoutId`. Order listing, detail, cancellation, reorder and receipt download live under `/api/orders`. Seller list, detail and fulfillment transitions live under `/api/wholesaler/orders`. Admin lists and provider reconciliation are under `/api/admin`. See [payment webhooks](PAYMENT_WEBHOOKS.md) and [inventory reservation](INVENTORY_RESERVATION.md) for the signed webhook and authenticated expiry job.

## Phase 5 delivery and finance

Role dashboards use authorized server actions for partner review, document upload, capacity, dispatch, location, handover, issues, settlement and reconciliation. `GET /api/delivery-documents/:id` authorizes private verification images. `POST /api/jobs/delivery` requires the configured delivery job bearer token. `POST /api/dev/settlements/:id/simulate` accepts a simulated outcome in development.

Buyer tracking is also available through `GET /api/orders/:orderId/tracking` and `GET /api/orders/:orderId/delivery-status`. Optional handover photos use `GET /api/delivery-proofs/:id` with stage and ownership checks. Development couriers can exercise the same GPS service through `POST /api/dev/delivery/:deliveryId/simulate-location`.

## Phase 6 operations

Public health endpoints are `GET /api/health` and `GET /api/health/ready`. `GET /api/support-attachments/:id` uses ticket and note authorization before object access. Support and review mutations use role-checked server actions. `POST /api/jobs/reconciliation` uses the delivery job bearer secret. See [jobs](SCHEDULED_JOBS.md).
