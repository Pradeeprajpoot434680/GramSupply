import "dotenv/config";
import {
  applicationEnvironment,
  configurationIssues,
} from "@/config/environment";
import { db } from "@/lib/db";
import { hashPassword } from "@/modules/auth/password";
import { email, name, password } from "@/modules/auth/validation";

async function main() {
  if (applicationEnvironment() === "development")
    throw new Error(
      "Run bootstrap with an explicit staging or production environment.",
    );
  const issues = configurationIssues();
  if (issues.length) throw new Error(issues.join(" "));
  const adminEmail = email.parse(process.env.ADMIN_EMAIL);
  const adminName = name.parse(process.env.ADMIN_NAME);
  const secret = password.parse(process.env.ADMIN_PASSWORD);
  const passwordHash = await hashPassword(secret);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(62110::bigint)`;
    const user = await tx.user.findUnique({
      where: { email: adminEmail },
      select: { role: true },
    });
    if (user && user.role !== "ADMIN")
      throw new Error("Bootstrap email already belongs to a different role.");
    if (!user)
      await tx.user.create({
        data: {
          email: adminEmail,
          name: adminName,
          passwordHash,
          role: "ADMIN",
        },
      });
    const accounts = await tx.ledgerAccount.count();
    if (!accounts)
      throw new Error("Apply database migrations before bootstrap.");
  });
  console.log(
    "Administrator bootstrap completed. Existing passwords are preserved.",
  );
}

main()
  .catch((error) => {
    console.error(
      error instanceof Error && error.constructor === Error
        ? error.message
        : "Bootstrap failed. Check configuration and permissions.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
