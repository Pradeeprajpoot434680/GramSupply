import Link from "next/link";
import { Heart, ShoppingCart } from "lucide-react";
import { dashboardUser } from "@/lib/authorization";
import type { Query } from "@/lib/trade";
import { validateCart } from "@/modules/cart/service";
import { savedListings } from "@/modules/wishlist/service";
import {
  Cta,
  Empty,
  Heading,
  packageText,
  PageLinks,
  rupees,
  TradeImage,
} from "@/components/seller/common";
import { MarketButton, Purchase } from "./controls";

const base = "/shopkeeper";
export async function CartPage() {
  const user = await dashboardUser("SHOPKEEPER");
  const cart = await validateCart(user);
  if (!cart.groups.length)
    return (
      <div className="market-page">
        <Heading title="Shopping cart" />
        <section className="panel market-empty">
          <ShoppingCart size={34} />
          <h2>Your cart is empty.</h2>
          <div className="actions">
            <Cta href={`${base}/stores`}>Browse nearby stores</Cta>
            <Cta href={`${base}/products`} outline>
              Explore products
            </Cta>
            <Cta href={`${base}/wishlist`} outline>
              View wishlist
            </Cta>
          </div>
        </section>
      </div>
    );
  return (
    <div className="market-page">
      <Heading
        title="Shopping cart"
        description={`${cart.count} packages from ${cart.groups.length} ${cart.groups.length === 1 ? "store" : "stores"}`}
      >
        <MarketButton
          op="clear"
          confirm="Clear all items from your cart?"
          quiet
        >
          Clear cart
        </MarketButton>
      </Heading>
      <div className="market-cart-layout">
        <div className="page-stack">
          {cart.groups.map((group) => (
            <section
              className="panel page-stack market-cart-group"
              key={group.store.id}
            >
              <div className="panel-heading">
                <h2>{group.store.name}</h2>
                <MarketButton
                  op="remove-store"
                  id={group.store.id}
                  confirm={`Remove all items from ${group.store.name}?`}
                  quiet
                >
                  Remove store items
                </MarketButton>
              </div>
              <p>
                Minimum store order {rupees(group.store.minimumOrderAmount)} in
                products
              </p>
              {group.minimumRemaining.gt(0) && (
                <p className="market-warning">
                  Add {rupees(group.minimumRemaining)} more in eligible products
                  from this store.
                </p>
              )}
              {group.ready && (
                <p className="market-ready">
                  Minimum met and all items currently available.
                </p>
              )}
              {group.items.map((item) => {
                const listing = item.listing;
                const out =
                  listing.status !== "ACTIVE" ||
                  listing.store.status !== "ACTIVE";
                const max = Math.min(
                  listing.sellableStock,
                  listing.maximumOrderQuantity ?? listing.sellableStock,
                );
                return (
                  <article className="market-cart-item" key={item.id}>
                    <TradeImage
                      url={
                        item.issues.length
                          ? undefined
                          : listing.product.images[0]?.imageUrl
                      }
                      alt=""
                    />
                    <div className="page-stack">
                      <h3>
                        <Link href={`${base}/products/${listing.id}`}>
                          {listing.product.name}
                        </Link>
                      </h3>
                      <p>
                        {packageText(listing.product)} · {item.quantity}{" "}
                        packages in cart
                      </p>
                      <p>
                        {rupees(listing.sellingPrice)} wholesale +{" "}
                        {rupees(listing.deliveryCost)} delivery per package
                      </p>
                      {item.priceChanged && (
                        <p className="market-warning">
                          Price changed from {rupees(item.priceAtAddition)} to{" "}
                          {rupees(listing.sellingPrice)}.
                        </p>
                      )}
                      {item.deliveryChanged && (
                        <p className="market-warning">
                          Delivery charge changed from{" "}
                          {rupees(item.deliveryCostAtAddition)} to{" "}
                          {rupees(listing.deliveryCost)}.
                        </p>
                      )}
                      {!!item.issues.length && (
                        <ul className="market-warning">
                          {item.issues.map((issue) => (
                            <li key={issue}>{issue}</li>
                          ))}
                        </ul>
                      )}
                      {!out && max >= listing.minimumOrderQuantity && (
                        <Purchase
                          id={listing.id}
                          itemId={item.id}
                          current={item.quantity}
                          min={listing.minimumOrderQuantity}
                          max={max}
                          price={listing.sellingPrice.toFixed(2)}
                          delivery={listing.deliveryCost.toFixed(2)}
                          key={`${item.id}-${item.quantity}-${max}`}
                        />
                      )}
                      <div className="actions">
                        <MarketButton op="remove" id={item.id} quiet>
                          Remove
                        </MarketButton>
                        <MarketButton op="to-wishlist" id={item.id} quiet>
                          Move to wishlist
                        </MarketButton>
                        {!!item.issues.length && (
                          <Link
                            href={`${base}/products?equivalent=${listing.productId}&sort=total`}
                          >
                            Find other sellers
                          </Link>
                        )}
                      </div>
                    </div>
                    <dl className="market-price-list">
                      <div>
                        <dt>Products</dt>
                        <dd>{rupees(item.pricing.products)}</dd>
                      </div>
                      <div>
                        <dt>Delivery</dt>
                        <dd>{rupees(item.pricing.shipping)}</dd>
                      </div>
                      <div>
                        <dt>Item total</dt>
                        <dd>{rupees(item.pricing.total)}</dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
              <dl className="market-price-list">
                <div>
                  <dt>Store product subtotal</dt>
                  <dd>{rupees(group.pricing.products)}</dd>
                </div>
                <div>
                  <dt>Store delivery estimate</dt>
                  <dd>{rupees(group.pricing.shipping)}</dd>
                </div>
                <div>
                  <dt>Store estimated total</dt>
                  <dd>{rupees(group.pricing.total)}</dd>
                </div>
              </dl>
              <Cta href={`${base}/stores/${group.store.slug}`} outline>
                Continue shopping from store
              </Cta>
            </section>
          ))}
        </div>
        <aside
          id="price-details"
          className="panel page-stack market-cart-summary"
        >
          <h2>Price details</h2>
          <dl className="market-price-list">
            <div>
              <dt>Product subtotal</dt>
              <dd>{rupees(cart.pricing.products)}</dd>
            </div>
            <div>
              <dt>Delivery estimate</dt>
              <dd>{rupees(cart.pricing.shipping)}</dd>
            </div>
            <div>
              <dt>Estimated total</dt>
              <dd>{rupees(cart.pricing.total)}</dd>
            </div>
          </dl>
          {!cart.ready && (
            <p className="market-warning">
              Review availability and store minimums. Estimates include the
              items currently shown in your cart.
            </p>
          )}
          {cart.count > 0 && (
            <Link href="/shopkeeper/checkout" className="button button-primary">
              Checkout
            </Link>
          )}
        </aside>
      </div>
      <div className="market-cart-bottom">
        <strong>{rupees(cart.pricing.total)} estimated</strong>
        <a className="button button-outline" href="#price-details">
          Review cart
        </a>
      </div>
    </div>
  );
}
export async function WishlistPage({ query }: { query: Query }) {
  const user = await dashboardUser("SHOPKEEPER");
  const { items, pagination } = await savedListings(user, query);
  return (
    <div className="market-page">
      <Heading
        title="Wishlist"
        description="Save products from the wholesalers you shop with."
      />
      {!items.length && (
        <Empty>
          Your wishlist is empty.{" "}
          <Link href={`${base}/products`}>Explore products</Link>.
        </Empty>
      )}
      <div className="market-store-grid">
        {items.map((item) => {
          const listing = item.storeProduct;
          return (
            <article className="panel market-product-card" key={item.id}>
              <TradeImage
                url={
                  item.issues.length
                    ? undefined
                    : listing.product.images[0]?.imageUrl
                }
                alt=""
                variant="cover"
              />
              <div className="market-card-body">
                <h3>
                  <Link href={`${base}/products/${listing.id}`}>
                    {listing.product.name}
                  </Link>
                </h3>
                <p>
                  {packageText(listing.product)} · {listing.store.name}
                </p>
                <p>
                  <strong>{rupees(listing.sellingPrice)}</strong> wholesale +{" "}
                  {rupees(listing.deliveryCost)} delivery per package
                </p>
                {!!item.issues.length && (
                  <ul className="market-warning">
                    {item.issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                )}
                <div className="actions">
                  {!item.issues.length && (
                    <MarketButton op="to-cart" id={item.id}>
                      <ShoppingCart size={17} /> Move to cart
                    </MarketButton>
                  )}
                  <MarketButton op="unsave" id={item.id} quiet>
                    <Heart size={17} /> Remove
                  </MarketButton>
                </div>
                <Link
                  href={`${base}/products?equivalent=${listing.productId}&sort=total`}
                >
                  Compare nearby sellers
                </Link>
              </div>
            </article>
          );
        })}
      </div>
      <PageLinks result={pagination} query={query} />
    </div>
  );
}
