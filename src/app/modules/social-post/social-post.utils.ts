import AppError from "../../errorHelpers/appError";
import {
  AssetKind,
  MAX_CALENDAR_DAYS,
  MIN_READY_ASSETS,
  PostStatus,
  SocialPlatform,
} from "./social-post.constant";

const DAY_MS = 24 * 60 * 60 * 1000;

type ReadyInput = {
  imageReady: boolean;
  videoReady: boolean;
  contentReady: boolean;
};

/** How many of image / video / content are marked ready (0-3). */
export const readyAssetCount = (p: ReadyInput): number =>
  [p.imageReady, p.videoReady, p.contentReady].filter(Boolean).length;

/** Enough assets are ready to publish: any MIN_READY_ASSETS of the three. */
export const isPublishable = (p: ReadyInput): boolean =>
  readyAssetCount(p) >= MIN_READY_ASSETS;

type StatusInput = ReadyInput & {
  /** Platforms ticked in "Posted to" — the tick itself is the publish act. */
  platforms: SocialPlatform[];
};

/**
 * The one place status is decided. Any two of the three assets are enough:
 *  - two or more ready + at least one platform in "Posted to"
 *    -> PUBLISHED (unticking every platform drops it back to READY_FOR_PUBLISH);
 *  - two or more ready -> READY_FOR_PUBLISH;
 *  - exactly one ready -> IN_PROGRESS;
 *  - nothing ready     -> DRAFT.
 */
export const deriveStatus = (p: StatusInput): PostStatus => {
  const publishable = isPublishable(p);
  if (publishable && p.platforms.length > 0) return PostStatus.PUBLISHED;
  if (publishable) return PostStatus.READY_FOR_PUBLISH;
  if (readyAssetCount(p) > 0) return PostStatus.IN_PROGRESS;
  return PostStatus.DRAFT;
};

/** Flag field names per asset kind, so toggle code stays data-driven. */
export const ASSET_FLAG: Record<AssetKind, "imageReady" | "videoReady" | "contentReady"> = {
  [AssetKind.IMAGE]: "imageReady",
  [AssetKind.VIDEO]: "videoReady",
  [AssetKind.CONTENT]: "contentReady",
};

/** Parse "YYYY-MM-DD" as a plain calendar day (UTC midnight). */
export const parseDay = (day: string): Date => {
  const d = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new AppError(400, `Invalid date: ${day}`);
  return d;
};

export const diffInDays = (start: Date, end: Date) =>
  Math.round((end.getTime() - start.getTime()) / DAY_MS);

/** Same range guard the leave calendar uses (max 93 days, from <= to). */
export const assertRange = (from: string, to: string) => {
  const start = parseDay(from);
  const end = parseDay(to);
  if (end.getTime() < start.getTime()) throw new AppError(400, "'to' cannot be before 'from'");
  if (diffInDays(start, end) > MAX_CALENDAR_DAYS) {
    throw new AppError(400, `Range cannot exceed ${MAX_CALENDAR_DAYS} days`);
  }
  return { start, end };
};
