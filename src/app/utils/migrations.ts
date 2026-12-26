import mongoose from "mongoose";

import { RoleModel } from "../modules/role/role.model";
import { SELF_SERVICE_PERMISSIONS } from "../modules/role/permission.catalog";
import { Domain } from "../modules/domain-hosting/domain.model";
import { SocialPost } from "../modules/social-post/social-post.model";
import { MIN_READY_ASSETS } from "../modules/social-post/social-post.constant";
import { invalidateRoleCache } from "./permissions";

/**
 * One-time data migrations that must not depend on someone remembering to run
 * a script. Each runs at most once: its id is recorded in `_migrations`, so a
 * later change made in the app is never overwritten by a restart.
 */
const MIGRATIONS_COLLECTION = "_migrations";

interface Migration {
  id: string;
  run: () => Promise<void>;
}

/**
 * Self-service pages (own projects, expenses, accounts, commissions,
 * attendance, leave) used to need no grant. They are permissions now, so every
 * existing role is given them once and nobody loses the access they had.
 * After that the Roles page decides.
 */
const grantSelfServicePermissions = async () => {
  const result = await RoleModel.updateMany(
    { isDeleted: false },
    { $addToSet: { permissions: { $each: SELF_SERVICE_PERMISSIONS } } },
  );
  invalidateRoleCache();
  console.log(`[migration] self-service permissions: updated ${result.modifiedCount} role(s).`);
};

/**
 * "Google Business Profile" was replaced by "Medium" as a social platform.
 * Posts already ticked for it keep their tick under the new name; otherwise
 * saving such a post would fail the platform enum check.
 */
const renameGoogleBusinessToMedium = async () => {
  const result = await SocialPost.collection.updateMany({ platforms: "GOOGLE_BUSINESS" }, [
    {
      $set: {
        platforms: {
          $map: {
            input: "$platforms",
            as: "p",
            in: { $cond: [{ $eq: ["$$p", "GOOGLE_BUSINESS"] }, "MEDIUM", "$$p"] },
          },
        },
      },
    },
  ]);
  console.log(`[migration] social platform rename: updated ${result.modifiedCount} post(s).`);
};

/**
 * A social post is now publishable with any two of image / video / content
 * ready (it used to need all three). The status is stored, so recompute it for
 * every existing post under the new rule.
 */
const recomputeSocialPostStatus = async () => {
  const readyCount = {
    $add: [
      { $cond: [{ $eq: ["$imageReady", true] }, 1, 0] },
      { $cond: [{ $eq: ["$videoReady", true] }, 1, 0] },
      { $cond: [{ $eq: ["$contentReady", true] }, 1, 0] },
    ],
  };

  const result = await SocialPost.collection.updateMany({}, [
    {
      $set: {
        status: {
          $let: {
            vars: { n: readyCount },
            in: {
              $switch: {
                branches: [
                  {
                    case: {
                      $and: [
                        { $gte: ["$$n", MIN_READY_ASSETS] },
                        { $gt: [{ $size: { $ifNull: ["$platforms", []] } }, 0] },
                      ],
                    },
                    then: "PUBLISHED",
                  },
                  { case: { $gte: ["$$n", MIN_READY_ASSETS] }, then: "READY_FOR_PUBLISH" },
                  { case: { $gt: ["$$n", 0] }, then: "IN_PROGRESS" },
                ],
                default: "DRAFT",
              },
            },
          },
        },
      },
    },
  ]);
  console.log(`[migration] social post status: checked ${result.matchedCount} post(s).`);
};

/**
 * Domain names are optional now. The old unique index treats every empty name as
 * a duplicate, so it is replaced by one that only compares names that are set.
 */
const allowDomainsWithoutName = async () => {
  await Domain.collection.createIndex(
    { domainName: 1 },
    { name: "domainName_unique_if_set", unique: true, partialFilterExpression: { domainName: { $gt: "" } } },
  );
  const indexes = await Domain.collection.indexes();
  if (indexes.some((index) => index.name === "domainName_1")) {
    await Domain.collection.dropIndex("domainName_1");
  }
  console.log("[migration] domain name index replaced.");
};

// Order matters: the rename must come before anything that saves posts.
const MIGRATIONS: Migration[] = [
  { id: "2026-12-self-service-permissions", run: grantSelfServicePermissions },
  { id: "2026-12-social-medium-platform", run: renameGoogleBusinessToMedium },
  { id: "2026-12-social-two-of-three-ready", run: recomputeSocialPostStatus },
  { id: "2026-12-optional-domain-name", run: allowDomainsWithoutName },
];

export const runStartupMigrations = async (): Promise<void> => {
  const marker = mongoose.connection.collection(MIGRATIONS_COLLECTION);

  for (const migration of MIGRATIONS) {
    const done = await marker.findOne({ _id: migration.id as never });
    if (done) continue;

    await migration.run();
    await marker.insertOne({ _id: migration.id as never, appliedAt: new Date() });
  }
};
