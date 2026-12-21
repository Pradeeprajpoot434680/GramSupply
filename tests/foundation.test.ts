import { describe, expect, it } from "vitest";
import { registrationSchema } from "@/modules/auth/validation";
import { hashPassword, verifyPassword } from "@/modules/auth/password";
import {
  assertAccountAccess,
  assertActive,
  assertRole,
  assertVerified,
} from "@/modules/users/policy";
import { addressSchema } from "@/modules/addresses/validation";
import { searchRadiusSchema } from "@/modules/users/validation";
import { address, registration } from "./fixtures";

describe("Phase 1 validation and authorization", () => {
  it("normalizes email and Indian phone numbers", () => {
    const data = registrationSchema.parse(registration);
    expect(data.email).toBe("shop@example.test");
    expect(data.phone).toBe("+919876501005");
  });
  it.each([
    { role: "ADMIN" },
    { terms: false },
    { confirmPassword: "Different password" },
    { password: "short" },
    { phone: "1234567890" },
    { status: "ACTIVE" },
  ])("rejects invalid registration or extra fields", (input) => {
    expect(
      registrationSchema.safeParse({ ...registration, ...input }).success,
    ).toBe(false);
  });
  it("enforces role boundaries and distinguishes pending onboarding from active operations", () => {
    expect(() => assertRole("SHOPKEEPER", ["WHOLESALER"])).toThrow();
    expect(() => assertRole("WHOLESALER", ["DELIVERY_PERSON"])).toThrow();
    expect(() => assertRole("DELIVERY_PERSON", ["ADMIN"])).toThrow();
    expect(() => assertRole("SHOPKEEPER", ["SHOPKEEPER"])).not.toThrow();
    expect(() =>
      assertAccountAccess("PENDING_VERIFICATION", "WHOLESALER"),
    ).not.toThrow();
    expect(() => assertAccountAccess("SUSPENDED", "SHOPKEEPER")).toThrow();
    expect(() => assertAccountAccess("INACTIVE", "DELIVERY_PERSON")).toThrow();
    expect(() =>
      assertAccountAccess("PENDING_VERIFICATION", "ADMIN"),
    ).toThrow();
    expect(() => assertActive("PENDING_VERIFICATION")).toThrow();
    expect(() => assertVerified("PENDING")).toThrow();
  });
  it("validates search radius bounds and integers", () => {
    expect(searchRadiusSchema.parse("5")).toBe(5);
    expect(searchRadiusSchema.parse("100")).toBe(100);
    for (const invalid of ["4", "101", "20.5", "", "1e2"])
      expect(searchRadiusSchema.safeParse(invalid).success).toBe(false);
  });
  it("validates PIN and coordinate pairs while allowing manual entry", () => {
    expect(addressSchema.parse(address).latitude).toBeNull();
    expect(
      addressSchema.parse({ ...address, latitude: "18.5", longitude: "73.8" })
        .latitude,
    ).toBe(18.5);
    for (const invalid of [
      { latitude: "18.5" },
      { latitude: "91", longitude: "73" },
      { postalCode: "12345" },
    ]) {
      expect(addressSchema.safeParse({ ...address, ...invalid }).success).toBe(
        false,
      );
    }
  });
  it("hashes passwords with different salts and rejects incorrect passwords", async () => {
    const first = await hashPassword(registration.password);
    const second = await hashPassword(registration.password);
    expect(first).not.toContain(registration.password);
    expect(first).not.toBe(second);
    expect(await verifyPassword(registration.password, first)).toBe(true);
    expect(await verifyPassword("Wrong test password", first)).toBe(false);
  }, 15_000);
});
