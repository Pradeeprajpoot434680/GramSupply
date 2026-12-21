import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { address, registration } from "./fixtures";

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("isolated PostgreSQL integration", () => {
  const suffix = randomUUID();
  const emails = ["shop", "other", "delivery"].map(
    (role) => `${role}-${suffix}@example.test`,
  );
  const account = (index: number, overrides: Record<string, string> = {}) => ({
    ...registration,
    email: emails[index],
    phone: `9${String(BigInt(`0x${suffix.replaceAll("-", "")}`) % 100000000n).padStart(8, "0")}${index}`,
    ...overrides,
  });
  let db: (typeof import("@/lib/db"))["db"];
  let safeError: (typeof import("@/lib/errors"))["safeError"];
  let authenticate: (typeof import("@/modules/auth/service"))["authenticate"];
  let limitAuth: (typeof import("@/modules/auth/service"))["limitAuth"];
  let register: (typeof import("@/modules/auth/service"))["register"];
  let changeDefault: (typeof import("@/modules/addresses/service"))["changeDefault"];
  let deleteAddress: (typeof import("@/modules/addresses/service"))["deleteAddress"];
  let saveAddress: (typeof import("@/modules/addresses/service"))["saveAddress"];
  let listAddresses: (typeof import("@/modules/addresses/repository"))["listAddresses"];
  let privateProfile: (typeof import("@/modules/users/repository"))["privateProfile"];
  let updateAvailability: (typeof import("@/modules/users/service"))["updateAvailability"];
  let updateProfile: (typeof import("@/modules/users/service"))["updateProfile"];
  let updateRadius: (typeof import("@/modules/users/service"))["updateRadius"];
  let shop: Awaited<ReturnType<typeof register>>;
  let other: Awaited<ReturnType<typeof register>>;
  let delivery: Awaited<ReturnType<typeof register>>;
  let safeDatabase = false;

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (
      url.pathname !== "/gramsupply_test" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      testUrl === process.env.DATABASE_URL ||
      testUrl === process.env.DIRECT_URL
    )
      throw new Error(
        "Use a separate loopback database named gramsupply_test.",
      );
    process.env.DATABASE_URL = testUrl;
    ({ db } = await import("@/lib/db"));
    ({ safeError } = await import("@/lib/errors"));
    ({ authenticate, limitAuth, register } =
      await import("@/modules/auth/service"));
    ({ changeDefault, deleteAddress, saveAddress } =
      await import("@/modules/addresses/service"));
    ({ listAddresses } = await import("@/modules/addresses/repository"));
    ({ privateProfile } = await import("@/modules/users/repository"));
    ({ updateAvailability, updateProfile, updateRadius } =
      await import("@/modules/users/service"));
    const [identity] = await db.$queryRaw<
      { database: string }[]
    >`SELECT current_database() AS database`;
    expect(identity.database).toBe("gramsupply_test");
    safeDatabase = true;
    [shop, other, delivery] = await Promise.all([
      register(account(0)),
      register(account(1)),
      register(account(2, { role: "DELIVERY_PERSON" })),
    ]);
  });
  afterAll(async () => {
    if (safeDatabase)
      await db.user.deleteMany({ where: { email: { in: emails } } });
    await db?.$disconnect();
  });

  it("handles a normalized duplicate email without exposing database details", async () => {
    const duplicate = await register({
      ...account(0),
      email: emails[0].toUpperCase(),
      phone: "9898989899",
    }).catch(safeError);
    expect(duplicate).toEqual({
      code: "CONFLICT",
      message: "An account already uses that email address.",
    });
  });
  it("blocks mass assignment and refuses profile changes for a different role", async () => {
    await expect(
      updateProfile(shop, {
        name: "Wrong",
        phone: account(0).phone,
        userId: other.id,
      }),
    ).rejects.toThrow();
    await expect(
      updateProfile(
        { ...shop, role: "ADMIN" },
        { name: "Wrong", phone: account(0).phone },
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      updateProfile(shop, {
        name: "Updated Shopkeeper",
        phone: account(0).phone,
        shopName: "Test Kirana",
        businessDescription: "",
        preferredSearchRadiusKm: "30",
      }),
    ).resolves.toBeUndefined();
    expect(await privateProfile(shop)).toMatchObject({
      shopName: "Test Kirana",
      preferredSearchRadiusKm: 30,
    });
    expect(await privateProfile(other)).toMatchObject({
      shopName: null,
      preferredSearchRadiusKm: 20,
    });
  });
  it("keeps one default address under concurrent writes and prevents access by another account", async () => {
    const [first, second] = await Promise.all([
      saveAddress(shop, address),
      saveAddress(shop, { ...address, label: "Other shop" }),
    ]);
    expect(
      (await listAddresses(shop.id)).filter((row) => row.isDefault),
    ).toHaveLength(1);
    await expect(saveAddress(other, address, first.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(deleteAddress(other, first.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(changeDefault(other, first.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await changeDefault(shop, second.id);
    expect(
      (await listAddresses(shop.id))
        .filter((row) => row.isDefault)
        .map((row) => row.id),
    ).toEqual([second.id]);
    await deleteAddress(shop, second.id);
    expect(await listAddresses(shop.id)).toMatchObject([
      { id: first.id, isDefault: true },
    ]);
  });
  it("persists radius changes and blocks operations for suspended accounts", async () => {
    await updateRadius(shop, "42");
    expect(await privateProfile(shop)).toMatchObject({
      preferredSearchRadiusKm: 42,
    });
    await db.user.update({
      where: { id: shop.id },
      data: { status: "SUSPENDED" },
    });
    try {
      await expect(updateRadius(shop, "45")).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(authenticate(account(0), new Headers())).resolves.toBeNull();
    } finally {
      await db.user.update({
        where: { id: shop.id },
        data: { status: "ACTIVE" },
      });
    }
  });
  it("allows pending partners to finish onboarding and gates actual online availability", async () => {
    await expect(
      authenticate(account(2), new Headers()),
    ).resolves.toMatchObject({ id: delivery.id });
    await expect(
      updateAvailability(delivery, "AVAILABLE"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await updateProfile(delivery, {
      name: registration.name,
      phone: account(2).phone,
      vehicleType: "BICYCLE",
      vehicleNumber: "",
      drivingLicenseNumber: "TEST1234",
      removeLicense: false,
    });
    await saveAddress(delivery, address);
    expect(await privateProfile(delivery)).toMatchObject({
      onboardingCompleted: true,
    });
    expect(await privateProfile(delivery)).not.toHaveProperty(
      "drivingLicenseNumber",
    );
    await db.user.update({
      where: { id: delivery.id },
      data: { status: "ACTIVE" },
    });
    await db.deliveryPersonProfile.update({
      where: { userId: delivery.id },
      data: { verificationStatus: "VERIFIED" },
    });
    await updateAvailability(delivery, "AVAILABLE");
    expect(await privateProfile(delivery)).toMatchObject({
      availabilityStatus: "AVAILABLE",
    });
    await updateAvailability(delivery, "OFFLINE");
    expect(await privateProfile(delivery)).toMatchObject({
      availabilityStatus: "OFFLINE",
    });
  });
  it("shares a persisted authentication limit across concurrent attempts", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 5 }, () => limitAuth("test", suffix, 3)),
    );
    expect(
      attempts.filter((attempt) => attempt.status === "fulfilled"),
    ).toHaveLength(3);
  });
});
