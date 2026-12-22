import { Role } from "../user/user.interface";

/** Platforms we publish daily posts to. */
export enum SocialPlatform {
  FACEBOOK = "FACEBOOK",
  INSTAGRAM = "INSTAGRAM",
  TIKTOK = "TIKTOK",
  LINKEDIN = "LINKEDIN",
  YOUTUBE = "YOUTUBE",
  REDDIT = "REDDIT",
  QUORA = "QUORA",
  MEDIUM = "MEDIUM",
  X = "X",
}

/**
 * Overall status of a post plan. The three `*Ready` flags are the source of
 * truth; `status` is derived from them in the service and persisted so reports
 * can `$group` on it.
 */
export enum PostStatus {
  DRAFT = "DRAFT",
  IN_PROGRESS = "IN_PROGRESS",
  READY_FOR_PUBLISH = "READY_FOR_PUBLISH",
  PUBLISHED = "PUBLISHED",
}

/**
 * How many of the three assets (image, video, content) must be ready before a
 * post can go to "Ready for publish" and be ticked in "Posted to". A post often
 * has no video or no image, so any two are enough.
 */
export const MIN_READY_ASSETS = 2;

/** Which asset a toggle-asset call refers to. */
export enum AssetKind {
  IMAGE = "image",
  VIDEO = "video",
  CONTENT = "content",
}

/** Roles that may create, edit, publish and manage special days. */
export const EDIT_ROLES: string[] = [
  Role.SUPER_ADMIN,
  Role.ADMIN,
  Role.VIDEO_EDITOR,
  Role.MARKETING_SALES_LEAD,
  Role.MANAGER,
];

export const isEditor = (role: string) => EDIT_ROLES.includes(role);

/** Same guard the leave calendar uses: keep calendar ranges sane. */
export const MAX_CALENDAR_DAYS = 93;
