export const site = {
  name: process.env.APP_NAME?.trim() || "GramSupply",
  locale: "en-IN",
  timeZone: "Asia/Kolkata",
  currency: "INR",
  radius: { min: 5, max: 100, default: 20 },
} as const;
