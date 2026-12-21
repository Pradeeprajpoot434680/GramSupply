import {
  Apple,
  Boxes,
  CookingPot,
  CupSoda,
  LocateFixed,
  Milk,
  PackageCheck,
  Search,
  ShoppingBasket,
  Sparkles,
  SprayCan,
  Store,
  Truck,
} from "lucide-react";

const categories = [
  ["Grocery and staples", CookingPot],
  ["Snacks and beverages", CupSoda],
  ["Personal care", Sparkles],
  ["Household essentials", ShoppingBasket],
  ["Dairy products", Milk],
  ["Cleaning products", SprayCan],
  ["Packaged foods", Apple],
] as const;

export function Categories() {
  return (
    <ul className="categories">
      {categories.map(([label, Icon]) => (
        <li key={label}>
          <span>
            <Icon size={23} aria-hidden="true" />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}

const steps = [
  [
    "Discover nearby stores",
    "Find wholesale stores within your preferred distance.",
    Search,
  ],
  [
    "Choose products",
    "Select what your shop needs and the quantities you want.",
    Boxes,
  ],
  [
    "Place your order",
    "Review your items and check the total before ordering.",
    PackageCheck,
  ],
  [
    "Receive at your shop",
    "A delivery partner collects the order and brings it to you.",
    Truck,
  ],
] as const;

export function ShoppingSteps() {
  return (
    <ol className="steps">
      {steps.map(([title, text, Icon]) => (
        <li key={title}>
          <span className="icon-tile">
            <Icon aria-hidden="true" />
          </span>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}

export function MarketplaceVisual() {
  return (
    <div
      className="market-visual"
      role="img"
      aria-label="A wholesaler supplies a village shop by way of a local delivery partner"
    >
      <span className="map-pin">
        <LocateFixed size={22} />
      </span>
      <div className="map-road" />
      <div className="map-stop stop-one">
        <span>
          <Boxes />
        </span>
        Wholesaler
      </div>
      <div className="map-stop stop-two">
        <span>
          <Truck />
        </span>
        Delivery partner
      </div>
      <div className="map-stop stop-three">
        <span>
          <Store />
        </span>
        Village shop
      </div>
    </div>
  );
}
