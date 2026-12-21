import { z } from "zod";

export type EnvironmentInput = Record<string, string | undefined>;

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");
const schema = z.object({
  APP_ENV: z.enum(["development", "staging", "production"]),
  NEXTAUTH_URL: z.url({ protocol: /^https?$/ }).optional(),
  AUTH_SECRET: z.string().min(32).optional(),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
  DIRECT_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
  PAYMENT_PROVIDER: z
    .enum(["local", "simulator", "razorpay", "disabled"])
    .default("local"),
  STORAGE_PROVIDER: z.enum(["local", "supabase"]).optional(),
  EMAIL_PROVIDER: z.enum(["smtp", "resend"]).default("smtp"),
  SETTLEMENT_PROVIDER: z.enum(["simulator", "disabled"]).optional(),
  SCHEDULER_PROVIDER: z.enum(["local", "vercel", "external"]).optional(),
  CACHE_PROVIDER: z.enum(["none", "redis", "redis-rest"]).default("none"),
  RATE_LIMIT_PROVIDER: z.literal("postgres").default("postgres"),
  ENABLE_LIVE_PAYMENTS: flag,
  ENABLE_REAL_SETTLEMENTS: flag,
  ENABLE_EMAIL_NOTIFICATIONS: flag,
  CRON_SECRET: z.string().min(32).optional(),
  ERROR_MONITORING_PROVIDER: z.literal("none").default("none"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  LOG_FORMAT: z.enum(["json", "pretty"]).default("json"),
});

export function applicationEnvironment(source: EnvironmentInput = process.env) {
  return z
    .enum(["development", "staging", "production"])
    .parse(
      source.APP_ENV ||
        (source.VERCEL_ENV === "production"
          ? "production"
          : source.VERCEL_ENV === "preview"
            ? "staging"
            : source.NODE_ENV === "production"
              ? "production"
              : "development"),
    );
}

export function providerConfiguration(source: EnvironmentInput = process.env) {
  return schema.parse({
    ...Object.fromEntries(
      Object.entries(source).filter(([, value]) => value !== ""),
    ),
    APP_ENV: applicationEnvironment(source),
  });
}

export function configurationIssues(source: EnvironmentInput = process.env) {
  let config;
  try {
    config = providerConfiguration(source);
  } catch (error) {
    if (error instanceof z.ZodError)
      return error.issues.map(
        (issue) => `Invalid ${issue.path.join(".") || "APP_ENV"}.`,
      );
    throw error;
  }
  const issues: string[] = [];
  const hosted = config.APP_ENV !== "development";
  if (config.CACHE_PROVIDER === "redis") {
    try {
      const url = new URL(source.REDIS_URL ?? "");
      if (
        hosted ||
        url.protocol !== "redis:" ||
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )
        issues.push(
          "Redis TCP caching requires a loopback development REDIS_URL.",
        );
    } catch {
      issues.push("Set a loopback REDIS_URL for Redis TCP caching.");
    }
  }
  if (config.CACHE_PROVIDER === "redis-rest") {
    try {
      const url = new URL(source.REDIS_REST_URL ?? "");
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        issues.push(
          "Set an HTTPS REDIS_REST_URL without embedded credentials.",
        );
    } catch {
      issues.push("Set REDIS_REST_URL for Redis REST caching.");
    }
    if (!source.REDIS_REST_TOKEN?.trim())
      issues.push("Set REDIS_REST_TOKEN for Redis REST caching.");
  }

  if (source.VERCEL && !hosted)
    issues.push("Vercel cannot run the development application environment.");
  const require = (...keys: string[]) => {
    for (const key of keys)
      if (!source[key]?.trim()) issues.push(`Set ${key}.`);
  };
  require("AUTH_SECRET", "DATABASE_URL", "DIRECT_URL");
  if (hosted) {
    require("NEXTAUTH_URL", "STORAGE_PROVIDER", "SCHEDULER_PROVIDER");
    if (!config.NEXTAUTH_URL?.startsWith("https://"))
      issues.push("Hosted NEXTAUTH_URL must use HTTPS.");
    if (!["razorpay", "disabled"].includes(config.PAYMENT_PROVIDER))
      issues.push(
        "Hosted payments require Razorpay or disabled online payments.",
      );
    if (config.STORAGE_PROVIDER !== "supabase")
      issues.push("Hosted storage requires Supabase.");
    if (config.SETTLEMENT_PROVIDER === "simulator")
      issues.push("Settlement simulation requires APP_ENV=development.");
    if (config.SCHEDULER_PROVIDER === "local")
      issues.push("Hosted jobs require vercel or external scheduling.");
    if (config.AUTH_SECRET && new Set(config.AUTH_SECRET).size < 10)
      issues.push("Use a randomly generated AUTH_SECRET.");
    if (
      [config.DATABASE_URL, config.DIRECT_URL].some(
        (url) =>
          url &&
          ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname),
      )
    )
      issues.push("Hosted database URLs must target hosted PostgreSQL.");
  }
  if (config.APP_ENV === "production")
    require("NEXT_PUBLIC_TILE_URL", "NEXT_PUBLIC_TILE_ATTRIBUTION");
  if (source.NEXT_PUBLIC_TILE_URL) {
    if (
      !source.NEXT_PUBLIC_TILE_URL.startsWith("https://") ||
      !["{x}", "{y}", "{z}"].every((segment) =>
        source.NEXT_PUBLIC_TILE_URL!.includes(segment),
      )
    )
      issues.push(
        "NEXT_PUBLIC_TILE_URL must be an HTTPS tile template containing {x}, {y} and {z}.",
      );
  }
  if (config.PAYMENT_PROVIDER === "razorpay") {
    require("RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET");
    if (
      source.RAZORPAY_KEY_ID &&
      !source.RAZORPAY_KEY_ID.startsWith("rzp_test_")
    )
      issues.push(
        "Only Razorpay test credentials are permitted by repository policy.",
      );
  }
  if (config.ENABLE_LIVE_PAYMENTS)
    issues.push("Live payments require an explicitly approved policy change.");
  if (config.ENABLE_REAL_SETTLEMENTS)
    issues.push(
      "Real settlements require an approved marketplace payout arrangement.",
    );
  if (config.STORAGE_PROVIDER === "supabase") {
    require("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_TRADE_BUCKET");
    if (
      source.SUPABASE_URL &&
      !z.url({ protocol: /^https$/ }).safeParse(source.SUPABASE_URL).success
    )
      issues.push("SUPABASE_URL must be HTTPS.");
  }
  if (config.STORAGE_PROVIDER === "local")
    require("LOCAL_STORAGE_ACCESS_KEY", "LOCAL_STORAGE_SECRET_KEY");
  if (config.EMAIL_PROVIDER === "resend") require("RESEND_API_KEY");
  else {
    require("SMTP_HOST");
    if (hosted) require("SMTP_USER", "SMTP_PASSWORD");
    if (Boolean(source.SMTP_USER) !== Boolean(source.SMTP_PASSWORD))
      issues.push("Configure SMTP_USER and SMTP_PASSWORD together.");
  }
  if (!source.EMAIL_FROM && !source.SMTP_FROM) issues.push("Set EMAIL_FROM.");
  if (
    config.SCHEDULER_PROVIDER === "vercel" ||
    config.SCHEDULER_PROVIDER === "external"
  )
    require("CRON_SECRET");
  if (Boolean(source.GOOGLE_CLIENT_ID) !== Boolean(source.GOOGLE_CLIENT_SECRET))
    issues.push("Configure both Google OAuth credentials together.");
  return issues;
}

export const isLocalApplication = () =>
  applicationEnvironment() === "development" && !process.env.VERCEL;
export function paymentProvider(source: EnvironmentInput = process.env) {
  const provider = providerConfiguration(source).PAYMENT_PROVIDER;
  return provider === "local" ? "simulator" : provider;
}

export function razorpayCheckoutEnabled(
  source: EnvironmentInput = process.env,
) {
  return (
    applicationEnvironment(source) !== "production" &&
    paymentProvider(source) === "razorpay" &&
    source.RAZORPAY_KEY_ID?.startsWith("rzp_test_") === true &&
    Boolean(source.RAZORPAY_KEY_SECRET)
  );
}
export const paymentSimulation = () =>
  isLocalApplication() && paymentProvider() === "simulator";
export const settlementSimulation = () =>
  isLocalApplication() &&
  providerConfiguration().SETTLEMENT_PROVIDER !== "disabled";
