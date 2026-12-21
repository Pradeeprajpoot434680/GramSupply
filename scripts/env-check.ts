import "dotenv/config";
import {
  applicationEnvironment,
  configurationIssues,
  providerConfiguration,
} from "@/config/environment";

const problems = configurationIssues();
if (problems.length) {
  for (const message of problems) console.error(`[FAIL] ${message}`);
  process.exitCode = 1;
} else {
  const config = providerConfiguration();
  console.log(`[PASS] ${applicationEnvironment()} configuration`);
  console.log(
    `[PASS] Payments ${config.PAYMENT_PROVIDER}, storage ${config.STORAGE_PROVIDER ?? "disabled"}, email ${config.EMAIL_PROVIDER}, scheduler ${config.SCHEDULER_PROVIDER ?? "local"}`,
  );
  console.log("[DISABLED] Live payments and real settlements");
}
