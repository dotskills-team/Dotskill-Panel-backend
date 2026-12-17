/**
 * Lead "name" migration.
 *
 * Leads used to have firstName + lastName. They now have a single `name`.
 * This sets name = "<firstName> <lastName>" for leads that have no name yet.
 * An import placeholder lastName of "-" is dropped. firstName/lastName are left in place
 * (the schema ignores them), so nothing is lost. Safe to run more than once.
 *
 * Default run is a DRY RUN (reads only). Use --apply to write.
 *   npm run migrate:leadName            (dry run)
 *   npm run migrate:leadName -- --apply (write)
 * Take a database backup before running it with --apply.
 */
import mongoose from "mongoose";
import { envVars } from "../app/config/env";
import { Lead } from "../app/modules/lead/lead.model";

const APPLY = process.argv.includes("--apply");

const run = async () => {
  await mongoose.connect(envVars.DB_URL);
  console.log(`Connected. Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);

  // Includes soft-deleted leads, because they can be restored later
  const missingName = { $or: [{ name: { $exists: false } }, { name: null }, { name: "" }] };

  const total = await Lead.collection.countDocuments(missingName);
  console.log(`Leads without a name: ${total}`);

  if (!APPLY) {
    console.log("Dry run only. Nothing was written. Re-run with --apply after a backup.");
    await mongoose.disconnect();
    return;
  }

  const cleanLast = {
    $cond: [{ $eq: [{ $trim: { input: { $ifNull: ["$lastName", ""] } } }, "-"] }, "", { $ifNull: ["$lastName", ""] }],
  };

  const result = await Lead.collection.updateMany(missingName, [
    {
      $set: {
        name: {
          $trim: {
            input: { $concat: [{ $ifNull: ["$firstName", ""] }, " ", cleanLast] },
          },
        },
      },
    },
  ]);

  console.log(`Updated: ${result.modifiedCount}`);

  await mongoose.disconnect();
};

run().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
