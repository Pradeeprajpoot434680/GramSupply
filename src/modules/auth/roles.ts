export const publicRoles = [
  "SHOPKEEPER",
  "WHOLESALER",
  "DELIVERY_PERSON",
] as const;
export type PublicRole = (typeof publicRoles)[number];
export type Role = PublicRole | "ADMIN";

export const roles = {
  SHOPKEEPER: {
    title: "Shopkeeper",
    path: "/shopkeeper",
    description: "Restock your retail shop from nearby wholesalers.",
  },
  WHOLESALER: {
    title: "Wholesaler",
    path: "/wholesaler",
    description: "Sell your stock to more shops in your area.",
  },
  DELIVERY_PERSON: {
    title: "Delivery partner",
    path: "/delivery",
    description: "Deliver wholesale orders to local shops.",
  },
  ADMIN: {
    title: "Administrator",
    path: "/admin",
    description: "Manage marketplace operations.",
  },
} as const;
