import httpStatus from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import mongoose, { Types } from "mongoose";

import AppError from "../../errorHelpers/appError";
import { Project } from "../project/project.model";
import { computeCommissionLedger, roundMoney } from "../project/project.commission.utils";
import { applyAccountChange } from "../transaction/ledger.service";
import { TRANSACTION_TYPE } from "../transaction/transaction.constant";
import { CommissionPayment } from "./commission.model";
import { getPaidCommissionByProject } from "./commission.query";
import { PayCommissionInput } from "./commission.validation";

const PERSON_FIELDS = "firstName lastName email";

type PopulatedPerson = {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  email?: string;
} | null;

const assertValidObjectId = (id: string, label: string) => {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${label}.`);
  }
};

/** Every commission in the company, with its payment history. */
const getCommissions = async () => {
  const paidProjectIds = await CommissionPayment.distinct("project", { isReversed: false });

  // A trashed project stays listed while it has paid money, so that money is never hidden
  const projects = await Project.find({
    $or: [
      { commissionUser: { $ne: null }, isDeleted: false },
      { _id: { $in: paidProjectIds } },
    ],
  })
    .select("name status startDate client budget payments commissionUser commissionPercentage isDeleted")
    .populate({ path: "client", select: "firstName lastName" })
    .populate({ path: "commissionUser", select: PERSON_FIELDS })
    .sort({ startDate: -1 })
    .lean();

  const projectIds = projects.map((project) => project._id as Types.ObjectId);

  const [paidMap, history] = await Promise.all([
    getPaidCommissionByProject(projectIds),
    CommissionPayment.find({ project: { $in: projectIds } })
      .populate({ path: "user", select: PERSON_FIELDS })
      .populate({ path: "recordedBy", select: PERSON_FIELDS })
      .populate({ path: "reversedBy", select: PERSON_FIELDS })
      .populate({ path: "financialAccountId", select: "accountName" })
      .sort({ paymentDate: -1, createdAt: -1 })
      .lean(),
  ]);

  const data = projects.map((project) => {
    const id = String(project._id);
    const client = project.client as unknown as PopulatedPerson;

    return {
      projectId: id,
      projectName: project.name,
      status: project.status,
      startDate: project.startDate,
      isDeleted: Boolean(project.isDeleted),
      clientName: [client?.firstName, client?.lastName].filter(Boolean).join(" "),
      staff: (project.commissionUser as unknown as PopulatedPerson) ?? null,
      projectValue: project.budget ?? 0,
      commissionPercentage: project.commissionPercentage ?? 0,
      ...computeCommissionLedger(project, paidMap.get(id)),
      history: history.filter((payment) => String(payment.project) === id),
    };
  });

  const sum = (key: "commissionAmount" | "earnedAmount" | "paidAmount" | "dueAmount" | "remainingAmount") =>
    roundMoney(data.reduce((total, row) => total + row[key], 0));

  return {
    data,
    stats: {
      totalCommission: sum("commissionAmount"),
      totalEarned: sum("earnedAmount"),
      totalPaid: sum("paidAmount"),
      totalDue: sum("dueAmount"),
      totalRemaining: sum("remainingAmount"),
    },
  };
};

const payCommission = async (
  projectId: string,
  payload: PayCommissionInput,
  decodedToken: JwtPayload,
) => {
  assertValidObjectId(projectId, "Project ID");
  assertValidObjectId(payload.financialAccountId, "Financial Account ID");

  const amount = roundMoney(payload.amount);
  const session = await mongoose.startSession();

  try {
    const paymentId = new Types.ObjectId();

    await session.withTransaction(async () => {
      // Writing to the project first makes two payments made at the same time conflict,
      // so the second one is retried and sees the first. This keeps the limit safe.
      const project = await Project.findOneAndUpdate(
        { _id: projectId, isDeleted: false, commissionUser: { $ne: null } },
        { $set: { updatedAt: new Date() } },
        { new: true, session },
      ).lean();

      if (!project?.commissionUser) {
        throw new AppError(httpStatus.NOT_FOUND, "No commission found for this project.");
      }

      const paidMap = await getPaidCommissionByProject([project._id as Types.ObjectId], session);
      const { remainingAmount } = computeCommissionLedger(project, paidMap.get(projectId));

      if (amount > remainingAmount) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          remainingAmount > 0
            ? `Payment cannot exceed the remaining commission of ${remainingAmount}.`
            : "This commission is already fully paid.",
        );
      }

      await applyAccountChange({
        accountId: payload.financialAccountId,
        amount: -amount,
        type: TRANSACTION_TYPE.COMMISSION,
        date: payload.paymentDate,
        note: payload.note || `Commission payment: ${project.name}`,
        refModel: "CommissionPayment",
        refId: paymentId,
        userId: decodedToken.userId,
        session,
        requireActive: true,
      });

      await CommissionPayment.create(
        [
          {
            _id: paymentId,
            project: project._id,
            user: project.commissionUser,
            amount,
            financialAccountId: new Types.ObjectId(payload.financialAccountId),
            paymentDate: new Date(payload.paymentDate),
            note: payload.note ?? "",
            recordedBy: new Types.ObjectId(decodedToken.userId),
          },
        ],
        { session },
      );
    });

    return { data: await CommissionPayment.findById(paymentId) };
  } finally {
    await session.endSession();
  }
};

/** Undoes a wrong payment: the money goes back to the account it came from. */
const reverseCommissionPayment = async (paymentId: string, decodedToken: JwtPayload) => {
  assertValidObjectId(paymentId, "Payment ID");

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      // The isReversed filter stops the same payment being refunded twice
      const payment = await CommissionPayment.findOneAndUpdate(
        { _id: paymentId, isReversed: false },
        {
          isReversed: true,
          reversedAt: new Date(),
          reversedBy: new Types.ObjectId(decodedToken.userId),
        },
        { new: true, session },
      );

      if (!payment) {
        throw new AppError(
          httpStatus.NOT_FOUND,
          "Payment not found or already reversed.",
        );
      }

      await applyAccountChange({
        accountId: payment.financialAccountId,
        amount: payment.amount,
        type: TRANSACTION_TYPE.COMMISSION,
        isReversal: true,
        note: "Commission payment reversed",
        refModel: "CommissionPayment",
        refId: payment._id,
        userId: decodedToken.userId,
        session,
      });
    });

    return { data: await CommissionPayment.findById(paymentId) };
  } finally {
    await session.endSession();
  }
};

export const CommissionServices = {
  getCommissions,
  payCommission,
  reverseCommissionPayment,
};
