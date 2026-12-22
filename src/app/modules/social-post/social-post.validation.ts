import { z } from "zod";
import { AssetKind, PostStatus, SocialPlatform } from "./social-post.constant";

const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

/** Free-form link (Drive, Dropbox, YouTube, ...). Empty string clears it. */
const linkField = z.string().trim().max(2000).optional();

const platformValues = Object.values(SocialPlatform) as [string, ...string[]];
const postStatusValues = Object.values(PostStatus) as [string, ...string[]];

/**
 * Field-level rules only. Cross-field rules (e.g. publishing needs any two
 * assets ready) live in the service, because `validateRequest` needs a
 * plain ZodObject.
 */
export const createPostZodSchema = z.object({
  date: dayString,
  title: z.string().trim().max(200).optional(),
  // No `platforms` here on purpose: where a post goes is decided later, in
  // "Posted to", once two of the three assets are ready.
  imageLink: linkField,
  videoLink: linkField,
  contentLink: linkField,
  note: z.string().trim().max(2000).optional(),
});

export const updatePostZodSchema = z.object({
  date: dayString.optional(),
  title: z.string().trim().max(200).optional(),
  imageLink: linkField,
  videoLink: linkField,
  contentLink: linkField,
  note: z.string().trim().max(2000).optional(),
});

/** "Posted to" — ticked after the assets are ready; an empty list unpublishes. */
export const postedToZodSchema = z.object({
  platforms: z.array(z.enum(platformValues)),
});

export const toggleAssetZodSchema = z.object({
  asset: z.nativeEnum(AssetKind),
  ready: z.boolean(),
});

export const specialDayZodSchema = z.object({
  date: dayString,
  name: z.string().trim().min(1, "Name is required").max(100),
});

export const calendarQuerySchema = z.object({
  from: dayString,
  to: dayString,
});

export const listQuerySchema = z.object({
  from: dayString.optional(),
  to: dayString.optional(),
  platform: z.enum(platformValues).optional(),
  status: z.enum(postStatusValues).optional(),
  searchTerm: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sort: z.string().max(50).optional(),
});

export const reportQuerySchema = z.object({
  from: dayString,
  to: dayString,
  groupBy: z.enum(["day", "month", "platform", "status"]).default("day"),
  platform: z.enum(platformValues).optional(),
  status: z.enum(postStatusValues).optional(),
});
