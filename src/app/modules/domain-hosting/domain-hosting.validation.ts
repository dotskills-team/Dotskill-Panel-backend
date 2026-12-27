import { z } from "zod";
import {
  AccountOwner,
  BillingCycle,
  ContactMethod,
  HostingType,
  PaidBy,
  RenewalStatus,
  TargetType,
} from "./domain-hosting.constant";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid ID");

/** Dates arrive as ISO strings from the frontend. */
const dateString = z
  .string()
  .min(1, "Date is required")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date");

const optionalDate = dateString.nullable().optional();

// Domain names: "example.com", "shop.example.co.uk" (letters, digits, hyphens)
const domainNamePattern = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.[a-z0-9-]{1,63}(?<!-))+$/;

const priceField = z.number().min(0, "Price cannot be negative").max(1_000_000_000).optional();

const currencyField = z
  .string()
  .trim()
  .toUpperCase()
  .min(3, "Currency code must be 3 letters")
  .max(5)
  .optional();

const customerSchema = z.object({
  name: z.string().trim().max(150).optional(),
  contactPerson: z.string().trim().max(150).optional(),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().max(200).optional(),
});

/** Fields shared by domains and hosting. `customer` is used when there is no project. */
const serviceFields = {
  project: objectId.nullable().optional(),
  customer: customerSchema.nullable().optional(),
  accountOwner: z.nativeEnum(AccountOwner).optional(),
  vat: priceField,
  termMonths: z.number().int().min(1).max(120).nullable().optional(),
};

/* -------------------------------------------------------------------------- */
/* Domain                                                                     */
/* -------------------------------------------------------------------------- */

const domainCredentialsSchema = z
  .object({
    loginUrl: z.string().trim().max(500).optional(),
    username: z.string().trim().max(200).optional(),
    /** Plain text. Encrypted before it is stored. Empty string clears the stored password. */
    password: z.string().max(500).optional(),
    twoFactorNote: z.string().trim().max(500).optional(),
  })
  .optional();

const domainBaseSchema = z.object({
  ...serviceFields,
  domainName: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .refine((v) => v === "" || domainNamePattern.test(v), "Enter a valid domain name, e.g. example.com")
    .optional(),
  registrar: z.string().trim().max(150).optional(),
  registrarUrl: z.string().trim().max(500).optional(),
  purchaseDate: optionalDate,
  expiryDate: optionalDate,
  purchasePrice: priceField,
  renewalPrice: priceField,
  currency: currencyField,
  paidBy: z.nativeEnum(PaidBy).optional(),
  autoRenew: z.boolean().optional(),
  nameservers: z.array(z.string().trim().max(255)).max(10).optional(),
  dnsNotes: z.string().trim().max(2000).optional(),
  whoisPrivacy: z.boolean().optional(),
  credentials: domainCredentialsSchema,
  status: z.nativeEnum(RenewalStatus).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const updateDomainZodSchema = domainBaseSchema.partial();

/* -------------------------------------------------------------------------- */
/* Hosting                                                                    */
/* -------------------------------------------------------------------------- */

const hostingCredentialSchema = z.object({
  /** Present for existing rows so their stored password is kept when not re-typed. */
  _id: objectId.optional(),
  label: z.string().trim().min(1, "Credential label is required").max(100),
  loginUrl: z.string().trim().max(500).optional(),
  username: z.string().trim().max(200).optional(),
  /** Plain text. Encrypted before it is stored. Omit to keep, empty string to clear. */
  password: z.string().max(500).optional(),
  port: z.number().int().min(1).max(65535).nullable().optional(),
  note: z.string().trim().max(500).optional(),
});

const hostingBaseSchema = z.object({
  ...serviceFields,
  linkedDomains: z.array(objectId).max(50).optional(),
  hostingType: z.nativeEnum(HostingType).optional(),
  provider: z.string().trim().max(150).optional(),
  planName: z.string().trim().max(150).optional(),
  serverLocation: z.string().trim().max(150).optional(),
  serverIp: z.string().trim().max(100).optional(),
  controlPanel: z.string().trim().max(100).optional(),
  controlPanelUrl: z.string().trim().max(500).optional(),
  purchaseDate: optionalDate,
  expiryDate: optionalDate,
  billingCycle: z.nativeEnum(BillingCycle).optional(),
  purchasePrice: priceField,
  renewalPrice: priceField,
  currency: currencyField,
  paidBy: z.nativeEnum(PaidBy).optional(),
  credentials: z.array(hostingCredentialSchema).max(20).optional(),
  status: z.nativeEnum(RenewalStatus).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const updateHostingZodSchema = hostingBaseSchema.partial();

/* -------------------------------------------------------------------------- */
/* Combined create: one form for a domain, a hosting, or both                 */
/* -------------------------------------------------------------------------- */

const ownFields = { project: true, customer: true } as const;

export const createRecordsZodSchema = z
  .object({
    project: objectId.nullable().optional(),
    customer: customerSchema.nullable().optional(),
    domain: domainBaseSchema.omit(ownFields).optional(),
    hosting: hostingBaseSchema.omit(ownFields).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.domain || v.hosting, { message: "Add a domain, a hosting or both", path: ["domain"] });

/* -------------------------------------------------------------------------- */
/* Renewal, logs                                                              */
/* -------------------------------------------------------------------------- */

export const renewZodSchema = z.object({
  newExpiryDate: dateString,
  /** Status after renewal. Defaults to "renewed". */
  status: z.enum([RenewalStatus.ACTIVE, RenewalStatus.RENEWED]).optional(),
  amountPaid: z.number().min(0, "Amount cannot be negative").max(1_000_000_000).optional(),
  contactMethod: z.nativeEnum(ContactMethod).optional(),
  note: z.string().trim().max(1000).optional(),
});

/** "renewed" is only created through the renew endpoint, never as a plain log. */
export const addLogZodSchema = z.object({
  action: z.enum(["client_contacted", "reminder_sent", "note"]),
  contactMethod: z.nativeEnum(ContactMethod).optional(),
  note: z.string().trim().max(1000).optional(),
});

/** Ticks or unticks "client contacted" on every record of one row. */
export const setContactedZodSchema = z.object({
  records: z.array(z.object({ type: z.nativeEnum(TargetType), id: objectId })).min(1).max(50),
  contacted: z.boolean(),
  contactMethod: z.nativeEnum(ContactMethod).optional(),
  note: z.string().trim().max(1000).optional(),
});

export type SetContactedInput = z.infer<typeof setContactedZodSchema>;
export type CreateRecordsInput = z.infer<typeof createRecordsZodSchema>;
export type CreateDomainInput = z.infer<typeof domainBaseSchema>;
export type UpdateDomainInput = z.infer<typeof updateDomainZodSchema>;
export type CreateHostingInput = z.infer<typeof hostingBaseSchema>;
export type UpdateHostingInput = z.infer<typeof updateHostingZodSchema>;
export type RenewInput = z.infer<typeof renewZodSchema>;
export type AddLogInput = z.infer<typeof addLogZodSchema>;
