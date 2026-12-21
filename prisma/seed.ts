import "dotenv/config";
import { seedMarketplace } from "./seed-marketplace";
import { seedTrade } from "./seed-trade";
import { db } from "../src/lib/db";
import { register } from "../src/modules/auth/service";
import { hashPassword } from "../src/modules/auth/password";
import { email, name, password } from "../src/modules/auth/validation";
import { updateProfile } from "../src/modules/users/service";
import { saveAddress } from "../src/modules/addresses/service";
import type { PublicRole } from "../src/modules/auth/roles";
import { safeError } from "../src/lib/errors";

const demoPassword = "GramSupply-Local-2026!";
const demoUsers = [
  {
    name: "Anita Patil",
    email: "shopkeeper@example.test",
    phone: "9876501001",
    role: "SHOPKEEPER",
  },
  {
    name: "Ravi Deshmukh",
    email: "wholesaler@example.test",
    phone: "9876501002",
    role: "WHOLESALER",
  },
  {
    name: "Meera Shinde",
    email: "delivery@example.test",
    phone: "9876501003",
    role: "DELIVERY_PERSON",
  },
] as const satisfies readonly {
  name: string;
  email: string;
  phone: string;
  role: PublicRole;
}[];

function localDatabase() {
  const allowed = new Set(["localhost", "127.0.0.1", "[::1]"]);
  return [process.env.DATABASE_URL, process.env.DIRECT_URL].every(
    (value) => value && allowed.has(new URL(value).hostname),
  );
}

async function createAdmin(admin: {
  name?: string;
  email?: string;
  password?: string;
}) {
  const adminEmail = email.parse(admin.email);
  const existing = await db.user.findUnique({
    where: { email: adminEmail },
    select: { role: true },
  });
  if (existing && existing.role !== "ADMIN")
    throw new Error("The configured email belongs to another role.");
  if (existing) return;
  await db.user.create({
    data: {
      name: name.parse(admin.name),
      email: adminEmail,
      passwordHash: await hashPassword(password.parse(admin.password)),
      role: "ADMIN",
    },
  });
}

async function seed() {
  const mode = process.env.SEED_MODE;
  if (mode === "admin") {
    if (
      !process.env.ADMIN_NAME ||
      !process.env.ADMIN_EMAIL ||
      !process.env.ADMIN_PASSWORD
    )
      throw new Error("Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD.");
    await createAdmin({
      name: process.env.ADMIN_NAME,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    });
    return;
  }
  if (
    mode !== "development" ||
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL ||
    !localDatabase()
  ) {
    throw new Error(
      "Development seeding requires SEED_MODE=development and loopback database URLs.",
    );
  }
  for (const input of demoUsers) {
    const existing = await db.user.findUnique({
      where: { email: input.email },
      select: { id: true, role: true },
    });
    if (existing && existing.role !== input.role)
      throw new Error("A demo email belongs to another role.");
    const user =
      existing ??
      (await register({
        ...input,
        password: demoPassword,
        confirmPassword: demoPassword,
        terms: true,
      }));
    const profile = { name: input.name, phone: input.phone };
    const additions = {
      SHOPKEEPER: {
        shopName: "Patil Kirana",
        businessDescription: "Village grocery shop",
        preferredSearchRadiusKm: "20",
      },
      WHOLESALER: {
        businessName: "Deshmukh Wholesale",
        businessDescription: "Staples and packaged foods",
        gstNumber: "",
      },
      DELIVERY_PERSON: {
        vehicleType: "MOTORCYCLE",
        vehicleNumber: "MH12AB1234",
        drivingLicenseNumber: "",
        removeLicense: false,
      },
    };
    await updateProfile(user, { ...profile, ...additions[input.role] });
    if (
      input.role !== "WHOLESALER" &&
      !(await db.address.findFirst({ where: { userId: user.id } }))
    ) {
      await saveAddress(user, {
        label: input.role === "SHOPKEEPER" ? "Shop" : "Home",
        contactName: input.name,
        contactPhone: input.phone,
        addressLine1: "12 Market Road",
        addressLine2: "",
        village: "Pimpalgaon",
        landmark: "Near the village hall",
        city: "",
        district: "Pune",
        state: "Maharashtra",
        postalCode: "412201",
        latitude: "",
        longitude: "",
      });
    }
  }
  await createAdmin({
    name: "Development Administrator",
    email: "admin@example.test",
    password: demoPassword,
  });
  await seedTrade();
  await seedMarketplace(
    process.env.SEED_LOCAL_MARKET_DEMO === "true" ? demoPassword : undefined,
  );
  if (process.env.SEED_DELIVERY_DEMO === "true") {
    const { seedDelivery } = await import("./seed-delivery");
    await seedDelivery();
  }
  if (process.env.SEED_CHECKOUT_DEMO === "true") {
    const { seedCheckout } = await import("./seed-checkout");
    await seedCheckout();
  }
}

seed()
  .then(() => console.log("Seed completed."))
  .catch((error) => {
    console.error(
      error instanceof Error && error.constructor === Error
        ? error.message
        : safeError(error).message,
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
