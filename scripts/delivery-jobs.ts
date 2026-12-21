import "dotenv/config";
import { db } from "@/lib/db";
import { executeJob } from "@/modules/operations/jobs";
executeJob("delivery")
  .then((result) => console.log(result))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
