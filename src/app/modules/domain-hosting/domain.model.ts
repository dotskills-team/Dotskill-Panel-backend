import { Schema, model } from "mongoose";
import { IDomain } from "./domain-hosting.interface";
import {
  AccountOwner,
  DEFAULT_CURRENCY,
  PaidBy,
  RenewalStatus,
} from "./domain-hosting.constant";
import { encryptedSecretSchema } from "./encrypted-secret.schema";
import { serviceCustomerSchema } from "./service-customer.schema";

const domainSchema = new Schema<IDomain>(
  {
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      default: null,
      index: true,
    },
    client: {
      type: Schema.Types.ObjectId,
      ref: "Client",
      default: null,
      index: true,
    },
    clientName: { type: String, trim: true, default: "" },
    customer: { type: serviceCustomerSchema, default: null },
    accountOwner: { type: String, enum: Object.values(AccountOwner), default: AccountOwner.COMPANY },
    vat: { type: Number, min: 0, default: 0 },
    termMonths: { type: Number, min: 1, max: 120, default: null },

    domainName: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    registrar: { type: String, trim: true, default: "" },
    registrarUrl: { type: String, trim: true, default: "" },

    purchaseDate: { type: Date, default: null },
    expiryDate: {
      type: Date,
      default: null,
      index: true,
    },

    purchasePrice: { type: Number, min: 0, default: 0 },
    renewalPrice: { type: Number, min: 0, default: 0 },
    currency: { type: String, trim: true, uppercase: true, default: DEFAULT_CURRENCY },
    paidBy: {
      type: String,
      enum: Object.values(PaidBy),
      default: PaidBy.COMPANY,
    },

    autoRenew: { type: Boolean, default: false },
    nameservers: { type: [String], default: [] },
    dnsNotes: { type: String, trim: true, default: "" },
    whoisPrivacy: { type: Boolean, default: false },

    credentials: {
      loginUrl: { type: String, trim: true, default: "" },
      username: { type: String, trim: true, default: "" },
      passwordEncrypted: { type: encryptedSecretSchema, default: null },
      twoFactorNote: { type: String, trim: true, default: "" },
    },

    status: {
      type: String,
      enum: Object.values(RenewalStatus),
      default: RenewalStatus.ACTIVE,
      index: true,
    },
    notes: { type: String, trim: true, default: "" },

    lastRenewedAt: { type: Date, default: null },
    lastPaidAmount: { type: Number, min: 0, default: 0 },

    contactedAt: { type: Date, default: null },
    contactedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    contactedExpiry: { type: Date, default: null },

    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false },
);

// A domain name can only be saved once; records without a name are not compared.
domainSchema.index(
  { domainName: 1 },
  { name: "domainName_unique_if_set", unique: true, partialFilterExpression: { domainName: { $gt: "" } } },
);

// Compound index for the overview / reminder queries (status + nearest expiry)
domainSchema.index({ status: 1, expiryDate: 1 });

export const Domain = model<IDomain>("Domain", domainSchema);
