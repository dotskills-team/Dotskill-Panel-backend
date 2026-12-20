import { PipelineStage } from "mongoose";
import { PostStatus, SocialPlatform } from "./social-post.constant";
import { SocialPost } from "./social-post.model";

export type ReportGroupBy = "day" | "month" | "platform" | "status";

type ReportParams = {
  from: string;
  to: string;
  groupBy: ReportGroupBy;
  platform?: SocialPlatform;
  status?: PostStatus;
};

export type ReportRow = {
  _id: string;
  total: number;
  published: number;
  ready: number;
  inProgress: number;
  draft: number;
};

const statusCounter = (status: PostStatus) => ({
  $sum: { $cond: [{ $eq: ["$status", status] }, 1, 0] },
});

/**
 * "কোন তারিখে কতটা post গেছে" style breakdown:
 *  - groupBy=day     → one row per date
 *  - groupBy=month   → one row per YYYY-MM
 *  - groupBy=platform→ one row per platform (a post counts once per platform)
 *  - groupBy=status  → one row per status
 * plus overall totals and a publish rate.
 */
const getReport = async (params: ReportParams) => {
  const { from, to, groupBy, platform, status } = params;

  const match: Record<string, unknown> = { date: { $gte: from, $lte: to } };
  if (platform) match.platforms = platform;
  if (status) match.status = status;

  const groupKey =
    groupBy === "day"
      ? "$date"
      : groupBy === "month"
        ? { $substrCP: ["$date", 0, 7] }
        : groupBy === "status"
          ? "$status"
          : "$platforms";

  const pipeline: PipelineStage[] = [
    { $match: match },
    ...(groupBy === "platform" ? [{ $unwind: "$platforms" }] : []),
    {
      $group: {
        _id: groupKey,
        total: { $sum: 1 },
        published: statusCounter(PostStatus.PUBLISHED),
        ready: statusCounter(PostStatus.READY_FOR_PUBLISH),
        inProgress: statusCounter(PostStatus.IN_PROGRESS),
        draft: statusCounter(PostStatus.DRAFT),
      },
    },
    { $sort: { _id: 1 } },
  ];

  type TotalsRow = {
    _id: null;
    total: number;
    published: number;
    ready: number;
    inProgress: number;
    draft: number;
  };

  const [rows, totalsAgg] = await Promise.all([
    SocialPost.aggregate<ReportRow>(pipeline),
    SocialPost.aggregate<TotalsRow>([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          published: statusCounter(PostStatus.PUBLISHED),
          ready: statusCounter(PostStatus.READY_FOR_PUBLISH),
          inProgress: statusCounter(PostStatus.IN_PROGRESS),
          draft: statusCounter(PostStatus.DRAFT),
        },
      },
    ]),
  ]);

  const t = totalsAgg[0];
  const totals = {
    total: t?.total ?? 0,
    published: t?.published ?? 0,
    ready: t?.ready ?? 0,
    inProgress: t?.inProgress ?? 0,
    draft: t?.draft ?? 0,
    publishRate: t?.total ? Math.round(((t.published ?? 0) / t.total) * 100) : 0,
  };

  return { from, to, groupBy, rows, totals };
};

export const SocialPostReportService = { getReport };
