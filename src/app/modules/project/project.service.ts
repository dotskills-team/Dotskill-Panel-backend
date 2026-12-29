
import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { sendMail } from "../../utils/mailer";
import AppError from "../../errorHelpers/appError";
import { User } from "../user/user.model";
import {
  IPayment,
  IProject,
  PaymentStatus,
  ProjectPaymentState,
  ProjectStatus,
} from "./project.interface";
import { Project } from "./project.model";
import {
  computePaymentSummary,
  RECEIVED_PAYMENT_STATUSES,
} from "./project.payment.utils";
import { computeCommissionLedger } from "./project.commission.utils";
import { CommissionPayment } from "../commission/commission.model";
import {
  getPaidCommissionByProject,
  hasPaidCommission,
} from "../commission/commission.query";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { projectSearchableFields } from "./project.constants";
import { Client } from "../clients/client.model";
import { Role } from "../user/user.interface";
import {
  PROJECT_VALUE_FIELDS,
  PROJECT_VALUE_HIDDEN_SELECT,
  canViewProjectValue,
  sanitizeProjectForRole,
  sanitizeProjectsForRole,
  stripValueQueryForRole,
} from "../../utils/projectValue";
import { hasPermission } from "../../utils/permissions";
import mongoose, { Types, ClientSession } from "mongoose";
import { FinancialAccount } from "../financial-account/financial-account.model";
import { applyAccountChange } from "../transaction/ledger.service";
import { TRANSACTION_TYPE } from "../transaction/transaction.constant";
const toObjectId = (id: string) => new Types.ObjectId(id);

