import { PostStatus } from "./social-post.constant";
import { SocialPost, SocialSpecialDay } from "./social-post.model";
import { assertRange } from "./social-post.utils";

/**
 * Calendar payload for a visible month grid: every post plan in the range
 * (kept light — the modal fetches full detail by id) plus the special days
 * that should be labelled on the cells.
 */
const getCalendar = async (from: string, to: string) => {
  assertRange(from, to);

  const [entries, specialDays] = await Promise.all([
    SocialPost.find({ date: { $gte: from, $lte: to } })
      .select(
        "date title platforms status imageReady videoReady contentReady note imageLink videoLink contentLink",
      )
      .sort({ date: 1, createdAt: 1 }),
    SocialSpecialDay.find({ date: { $gte: from, $lte: to } }).sort({ date: 1 }),
  ]);

  return { from, to, entries, specialDays };
};

/** Status tally for the calendar header / report cards. */
const getStatusCounts = async (from: string, to: string) => {
  assertRange(from, to);

  const rows = await SocialPost.aggregate<{ _id: PostStatus; count: number }>([
    { $match: { date: { $gte: from, $lte: to } } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const counts: Record<string, number> = {
    DRAFT: 0,
    IN_PROGRESS: 0,
    READY_FOR_PUBLISH: 0,
    PUBLISHED: 0,
  };
  rows.forEach((r) => {
    counts[r._id] = r.count;
  });
  return counts;
};

export const SocialPostCalendarService = { getCalendar, getStatusCounts };
