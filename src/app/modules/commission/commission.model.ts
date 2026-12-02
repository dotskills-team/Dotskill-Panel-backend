import { model, Schema, Types } from "mongoose";

/** One commission payout. A wrong payment is reversed, never deleted, so history stays. */
export interface ICommissionPayment {
  _id?: Types.ObjectId;
  project: Types.ObjectId;
  /** The staff member who was paid */
  user: Types.ObjectId;
  amount: number;
  financialAccountId: Types.ObjectId;
  paymentDate: Date;
  note?: string;
  recordedBy: Types.ObjectId;
  isReversed: boolean;
  reversedAt?: Date | null;
  reversedBy?: Types.ObjectId | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const commissionPaymentSchema = new Schema<ICommissionPayment>(
  {
    project: { type: Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    amount: { type: Number, required: true, min: [0.01, "Amount must be greater than 0"] },
    financialAccountId: { type: Schema.Types.ObjectId, ref: "FinancialAccount", required: true },
    paymentDate: { type: Date, required: true, index: true },
    note: { type: String, trim: true, default: "" },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    isReversed: { type: Boolean, default: false },
    reversedAt: { type: Date, default: null },
    reversedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false },
);

export const CommissionPayment = model<ICommissionPayment>(
  "CommissionPayment",
  commissionPaymentSchema,
);