const assertValidObjectId = (
  id: string,
  label = "ID",
) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Invalid ${label}.`,
    );
  }
};

const assertUserExists = async (
  userId: string,
  label: string,
) => {
  assertValidObjectId(userId, label);

  const user = await User.findById(userId);

  if (!user) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `${label} does not exist.`,
    );
  }

  return user;
};

const assertClientExists = async (
  clientId: string,
  label: string,
) => {
  assertValidObjectId(clientId, label);

  const client = await Client.findById(clientId);

  if (!client) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `${label} does not exist.`,
    );
  }

  return client;
};

const assertProjectExists = async (
  projectId: string,
  includeDeleted = false,
) => {
  assertValidObjectId(projectId, "Project ID");

  const filter: Record<string, any> = {
    _id: projectId,
  };

  if (!includeDeleted) {
    filter.isDeleted = false;
  }

  const project = await Project.findOne(filter);

  if (!project) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Project not found.",
    );
  }

  return project;
};

// const validatePayments = async (
//   payments: IPayment[] = [],
// ) => {
//   console.log("VALIDATING PAYMENTS:", JSON.stringify(payments, null, 2));

//   for (const payment of payments) {
//     if (
//       payment.status === PaymentStatus.COMPLETE &&
//       !payment.financialAccountId
//     ) {
//       throw new AppError(
//         httpStatus.BAD_REQUEST,
//         "Financial account is required for completed payment.",
//       );
//     }

//     if (payment.financialAccountId) {
//       assertValidObjectId(
//         payment.financialAccountId.toString(),
//         "Financial Account ID",
//       );

//       const account = await FinancialAccount.findOne({
//         _id: payment.financialAccountId,
//         isDeleted: false,
//         status: "ACTIVE",
//       });

//       if (!account) {
//         throw new AppError(
//           httpStatus.BAD_REQUEST,
//           "Financial account does not exist or is inactive.",
//         );
//       }
//     }
//   }
// };

const validatePayments = async (
  payments: IPayment[] = [],
  existingPayments: IPayment[] = [],
) => {
  console.log("VALIDATING PAYMENTS:", JSON.stringify(payments, null, 2));

  // existing COMPLETE payments যেগুলোর financialAccountId নেই
  // amount + date + status দিয়ে match করব (কারণ frontend _id পাঠায় না)
  const legacyCompleteKeys = new Set(
    (existingPayments ?? [])
      .filter(
        (p) =>
          p.status === PaymentStatus.COMPLETE &&
          !p.financialAccountId,
      )
      .map((p) => {
        const d = p.date instanceof Date ? p.date.toISOString().slice(0, 10) : String(p.date).slice(0, 10);
        return `${Number(p.amount)}|${d}|${p.status}`;
      }),
  );

  for (const payment of payments) {
    const hasAccount =
      payment.financialAccountId &&
      String(payment.financialAccountId).trim() !== "";

    const dateStr =
      payment.date instanceof Date
        ? payment.date.toISOString().slice(0, 10)
        : String(payment.date).slice(0, 10);

    const key = `${Number(payment.amount)}|${dateStr}|${payment.status}`;

    // পুরনো COMPLETE payment (account ছাড়া) — skip
    if (
      payment.status === PaymentStatus.COMPLETE &&
      !hasAccount &&
      legacyCompleteKeys.has(key)
    ) {
      continue;
    }

    // নতুন COMPLETE payment-এ account বাধ্যতামূলক
    if (payment.status === PaymentStatus.COMPLETE && !hasAccount) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Financial account is required for completed payment.",
      );
    }

    if (hasAccount) {
      assertValidObjectId(
        payment.financialAccountId!.toString(),
        "Financial Account ID",
      );

      const account = await FinancialAccount.findOne({
        _id: payment.financialAccountId,
        isDeleted: false,
        status: "ACTIVE",
      });

      if (!account) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "Financial account does not exist or is inactive.",
        );
      }
    }
  }
};

/**
 * Works out which commission fields to save. Returns {} when the request does not
 * touch the commission. The staff member and the percentage always go together.
 */
const resolveCommission = async (
  payload: Partial<IProject>,
  existing?: Pick<IProject, "_id" | "commissionUser" | "commissionPercentage">,
): Promise<Partial<IProject>> => {
  const { commissionUser, commissionPercentage } = payload;

  if (commissionUser === undefined && commissionPercentage === undefined) {
    return {};
  }

  const currentUserId = existing?.commissionUser?.toString() ?? "";
  const userId =
    commissionUser === undefined ? currentUserId : String(commissionUser ?? "");

  // Money already paid belongs to this staff member, so it cannot be moved or dropped
  if (currentUserId && userId !== currentUserId && existing?._id) {
    if (await hasPaidCommission(existing._id)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Commission has already been paid for this project. Reverse those payments before changing the staff member.",
      );
    }
  }

  if (!userId) {
    if (commissionUser === undefined && Number(commissionPercentage) > 0) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Select a staff member for the commission.",
      );
    }
    return { commissionUser: null, commissionPercentage: 0 };
  }

  const percentage = Number(
    commissionPercentage ?? existing?.commissionPercentage ?? 0,
  );

  if (!(percentage > 0)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Commission percentage must be greater than 0.",
    );
  }

  // Checked only on change, so a staff member who has since left does not block other edits
  if (userId !== currentUserId) {
    const user = await assertUserExists(userId, "Commission staff ID");

    if (user.isDeleted) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Commission staff does not exist.",
      );
    }
  }

  return { commissionUser: toObjectId(userId), commissionPercentage: percentage };
};

const populateOptions = [
  {
    path: "client",
    select: "firstName lastName email phone",
  },
  {
    path: "commissionUser",
    select: "firstName lastName email",
  },
  {
    path: "projectManager",
    select: "firstName lastName email",
  },
  {
    path: "developers",
    select: "firstName lastName email",
  },
  {
    path: "deletedBy",
    select: "firstName lastName email",
  },
  {
    path: "payments.financialAccountId",
  }
];

// Limited populate for developers: no payment/financial data, no client contact info
const developerPopulateOptions = [
  { path: "client", select: "firstName lastName" },
  { path: "projectManager", select: "firstName lastName email" },
  { path: "developers", select: "firstName lastName email" },
];

// Fields a manager must never receive
const MANAGER_HIDDEN_FIELDS = PROJECT_VALUE_HIDDEN_SELECT;

// Query keys a manager must not use to probe money data
const MANAGER_BLOCKED_QUERY_KEYS: string[] = [...PROJECT_VALUE_FIELDS, "fields"];

// Paths a manager cannot receive must not be populated either
const managerPopulateOptions = populateOptions.filter(
  (o) => !["payments.financialAccountId", "commissionUser"].includes(o.path),
);

// Hide money-related fields from developers
const DEVELOPER_HIDDEN_FIELDS = `${PROJECT_VALUE_HIDDEN_SELECT} -deletedBy -deletedAt`;



// Money-related keys a manager can never write
const FINANCIAL_PAYLOAD_KEYS: string[] = [...PROJECT_VALUE_FIELDS];

// Payment filter values sent by the UI that are not stored states
const PAYMENT_FILTER_OUTSTANDING = "OUTSTANDING";
const PAYMENT_FILTER_ADVANCE = "ADVANCE";

/**
 * Turns the UI payment filter into a database condition.
 * Stored states (DUE, PARTIAL, PAID, NO_BUDGET) pass through as-is.
 */
const extractPaymentFilter = (query: Record<string, string>): Record<string, unknown> => {
  const value = query.paymentStatus;

  if (value === PAYMENT_FILTER_OUTSTANDING) {
    delete query.paymentStatus;
    return {
      paymentStatus: { $in: [ProjectPaymentState.DUE, ProjectPaymentState.PARTIAL] },
    };
  }

  if (value === PAYMENT_FILTER_ADVANCE) {
    delete query.paymentStatus;
    return { hasAdvance: true };
  }

  return {};
};

const stripFinancialFields = (payload: Partial<IProject>): Partial<IProject> => {
  const copy: Record<string, unknown> = { ...payload };
  FINANCIAL_PAYLOAD_KEYS.forEach((key) => delete copy[key]);
  return copy as Partial<IProject>;
};


const sanitizeQuery = (
  query: Record<string, string>,
) => {
  const sanitized = { ...query };

  delete sanitized["createdAt[gte]"];
  delete sanitized["createdAt[lte]"];

  return sanitized;
};

const sanitizePayments = (payments?: IPayment[]): IPayment[] | undefined => {
  if (!payments) return payments;

  return payments.map((p) => {
    const accountId = p.financialAccountId;

    // empty string / null / undefined → null
    const cleanAccountId =
      accountId && String(accountId).trim() !== ""
        ? accountId
        : null;

    return {
      ...p,
      financialAccountId: cleanAccountId as any,
    };
  });
};

// Project document er kon field er upor date filter cholbe
const PROJECT_DATE_FIELD = "startDate";

// "2026-06-18" -> oi din er 00:00:00.000 theke 23:59:59.999 (UTC)
const getDayBoundariesUTC = (dateStr: string) => {
  const d = new Date(dateStr);

  const start = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0),
  );

  const end = new Date(
    Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

  return { start, end };
};

const buildDateRangeFilter = (
  startDateStr?: string,
  endDateStr?: string,
): { $gte: Date; $lte: Date } | null => {
  if (startDateStr && endDateStr) {
    return {
      $gte: getDayBoundariesUTC(startDateStr).start,
      $lte: getDayBoundariesUTC(endDateStr).end,
    };
  }

  const single = startDateStr || endDateStr;

  if (single) {
    const { start, end } = getDayBoundariesUTC(single);
    return { $gte: start, $lte: end };
  }

  return null;
};

const buildDateFilter = (query: Record<string, string>) => {
  const startDateStr = query["startDate"];
  const endDateStr = query["endDate"];

  delete query.startDate;
  delete query.endDate;

  const range = buildDateRangeFilter(startDateStr, endDateStr);

  return range ? { [PROJECT_DATE_FIELD]: range } : {};
};

/**
 * Shifts priorities one project at a time, in the safe order
 * (avoids unique-index collisions). Soft-deleted projects are included
 * because they still hold a priority in the unique index.
 *
 * delta = +1 -> highest priority number first
 * delta = -1 -> lowest priority number first
 */
const shiftPriorities = async (
  filter: Record<string, unknown>,
  delta: 1 | -1,
) => {
  const projects = await Project.find(filter)
    .sort({ priority: delta === 1 ? -1 : 1 })
    .select("_id priority");

  for (const proj of projects) {
    await Project.updateOne({ _id: proj._id }, { $inc: { priority: delta } });
  }
};

const reorderPriority = async (
  newPriority: number,
  oldPriority?: number,
  excludeProjectId?: string,
  session?: ClientSession,
) => {
  const excludeFilter = excludeProjectId
    ? { _id: { $ne: toObjectId(excludeProjectId) } }
    : {};

  // Create case: no oldPriority, just make room by pushing everything down.
  if (oldPriority === undefined) {
    const projectsToShift = await Project.find({
      priority: { $gte: newPriority },
      ...excludeFilter,
    })
      .sort({ priority: -1 })
      .select("_id priority")
      .session(session ?? null);

    for (const proj of projectsToShift) {
      await Project.findByIdAndUpdate(
        proj._id,
        {
          priority: (proj.priority as number) + 1,
        },
        {
          session,
        },
      );
    }

    return;
  }

  if (newPriority === oldPriority) return;

  if (newPriority < oldPriority) {
    // e.g. 5 -> 1:
    // shift [1, 4] down by +1
    const projectsToShift = await Project.find({
      priority: {
        $gte: newPriority,
        $lt: oldPriority,
      },
      isDeleted: false,
      ...excludeFilter,
    })
      .sort({ priority: -1 })
      .select("_id priority")
      .session(session ?? null);

    for (const proj of projectsToShift) {
      await Project.findByIdAndUpdate(
        proj._id,
        {
          priority: (proj.priority as number) + 1,
        },
        {
          session,
        },
      );
    }
  } else {
    // e.g. 1 -> 5:
    // shift (1, 5] up by -1
    const projectsToShift = await Project.find({
      priority: {
        $gt: oldPriority,
        $lte: newPriority,
      },
      isDeleted: false,
      ...excludeFilter,
    })
      .sort({ priority: 1 })
      .select("_id priority")
      .session(session ?? null);

    for (const proj of projectsToShift) {
      await Project.findByIdAndUpdate(
        proj._id,
        {
          priority: (proj.priority as number) - 1,
        },
        {
          session,
        },
      );
    }
  }
};


const assertCompletePaymentsHaveAccount = (payments?: IPayment[]) => {
  const missing = (payments ?? []).some(
    (p) => p.status === PaymentStatus.COMPLETE && !p.financialAccountId,
  );
  if (missing) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Select a financial account for every COMPLETE payment.",
    );
  }
};

// const createProject = async (
//   payload: Partial<IProject>,
// ) => {
//   console.log(
//     "Payload received in createProject:",
//     payload,
//   );

//   // -----------------------------
//   // Validation
//   // -----------------------------

//   if (payload.client) {
//     // await assertClientExists(
//     //   payload.client.toString(),
//     //   "Client ID",
//     // );
//     const client = await Client.findById(payload.client);

//     if (!client) {
//       throw new AppError(
//         httpStatus.BAD_REQUEST,
//         "Client does not exist.",
//       );
//     }
//   }

//   if (payload.projectManager) {
//     await assertUserExists(
//       payload.projectManager.toString(),
//       "Project manager ID",
//     );
//   }

//   if (payload.developers?.length) {
//     await Promise.all(
//       payload.developers.map((developer) =>
//         assertUserExists(
//           developer.toString(),
//           "Developer ID",
//         ),
//       ),
//     );
//   }

//   await validatePayments(payload.payments ?? []);

//   // -----------------------------
//   // Transaction
//   // -----------------------------

//   const session = await mongoose.startSession();

//   try {
//     let createdProject;

//     await session.withTransaction(async () => {
//       // Priority reorder
//       if (payload.priority !== undefined) {
//         await reorderPriority(
//           payload.priority,
//           undefined,
//           undefined,
//           session,
//         );
//       }

//       const sanitizedPayload = {
//         ...payload,
//         payments: sanitizePayments(payload.payments),
//         isDeleted: false,
//         isActive: true,
//       };

//       const [project] = await Project.create(
//         [sanitizedPayload],
//         { session },
//       );

//       createdProject = project;

//       // Update financial account balance
//       await applyBalanceDiff([], project.payments ?? [], session, {
//         projectId: project._id,
//       });
//     });



//     // Populate AFTER transaction
//     const populatedProject =
//       await Project.findById(createdProject!._id).populate(
//         populateOptions,
//       );

//     return {
//       data: populatedProject,
//     };
//   } finally {
//     await session.endSession();
//   }
// };



const createProject = async (
  rawPayload: Partial<IProject>,
  decodedToken?: JwtPayload,
) => {
  // Restricted (manager-style) view = no project:value:view permission.
  const isManager = !canViewProjectValue(decodedToken);
  // Manager can never set money fields
  const payload = isManager ? stripFinancialFields(rawPayload) : rawPayload;

  // -----------------------------
  // Validation
  // -----------------------------

  if (payload.client) {
    await assertClientExists(payload.client.toString(), "Client ID");
  }

  if (payload.projectManager) {
    await assertUserExists(
      payload.projectManager.toString(),
      "Project manager ID",
    );
  }

  if (payload.developers?.length) {
    await Promise.all(
      payload.developers.map((developer) =>
        assertUserExists(developer.toString(), "Assigned member ID"),
      ),
    );
  }

  await validatePayments(payload.payments ?? []);

  const commission = await resolveCommission(payload);

  // -----------------------------
  // Transaction
  // -----------------------------

  const session = await mongoose.startSession();

  try {
    let createdProject;

    await session.withTransaction(async () => {
      if (payload.priority !== undefined) {
        await reorderPriority(payload.priority, undefined, undefined, session);
      }

      const cleanPayments = sanitizePayments(payload.payments);

      const sanitizedPayload = {
        ...payload,
        ...commission,
        payments: cleanPayments,
        // Payment figures are always derived from the payments and budget
        ...computePaymentSummary(cleanPayments ?? [], payload.budget),
        isDeleted: false,
        isActive: true,
      };

      const [project] = await Project.create([sanitizedPayload], { session });

      createdProject = project;

      // No payments for a manager, so this is a no-op for them
      await applyBalanceDiff([], project.payments ?? [], session, {
        projectId: project._id,
      });
    });

    // Populate AFTER transaction (manager gets no money fields back)
    let query = Project.findById(createdProject!._id);
    if (isManager) query = query.select(MANAGER_HIDDEN_FIELDS);

    const populatedProject = await query.populate(
      isManager ? managerPopulateOptions : populateOptions,
    );

    return {
      data: sanitizeProjectForRole(populatedProject, decodedToken),
    };
  } finally {
    await session.endSession();
  }
};

const updateProject = async (
  projectId: string,
  rawPayload: Partial<IProject>,
  decodedToken?: JwtPayload,
) => {
  // Restricted (manager-style) view = no project:value:view permission.
  const isManager = !canViewProjectValue(decodedToken);
  // Manager can never change money fields, existing values stay untouched
  const payload = isManager ? stripFinancialFields(rawPayload) : rawPayload;

  // -----------------------------
  // Validation
  // -----------------------------

  const existingProject = await assertProjectExists(projectId);

  if (payload.client) {
    await assertClientExists(payload.client.toString(), "Client ID");
  }

  if (payload.projectManager) {
    await assertUserExists(
      payload.projectManager.toString(),
      "Project manager ID",
    );
  }

  if (payload.developers?.length) {
    await Promise.all(
      payload.developers.map((developer) =>
        assertUserExists(developer.toString(), "Assigned member ID"),
      ),
    );
  }

  if (payload.payments !== undefined) {
    await validatePayments(
      payload.payments as IPayment[],
      existingProject.payments ?? [],
    );
  }

  const commission = await resolveCommission(payload, existingProject);

  const currentProject =
    payload.priority !== undefined
      ? await Project.findById(projectId).select("priority")
      : null;

  // paymentStatus and the summary fields are derived below, never taken from the client
  const {
    isDeleted,
    deletedAt,
    deletedBy,
    paymentStatus: _ignoredPaymentStatus,
    commissionUser: _rawCommissionUser,
    commissionPercentage: _rawCommissionPercentage,
    ...otherPayload
  } = payload;

  // Commission fields are saved only in their checked form
  const safePayload: Partial<IProject> = { ...otherPayload, ...commission };

  if (safePayload.payments !== undefined) {
    safePayload.payments = sanitizePayments(safePayload.payments as IPayment[]);
  }

  // -----------------------------
  // Transaction
  // -----------------------------

  const session = await mongoose.startSession();

  try {
    let updatedProject;

    await session.withTransaction(async () => {
      if (
        payload.priority !== undefined &&
        currentProject?.priority !== payload.priority
      ) {
        await reorderPriority(
          payload.priority,
          currentProject?.priority,
          projectId,
          session,
        );
      }

      updatedProject = await Project.findOneAndUpdate(
        { _id: projectId, isDeleted: false },
        safePayload,
        { new: true, runValidators: true, session },
      );

      if (!updatedProject) {
        throw new AppError(httpStatus.NOT_FOUND, "Project not found.");
      }

      // payments is stripped for a manager, so balances are never touched
      if (payload.payments !== undefined) {
        await applyBalanceDiff(
          existingProject.payments ?? [],
          updatedProject.payments ?? [],
          session,
          { projectId },
        );
      }

      // Recalculate payment state from the saved payments and budget
      await Project.updateOne(
        { _id: projectId },
        {
          $set: computePaymentSummary(
            updatedProject.payments ?? [],
            updatedProject.budget,
          ),
        },
        { session },
      );
    });

    let query = Project.findById(updatedProject!._id);
    if (isManager) query = query.select(MANAGER_HIDDEN_FIELDS);

    const populatedProject = await query.populate(
      isManager ? managerPopulateOptions : populateOptions,
    );

    return {
      data: sanitizeProjectForRole(populatedProject, decodedToken),
    };
  } finally {
    await session.endSession();
  }
};

/**
 * Removes one payment line from a project. The money leaves the account it was
 * received into (through the ledger) and the project's payment summary is recalculated.
 */
const deleteProjectPayment = async (
  projectId: string,
  paymentId: string,
  decodedToken: JwtPayload,
) => {
  assertValidObjectId(projectId, "Project ID");
  assertValidObjectId(paymentId, "Payment ID");

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      // Matching on the payment id stops the same payment being reversed twice
      const before = await Project.findOneAndUpdate(
        { _id: projectId, isDeleted: false, "payments._id": toObjectId(paymentId) },
        { $pull: { payments: { _id: toObjectId(paymentId) } } },
        { new: false, session },
      ).lean();

      if (!before) {
        throw new AppError(
          httpStatus.NOT_FOUND,
          "Payment not found or already deleted.",
        );
      }

      const oldPayments = (before.payments ?? []) as IPayment[];
      const newPayments = oldPayments.filter((p) => String(p._id) !== paymentId);

      await applyBalanceDiff(oldPayments, newPayments, session, {
        projectId,
        userId: decodedToken.userId,
        note: `Payment deleted: ${before.name}`,
      });

      await Project.updateOne(
        { _id: projectId },
        { $set: computePaymentSummary(newPayments, before.budget) },
        { session },
      );
    });

    return { data: null };
  } finally {
    await session.endSession();
  }
};

const getStatusStats = async (filter: Record<string, unknown> = {}) => {
  const [agg] = await Project.aggregate([
    {
      $match: {
        isDeleted: { $ne: true },
        status: { $ne: "CANCELLED" },
        ...filter,
      },
    },
    {
      $facet: {
        byStatus: [
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
            },
          },
        ],
        // Same rules as computePaymentSummary: received = COMPLETE + ADVANCED,
        // outstanding and overpaid are calculated per project, then summed.
        amounts: [
          {
            $project: {
              budget: { $ifNull: ["$budget", 0] },
              hasBudget: { $gt: [{ $ifNull: ["$budget", 0] }, 0] },
              received: {
                $sum: {
                  $map: {
                    input: {
                      $filter: {
                        input: { $ifNull: ["$payments", []] },
                        as: "p",
                        cond: { $in: ["$$p.status", RECEIVED_PAYMENT_STATUSES] },
                      },
                    },
                    as: "p",
                    in: { $ifNull: ["$$p.amount", 0] },
                  },
                },
              },
            },
          },
          {
            $project: {
              budget: 1,
              hasBudget: 1,
              received: 1,
              outstanding: {
                $cond: [
                  "$hasBudget",
                  { $max: [0, { $subtract: ["$budget", "$received"] }] },
                  0,
                ],
              },
              overpaid: {
                $cond: [
                  "$hasBudget",
                  { $max: [0, { $subtract: ["$received", "$budget"] }] },
                  0,
                ],
              },
            },
          },
          {
            $group: {
              _id: null,
              totalValue: { $sum: "$budget" },
              totalPaid: { $sum: "$received" },
              totalDue: { $sum: "$outstanding" },
              totalOverpaid: { $sum: "$overpaid" },
            },
          },
        ],
      },
    },
  ]);

  const result = {
    total: 0,
    Planning: 0,
    InProgress: 0,
    QaTesting: 0,
    OnHold: 0,
    Completed: 0,
    DoneDue: 0,
    Delivered: 0,
    totalValue: agg?.amounts?.[0]?.totalValue ?? 0,
    totalPaid: agg?.amounts?.[0]?.totalPaid ?? 0,
    totalDue: agg?.amounts?.[0]?.totalDue ?? 0,
    totalOverpaid: agg?.amounts?.[0]?.totalOverpaid ?? 0,
  };

  (agg?.byStatus ?? []).forEach(
    (s: { _id: string; count: number }) => {
      switch (s._id) {
        case "PLANNING":
          result.Planning = s.count;
          break;

        case "IN_PROGRESS":
          result.InProgress = s.count;
          break;

        case "QA_TESTING":
          result.QaTesting = s.count;
          break;

        case "ON_HOLD":
          result.OnHold = s.count;
          break;

        case "COMPLETED":
          result.Completed = s.count;
          break;

        case "DONE_DUE":
          result.DoneDue = s.count;
          break;

        case "DELIVERED":
          result.Delivered = s.count;
          break;
      }

      result.total += s.count;
    }
  );

  return result;
};

const sumCompletedByAccount = (
  payments: IPayment[] = [],
): Map<string, number> => {
  const map = new Map<string, number>();

  for (const payment of payments) {
    if (
      payment.status !== PaymentStatus.COMPLETE ||
      !payment.financialAccountId
    ) {
      continue;
    }

    const accountId = payment.financialAccountId.toString();
    const amount = Number(payment.amount) || 0;

    map.set(
      accountId,
      (map.get(accountId) ?? 0) + amount,
    );
  }

  return map;
};

const applyBalanceDiff = async (
  oldPayments: IPayment[] = [],
  newPayments: IPayment[] | undefined,
  session: ClientSession,
  ctx: { projectId?: Types.ObjectId | string; userId?: string; note?: string } = {},
) => {
  if (!newPayments) return;

  const oldSums = sumCompletedByAccount(oldPayments);
  const newSums = sumCompletedByAccount(newPayments);
  const allAccountIds = new Set([...oldSums.keys(), ...newSums.keys()]);

  for (const accountId of allAccountIds) {
    const diff = (newSums.get(accountId) ?? 0) - (oldSums.get(accountId) ?? 0);
    if (diff === 0) continue;

    await applyAccountChange({
      accountId,
      amount: diff,
      type: TRANSACTION_TYPE.PROJECT_PAYMENT,
      isReversal: diff < 0,
      note: ctx.note ?? (diff > 0 ? "Project payment received" : "Project payment reduced"),
      refModel: "Project",
      refId: ctx.projectId,
      userId: ctx.userId,
      session,
    });
  }
};

/**
 * Get All Active Projects
 */
// const getProjects = async (
//   query: Record<string, string>,
// ) => {
//   const cleanQuery = sanitizeQuery(query);
//   const dateFilterObj = buildDateFilter(cleanQuery);

//   if (!cleanQuery.sort) {
//     cleanQuery.sort = "-startDate";
//   }

//   const baseFilter: Record<string, any> = {
//     isDeleted: false,
//     ...dateFilterObj,
//   };

//   const queryBuilder = new QueryBuilder(
//     Project.find(baseFilter),
//     cleanQuery,
//   );

//   const projectsQuery = queryBuilder
//     .filter()
//     .search(projectSearchableFields)
//     .sort()
//     .fields()
//     .paginate();

//   const statsFilter = new QueryBuilder(
//     Project.find(baseFilter),
//     { ...cleanQuery },
//   )
//     .filter()
//     .search(projectSearchableFields)
//     .build()
//     .cast(Project);

//   const [data, meta, stats] = await Promise.all([
//     projectsQuery
//       .build()
//       .populate(populateOptions),

//     queryBuilder.getMeta(),
//     getStatusStats(statsFilter),
//   ]);

//   return {
//     data,
//     meta,
//     stats,
//   };
// };



const getProjects = async (
  query: Record<string, string>,
  decodedToken?: JwtPayload,
) => {
  // Restricted (manager-style) view = no project:value:view permission.
  const isManager = !canViewProjectValue(decodedToken);

  const cleanQuery = sanitizeQuery(query);
  if (isManager) {
    MANAGER_BLOCKED_QUERY_KEYS.forEach((key) => delete cleanQuery[key]);
  }
  // Also blocks sorting and filtering by money for any non-admin role
  stripValueQueryForRole(cleanQuery, decodedToken);

  const dateFilterObj = buildDateFilter(cleanQuery);

  if (!cleanQuery.sort) {
    cleanQuery.sort = "-startDate";
  }

  // OUTSTANDING / ADVANCE become conditions here, so list and stats share them
  const paymentFilter = extractPaymentFilter(cleanQuery);

  const baseFilter: Record<string, any> = {
    isDeleted: false,
    ...dateFilterObj,
    ...paymentFilter,
  };

  const queryBuilder = new QueryBuilder(
    Project.find(baseFilter),
    cleanQuery,
  );

  const projectsQuery = queryBuilder
    .filter()
    .search(projectSearchableFields)
    .sort()
    .fields()
    .paginate();

  const statsFilter = new QueryBuilder(
    Project.find(baseFilter),
    { ...cleanQuery },
  )
    .filter()
    .search(projectSearchableFields)
    .build()
    .cast(Project);

  let listQuery = projectsQuery.build();
  if (isManager) {
    listQuery = listQuery.select(MANAGER_HIDDEN_FIELDS);
  }

  const [data, meta, stats] = await Promise.all([
    listQuery.populate(isManager ? managerPopulateOptions : populateOptions),

    queryBuilder.getMeta(),
    // Managers get status counts only (no totalValue/totalPaid/totalDue)
    isManager ? getDeveloperStatusStats(statsFilter) : getStatusStats(statsFilter),
  ]);

  return {
    data: sanitizeProjectsForRole(data, decodedToken),
    meta,
    stats,
  };
};

/**
 * Get Deleted Projects
 */
const getDeletedProjects = async (
  query: Record<string, string>,
  decodedToken?: JwtPayload,
) => {
  // Money visibility (project:value:view — seeded to SUPER_ADMIN/ADMIN).
  const valueViewer = canViewProjectValue(decodedToken);

  const baseFilter: Record<string, any> = {
    isDeleted: true,
  };

  // Actors without the value permission must not see project money in the trash either
  const cleanQuery = stripValueQueryForRole(sanitizeQuery(query), decodedToken);

  const queryBuilder = new QueryBuilder(
    Project.find(baseFilter),
    cleanQuery,
  );

  const projectsQuery = queryBuilder
    .filter()
    .search(projectSearchableFields)
    .sort()
    .fields()
    .paginate();

  const [data, meta] = await Promise.all([
    (valueViewer ? projectsQuery.build() : projectsQuery.build().select(MANAGER_HIDDEN_FIELDS))
      .populate(valueViewer ? populateOptions : managerPopulateOptions),

    queryBuilder.getMeta(),
  ]);

  return {
    data: sanitizeProjectsForRole(data, decodedToken),
    meta,
  };
};

// Query keys a developer must never be able to inject through the URL
const DEVELOPER_BLOCKED_QUERY_KEYS = [
  "developers",
  "isDeleted",
  "isActive",
  "deletedBy",
  "budget",
  "payments",
  "paymentSchedule",
  "paymentStatus",
  "nextPaymentDate",
  "balanceReversed",
  "fields",
];

// Status counts only (no money totals for developers)
const getDeveloperStatusStats = async (
  filter: Record<string, unknown> = {},
) => {
  const byStatus = await Project.aggregate([
    {
      $match: {
        isDeleted: { $ne: true },
        status: { $ne: "CANCELLED" },
        ...filter,
      },
    },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const result = {
    total: 0,
    Planning: 0,
    InProgress: 0,
    QaTesting: 0,
    OnHold: 0,
    Completed: 0,
    DoneDue: 0,
    Delivered: 0,
  };

  byStatus.forEach((s: { _id: string; count: number }) => {
    switch (s._id) {
      case "PLANNING":
        result.Planning = s.count;
        break;
      case "IN_PROGRESS":
        result.InProgress = s.count;
        break;
      case "QA_TESTING":
        result.QaTesting = s.count;
        break;
      case "ON_HOLD":
        result.OnHold = s.count;
        break;
      case "COMPLETED":
        result.Completed = s.count;
        break;
      case "DONE_DUE":
        result.DoneDue = s.count;
        break;
      case "DELIVERED":
        result.Delivered = s.count;
        break;
    }

    result.total += s.count;
  });

  return result;
};

/**
 * Get projects assigned to the logged-in developer.
 * Supports filter, search, sort, pagination and status stats (same as getProjects).
 * Default sort: priority ascending (1 = highest).
 */
const getMyAssignedProjects = async (
  decodedToken: JwtPayload,
  query: Record<string, string>,
) => {
  assertValidObjectId(decodedToken.userId, "User ID");
  const developerId = toObjectId(decodedToken.userId);

  const cleanQuery = sanitizeQuery(query);
  DEVELOPER_BLOCKED_QUERY_KEYS.forEach((key) => delete cleanQuery[key]);
  stripValueQueryForRole(cleanQuery, decodedToken);

  const dateFilterObj = buildDateFilter(cleanQuery);

  if (!cleanQuery.sort) {
    cleanQuery.sort = "priority";
  }

  const baseFilter: Record<string, any> = {
    developers: developerId,
    isDeleted: false,
    ...dateFilterObj,
  };

  const queryBuilder = new QueryBuilder(
    Project.find(baseFilter),
    cleanQuery,
  );

  const projectsQuery = queryBuilder
    .filter()
    .search(projectSearchableFields)
    .sort()
    .fields()
    .paginate();

  const statsFilter = new QueryBuilder(
    Project.find(baseFilter),
    { ...cleanQuery },
  )
    .filter()
    .search(projectSearchableFields)
    .build()
    .cast(Project);

  // Distinct clients of this developer's projects (for the client filter dropdown)
  const getClientOptions = async () => {
    const clientIds = await Project.find({
      developers: developerId,
      isDeleted: false,
    }).distinct("client");

    return Client.find({ _id: { $in: clientIds } })
      .select("firstName lastName")
      .lean();
  };

  const [data, meta, stats, clients] = await Promise.all([
    projectsQuery
      .build()
      .select(DEVELOPER_HIDDEN_FIELDS)
      .populate(developerPopulateOptions),

    queryBuilder.getMeta(),
    getDeveloperStatusStats(statsFilter),
    getClientOptions(),
  ]);

  return {
    data: sanitizeProjectsForRole(data, decodedToken),
    meta,
    stats: { ...stats, clients },
  };
};

/**
 * Commissions of the logged-in staff member. Deliberately returns only the commission
 * figures: no project value, payment lines or accounts.
 */
const getMyCommissions = async (decodedToken: JwtPayload) => {
  assertValidObjectId(decodedToken.userId, "User ID");

  const userId = toObjectId(decodedToken.userId);
  const paidProjectIds = await CommissionPayment.distinct("project", {
    user: userId,
    isReversed: false,
  });

  // A trashed project stays visible only while this person has been paid for it
  const projects = await Project.find({
    commissionUser: userId,
    $or: [{ isDeleted: false }, { _id: { $in: paidProjectIds } }],
  })
    .select("name status startDate client budget payments commissionPercentage isDeleted")
    .populate({ path: "client", select: "firstName lastName" })
    .sort({ startDate: -1 })
    .lean();

  const paidMap = await getPaidCommissionByProject(
    projects.map((project) => project._id as Types.ObjectId),
  );

  const data = projects.map((project) => {
    const client = project.client as unknown as {
      firstName?: string;
      lastName?: string;
    } | null;

    return {
      _id: project._id,
      name: project.name,
      status: project.status,
      startDate: project.startDate,
      clientName: [client?.firstName, client?.lastName].filter(Boolean).join(" "),
      commissionPercentage: project.commissionPercentage ?? 0,
      ...computeCommissionLedger(project, paidMap.get(String(project._id))),
    };
  });

  const sum = (key: "commissionAmount" | "earnedAmount" | "paidAmount" | "dueAmount") =>
    Math.round(data.reduce((total, row) => total + row[key], 0) * 100) / 100;

  return {
    data,
    stats: {
      totalProjects: data.length,
      totalCommission: sum("commissionAmount"),
      totalEarned: sum("earnedAmount"),
      totalPaid: sum("paidAmount"),
      totalDue: sum("dueAmount"),
    },
  };
};

/**
 * Changes only the status. Managers and admins may change any project,
 * everyone else only the projects they are assigned to.
 */
const updateProjectStatus = async (
  projectId: string,
  status: ProjectStatus,
  decodedToken: JwtPayload,
) => {
  assertValidObjectId(projectId, "Project ID");

  const { userId } = decodedToken;
  // project:update is seeded to SUPER_ADMIN/ADMIN/MANAGER — anyone else may
  // only touch projects they are assigned to.
  const canChangeAny = hasPermission(decodedToken, "project:update");

  const filter: Record<string, unknown> = { _id: projectId, isDeleted: false };
  if (!canChangeAny) {
    assertValidObjectId(userId, "User ID");
    filter.developers = toObjectId(userId);
  }

  const project = await Project.findOneAndUpdate(
    filter,
    { status },
    { new: true, runValidators: true },
  ).select("name status");

  if (!project) {
    throw new AppError(httpStatus.NOT_FOUND, "Project not found.");
  }

  return { data: { _id: project._id, name: project.name, status: project.status } };
};

/**
 * Get Project By ID
 */
// const getProjectById = async (
//   projectId: string,
// ) => {
//   const project =
//     await assertProjectExists(projectId);

//   await project.populate(populateOptions);

//   return {
//     data: project,
//   };
// };


const getProjectById = async (
  projectId: string,
  decodedToken?: JwtPayload,
) => {
  // Managers (without project:value:view) get the restricted view.
  if (decodedToken?.role === Role.MANAGER && !canViewProjectValue(decodedToken)) {
    assertValidObjectId(projectId, "Project ID");

    const managerProject = await Project.findOne({
      _id: projectId,
      isDeleted: false,
    })
      .select(MANAGER_HIDDEN_FIELDS)
      .populate(managerPopulateOptions);

    if (!managerProject) {
      throw new AppError(httpStatus.NOT_FOUND, "Project not found.");
    }

    return { data: sanitizeProjectForRole(managerProject, decodedToken) };
  }

  // Everyone below the value viewers may only open projects they are assigned to
  if (!canViewProjectValue(decodedToken)) {
    assertValidObjectId(projectId, "Project ID");
    assertValidObjectId(decodedToken?.userId, "User ID");

    const assignedProject = await Project.findOne({
      _id: projectId,
      developers: toObjectId(decodedToken!.userId),
      isDeleted: false,
    })
      .select(DEVELOPER_HIDDEN_FIELDS)
      .populate(developerPopulateOptions);

    if (!assignedProject) {
      throw new AppError(httpStatus.NOT_FOUND, "Project not found.");
    }

    return { data: sanitizeProjectForRole(assignedProject, decodedToken) };
  }

  const project = await assertProjectExists(projectId);

  await project.populate(populateOptions);

  return {
    data: sanitizeProjectForRole(project, decodedToken),
  };
};
// const updateProject = async (
//   projectId: string,
//   payload: Partial<IProject>,
// ) => {
//   // -----------------------------
//   // Validation
//   // -----------------------------

//   const existingProject =
//     await assertProjectExists(projectId);

//   if (payload.client) {
//     await assertClientExists(
//       payload.client.toString(),
//       "Client ID",
//     );
//   }

//   if (payload.projectManager) {
//     await assertUserExists(
//       payload.projectManager.toString(),
//       "Project manager ID",
//     );
//   }

//   if (payload.developers?.length) {
//     await Promise.all(
//       payload.developers.map((developer) =>
//         assertUserExists(
//           developer.toString(),
//           "Developer ID",
//         ),
//       ),
//     );
//   }

//   // if (payload.payments !== undefined) {
//   //   await validatePayments(
//   //     payload.payments as IPayment[],
//   //   );
//   // }
//   if (payload.payments !== undefined) {
//     await validatePayments(
//       payload.payments as IPayment[],
//       existingProject.payments ?? [],
//     );
//   }

//   const currentProject =
//     payload.priority !== undefined
//       ? await Project.findById(projectId).select("priority")
//       : null;

//   const {
//     isDeleted,
//     deletedAt,
//     deletedBy,
//     ...safePayload
//   } = payload;

//   // payments sanitize
//   if (safePayload.payments !== undefined) {
//     safePayload.payments = sanitizePayments(
//       safePayload.payments as IPayment[],
//     );
//   }


//   // -----------------------------
//   // Transaction
//   // -----------------------------

//   const session = await mongoose.startSession();

//   try {
//     let updatedProject;

//     await session.withTransaction(async () => {
//       // Priority reorder
//       if (
//         payload.priority !== undefined &&
//         currentProject?.priority !== payload.priority
//       ) {
//         await reorderPriority(
//           payload.priority,
//           currentProject?.priority,
//           projectId,
//           session,
//         );
//       }

//       // Update project
//       updatedProject =
//         await Project.findOneAndUpdate(
//           {
//             _id: projectId,
//             isDeleted: false,
//           },
//           safePayload,
//           {
//             new: true,
//             runValidators: true,
//             session,
//           },
//         );

//       if (!updatedProject) {
//         throw new AppError(
//           httpStatus.NOT_FOUND,
//           "Project not found.",
//         );
//       }

//       // Update financial account balance
//       if (payload.payments !== undefined) {
//         // await applyBalanceDiff(
//         //   existingProject.payments ?? [],
//         //   updatedProject.payments ?? [],
//         //   session,
//         // );
//         await applyBalanceDiff(
//           existingProject.payments ?? [],
//           updatedProject.payments ?? [],
//           session,
//           { projectId },
//         );
//       }
//     });

//     // Populate AFTER transaction
//     const populatedProject =
//       await Project.findById(
//         updatedProject!._id,
//       ).populate(populateOptions);

//     return {
//       data: populatedProject,
//     };
//   } finally {
//     await session.endSession();
//   }
// };


/**
 * Soft Delete / Move To Trash
 */
// const softDeleteProject = async (
//   projectId: string,
//   decodedToken: JwtPayload,
// ) => {
//   await assertProjectExists(projectId);

//   const updatedProject =
//     await Project.findOneAndUpdate(
//       {
//         _id: projectId,
//         isDeleted: false,
//       },
//       {
//         isDeleted: true,
//         isActive: false,
//         deletedAt: new Date(),
//         deletedBy: toObjectId(decodedToken.userId),
//       },
//       {
//         new: true,
//         runValidators: true,
//       },
//     ).populate(populateOptions);

//   if (!updatedProject) {
//     throw new AppError(
//       httpStatus.NOT_FOUND,
//       "Project not found.",
//     );
//   }

//   return {
//     data: updatedProject,
//   };
// };

const softDeleteProject = async (
  projectId: string,
  decodedToken: JwtPayload,
) => {
  const project = await assertProjectExists(projectId);

  const session = await mongoose.startSession();

  try {
    let updatedProject;

    await session.withTransaction(async () => {
      // await applyBalanceDiff(project.payments ?? [], [], session);
      await applyBalanceDiff(project.payments ?? [], [], session, {
        projectId,
        userId: decodedToken.userId,
        note: "Project moved to trash",
      });

      updatedProject = await Project.findOneAndUpdate(
        {
          _id: projectId,
          isDeleted: false,
        },
        {
          isDeleted: true,
          isActive: false,
          balanceReversed: true,
          deletedAt: new Date(),
          deletedBy: toObjectId(decodedToken.userId),
        },
        {
          new: true,
          runValidators: true,
          session,
        },
      );

      if (!updatedProject) {
        throw new AppError(
          httpStatus.NOT_FOUND,
          "Project not found.",
        );
      }
    });

    const populatedProject = await Project.findById(
      updatedProject!._id,
    ).populate(populateOptions);

    return {
      data: populatedProject,
    };
  } finally {
    await session.endSession();
  }
};

const restoreProject = async (
  projectId: string,
) => {
  assertValidObjectId(projectId, "Project ID");

  const project = await Project.findOne({
    _id: projectId,
    isDeleted: true,
  });

  if (!project) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "Deleted project not found.",
    );
  }

  const session = await mongoose.startSession();

  try {
    let updatedProject;

    await session.withTransaction(async () => {
      if (project.balanceReversed) {
        // await applyBalanceDiff([], project.payments ?? [], session);
        await applyBalanceDiff([], project.payments ?? [], session, {
          projectId,
          note: "Project restored",
        });
      }

      updatedProject = await Project.findByIdAndUpdate(
        projectId,
        {
          isDeleted: false,
          isActive: true,
          balanceReversed: false,
          deletedAt: null,
          deletedBy: null,
        },
        {
          new: true,
          runValidators: true,
          session,
        },
      );
    });

    const populatedProject = await Project.findById(
      updatedProject!._id,
    ).populate(populateOptions);

    return {
      data: populatedProject,
    };
  } finally {
    await session.endSession();
  }
};

/**
 * Generate + Send Invoice Email (PDF generated on frontend, sent here as base64)
 */
const sendProjectInvoice = async (
  projectId: string,
  pdfBase64: string,
) => {
  const project = await assertProjectExists(projectId);
  await project.populate([
    { path: "client", select: "firstName lastName email" },
  ]);

  const client = project.client as unknown as {
    firstName?: string;
    lastName?: string;
    email?: string;
  };

  if (!client?.email) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Client does not have an email address on file.",
    );
  }

  const pdfBuffer = Buffer.from(pdfBase64, "base64");

  await sendMail({
    to: client.email,
    subject: `Invoice for ${project.name}`,
    html: `
      <p>Dear ${client.firstName ?? "Client"},</p>
      <p>Please find attached the invoice for your project <strong>${project.name}</strong>.</p>
      <p>Thank you for your business.</p>
    `,
    attachments: [
      {
        filename: `Invoice-${project.name.replace(/\s+/g, "-")}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });

  return { data: { sent: true } };
};

