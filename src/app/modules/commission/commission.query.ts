import { ClientSession, Types } from "mongoose";

import { CommissionPayment } from "./commission.model";

/** Money already paid out per project (reversed payments do not count). */
export const getPaidCommissionByProject = async (
  projectIds: Types.ObjectId[],
  session?: ClientSession,
): Promise<Map<string, number>> => {
  const rows = await CommissionPayment.aggregate<{ _id: Types.ObjectId; paid: number }>([
    { $match: { project: { $in: projectIds }, isReversed: false } },
    { $group: { _id: "$project", paid: { $sum: "$amount" } } },
  ]).session(session ?? null);

  return new Map(rows.map((row) => [String(row._id), row.paid]));
};

export const hasPaidCommission = async (projectId: Types.ObjectId | string) =>
  Boolean(await CommissionPayment.exists({ project: projectId, isReversed: false }));
