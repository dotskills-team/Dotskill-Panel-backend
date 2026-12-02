import { IPayment, PaymentCategory, ProjectStatus } from "./project.interface";
import { isReceivedPayment } from "./project.payment.utils";

/**
 * Single source of truth for staff commission figures.
 *
 * - Total commission: budget x percentage.
 * - Earned: the share of the money actually received for the project
 *   (COMPLETE and ADVANCED lines). Maintenance fees are not part of the project
 *   value, so they earn nothing. Overpayment never pushes earned above the total.
 * - Pending: total - earned.
 * - Cancelled projects: nothing more is expected, so total = earned.
 *
 * Figures are calculated on read, so they always follow the latest budget and payments.
 */

export interface CommissionInput {
  budget?: number | null;
  commissionPercentage?: number | null;
  payments?: Partial<IPayment>[] | null;
  status?: string;
}

export interface CommissionFigures {
  commissionAmount: number;
  earnedAmount: number;
  pendingAmount: number;
}

export const roundMoney = (value: number) => Math.round(value * 100) / 100;

export type CommissionPayState = "UNPAID" | "PARTIAL" | "PAID";

export interface CommissionLedger extends CommissionFigures {
  paidAmount: number;
  /** Total - paid: the most that can still be paid */
  remainingAmount: number;
  /** Earned but not paid yet */
  dueAmount: number;
  payState: CommissionPayState;
}

/**
 * Commission figures together with what has already been paid out.
 * A project in the trash expects nothing more: only the money already paid counts.
 */
export const computeCommissionLedger = (
  project: CommissionInput & { isDeleted?: boolean },
  paid = 0,
): CommissionLedger => {
  const paidAmount = roundMoney(paid);
  const figures = project.isDeleted
    ? { commissionAmount: paidAmount, earnedAmount: paidAmount, pendingAmount: 0 }
    : computeCommission(project);

  const remainingAmount = Math.max(0, roundMoney(figures.commissionAmount - paidAmount));
  const dueAmount = Math.max(0, roundMoney(figures.earnedAmount - paidAmount));

  let payState: CommissionPayState = "UNPAID";
  if (paidAmount > 0) payState = remainingAmount > 0 ? "PARTIAL" : "PAID";

  return { ...figures, paidAmount, remainingAmount, dueAmount, payState };
};

export const computeCommission = ({
  budget,
  commissionPercentage,
  payments,
  status,
}: CommissionInput): CommissionFigures => {
  const value = Math.max(0, Number(budget) || 0);
  const rate = (Number(commissionPercentage) || 0) / 100;

  const received = (payments ?? [])
    .filter((p) => isReceivedPayment(p) && p.category !== PaymentCategory.MAINTENANCE)
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const earnedAmount = roundMoney(Math.min(received, value) * rate);
  const commissionAmount =
    status === ProjectStatus.CANCELLED ? earnedAmount : roundMoney(value * rate);

  return {
    commissionAmount,
    earnedAmount,
    pendingAmount: roundMoney(commissionAmount - earnedAmount),
  };
};
