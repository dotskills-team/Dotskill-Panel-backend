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
  GOOGLE_BUSINESS = "GOOGLE_BUSINESS",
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