const permanentlyDeleteProject = async (
  projectId: string,
  decodedToken: JwtPayload,
) => {
  // Must match the route's permission and the frontend trash page check.
  // project:delete:permanent is seeded to SUPER_ADMIN/ADMIN.
  if (!hasPermission(decodedToken, "project:delete:permanent")) {
    throw new AppError(
      httpStatus.FORBIDDEN,
      "Only a Super Admin or Admin can permanently delete a project.",
    );
  }

  assertValidObjectId(projectId, "Project ID");

  const project = await Project.findOne({
    _id: projectId,
    isDeleted: true,
  });

  if (!project) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Only already soft-deleted projects can be permanently deleted.",
    );
  }

  if (await hasPaidCommission(projectId)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Commission has been paid for this project. Reverse those payments before deleting it permanently.",
    );
  }

  const deletedPriority = project.priority;

  await Project.findByIdAndDelete(projectId);

  // Close the gap left in the priority order: every remaining project
  // ranked below the deleted one shifts UP by one.
  if (deletedPriority !== undefined && deletedPriority !== null) {
    await shiftPriorities({ priority: { $gt: deletedPriority } }, -1);
  }

  return { data: null };
};

export const ProjectServices = {
  createProject,
  getProjects,
  getDeletedProjects,
  getProjectById,
  updateProject,
  deleteProjectPayment,
  updateProjectStatus,
  softDeleteProject,
  restoreProject,
  sendProjectInvoice,
  permanentlyDeleteProject,
  getMyAssignedProjects,
  getMyCommissions,
};