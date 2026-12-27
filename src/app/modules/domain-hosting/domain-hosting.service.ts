/* eslint-disable @typescript-eslint/no-explicit-any */
import httpStatus from "http-status-codes";
import mongoose, { Model, Types } from "mongoose";
import { addDays, endOfDay, startOfDay } from "date-fns";

import AppError from "../../errorHelpers/appError";
import { hasPermission } from "../../utils/permissions";
import { Client } from "../clients/client.model";
import { Project } from "../project/project.model";
import {
  AccountOwner,
  BillingCycle,
  DEFAULT_CURRENCY,
  EXPIRING_SOON_DAYS,
  HostingType,
  PaidBy,
  RenewalAction,
  RenewalStatus,
  TargetType,
} from "./domain-hosting.constant";
import {
  AddLogInput,
  CreateDomainInput,
  CreateHostingInput,
  CreateRecordsInput,
  RenewInput,
  SetContactedInput,
  UpdateDomainInput,
  UpdateHostingInput,
} from "./domain-hosting.validation";
import { IDomainCredentials, IHostingCredential } from "./domain-hosting.interface";
import { Domain } from "./domain.model";
import { Hosting } from "./hosting.model";
import { RenewalLog } from "./renewal-log.model";
import { CredentialAuditLog } from "./credential-audit-log.model";
import { ReminderNotification } from "./reminder-notification.model";
import {
  decryptSecret,
  encryptSecret,
  MASKED_PASSWORD,
} from "../../utils/credentialCrypto";
import { getDaysLeft } from "./domain-hosting.utils";
import { groupRows, isContacted, isRowContacted } from "./domain-hosting.records";

/** The logged-in user, taken from the access token. */
export interface DomainHostingActor {
  userId: string;
  role: string;
  /** Permission snapshot attached by checkAuth; used by hasPermission(). */
  permissions?: string[];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

/** Converts a validated 24-character hex string into a Mongo ObjectId. */
const toId = (value: string) => new Types.ObjectId(value);

const assertObjectId = (value: string, label = "ID") => {
  if (!OBJECT_ID_PATTERN.test(value)) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${label}`);
  }
};

const getModel = (type: TargetType): Model<any> =>
  type === TargetType.DOMAIN ? Domain : Hosting;

// domain-hosting:reveal is seeded to SUPER_ADMIN/ADMIN (the legacy CREDENTIAL_ROLES).
const canSeeCredentials = (actor: DomainHostingActor) =>
  hasPermission(actor, "domain-hosting:reveal");

const toDate = (value?: string | null): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return new Date(value);
};

/** Drops keys whose value is undefined so they never overwrite stored data. */
const withoutUndefined = <T extends Record<string, unknown>>(input: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * Status is derived from the expiry date, except that cancelled items stay cancelled
 * and an explicitly renewed item stays "renewed" until it enters the 30-day window.
 */
export const deriveStatus = (
  current: RenewalStatus,
  expiryDate: Date | null | undefined,
  now: Date = new Date(),
): RenewalStatus => {
  if (current === RenewalStatus.CANCELLED) return RenewalStatus.CANCELLED;

  const daysLeft = getDaysLeft(expiryDate, now);
  if (daysLeft === null) return RenewalStatus.ACTIVE;

  if (daysLeft < 0) return RenewalStatus.EXPIRED;
  if (daysLeft <= EXPIRING_SOON_DAYS) return RenewalStatus.EXPIRING_SOON;
  if (current === RenewalStatus.RENEWED) return RenewalStatus.RENEWED;

  return RenewalStatus.ACTIVE;
};

/** Looks up the project and returns its client id and a client name snapshot. */
const resolveProject = async (projectId: string) => {
  const project = await Project.findOne({ _id: projectId, isDeleted: false })
    .select("client")
    .lean();

  if (!project) {
    throw new AppError(httpStatus.NOT_FOUND, "Project not found");
  }

  const client = project.client
    ? await Client.findById(project.client).select("firstName lastName companyName").lean()
    : null;

  const clientName = client
    ? (client.companyName?.trim() ||
        [client.firstName, client.lastName].filter(Boolean).join(" ").trim())
    : "";

  return { clientId: project.client ?? null, clientName };
};

type Customer = NonNullable<CreateRecordsInput["customer"]>;

/** Who the record belongs to: a project of ours, or a domain / hosting only customer. */
const resolveOwner = async (project?: string | null, customer?: Customer | null) => {
  if (project) {
    const { clientId, clientName } = await resolveProject(project);
    return { project: toId(project), client: clientId, clientName, customer: null };
  }
  const filled = customer && Object.values(customer).some(Boolean);
  return {
    project: null,
    client: null,
    clientName: customer?.name ?? "",
    customer: filled ? customer : null,
  };
};

/** Makes sure every linked domain exists and is not deleted. */
const assertLinkedDomains = async (ids: string[] = []) => {
  if (ids.length === 0) return;

  const count = await Domain.countDocuments({ _id: { $in: ids }, isDeleted: false });
  if (count !== new Set(ids).size) {
    throw new AppError(httpStatus.BAD_REQUEST, "One or more linked domains were not found");
  }
};

/* -------------------------------------------------------------------------- */
/* Credential building (encryption happens here, never in the response path)  */
/* -------------------------------------------------------------------------- */

type DomainCredentialsInput = NonNullable<CreateDomainInput["credentials"]>;
type HostingCredentialInput = NonNullable<CreateHostingInput["credentials"]>[number];

/**
 * Builds the stored domain credentials.
 * - password undefined → keep the stored (encrypted) password
 * - password ""        → clear it
 * - any other string   → encrypt and store it
 */
const buildDomainCredentials = (
  input: DomainCredentialsInput | undefined,
  existing?: IDomainCredentials,
): IDomainCredentials => {
  let passwordEncrypted = existing?.passwordEncrypted ?? null;

  if (input?.password !== undefined) {
    passwordEncrypted = input.password === "" ? null : encryptSecret(input.password);
  }

  return {
    loginUrl: input?.loginUrl ?? existing?.loginUrl ?? "",
    username: input?.username ?? existing?.username ?? "",
    twoFactorNote: input?.twoFactorNote ?? existing?.twoFactorNote ?? "",
    passwordEncrypted,
  };
};

/**
 * Builds the stored hosting credential rows. Rows with an existing _id keep their
 * stored password when no new password is sent. Rows not sent are removed.
 */
const buildHostingCredentials = (
  input: HostingCredentialInput[],
  existing: IHostingCredential[] = [],
): IHostingCredential[] =>
  input.map((row) => {
    const previous = row._id
      ? existing.find((item) => String(item._id) === row._id)
      : undefined;

    let passwordEncrypted = previous?.passwordEncrypted ?? null;

    if (row.password !== undefined) {
      passwordEncrypted = row.password === "" ? null : encryptSecret(row.password);
    }

    return {
      _id: previous?._id ?? new Types.ObjectId(),
      label: row.label,
      loginUrl: row.loginUrl ?? "",
      username: row.username ?? "",
      port: row.port ?? null,
      note: row.note ?? "",
      passwordEncrypted,
    };
  });

/* -------------------------------------------------------------------------- */
/* Response mapping (passwords are never returned in clear text)              */
/* -------------------------------------------------------------------------- */

const withDerivedFields = (doc: any) => ({
  ...doc,
  daysLeft: getDaysLeft(doc.expiryDate),
});

/** Domain response. Credentials are masked for admins and removed for everyone else. */
const toPublicDomain = (doc: any, actor: DomainHostingActor) => {
  const { credentials, ...rest } = doc;
  const base = withDerivedFields(rest);

  if (!canSeeCredentials(actor)) return base;

  const { passwordEncrypted, ...fields } = credentials ?? {};

  return {
    ...base,
    credentials: {
      ...fields,
      hasPassword: Boolean(passwordEncrypted),
      password: passwordEncrypted ? MASKED_PASSWORD : "",
    },
  };
};

/** Hosting response. Each credential row gets a masked password instead of the stored one. */
const toPublicHosting = (doc: any, actor: DomainHostingActor) => {
  const { credentials, ...rest } = doc;
  const base = withDerivedFields(rest);

  if (!canSeeCredentials(actor)) return base;

  return {
    ...base,
    credentials: (credentials ?? []).map(({ passwordEncrypted, ...row }: any) => ({
      ...row,
      hasPassword: Boolean(passwordEncrypted),
      password: passwordEncrypted ? MASKED_PASSWORD : "",
    })),
  };
};

const toPublicTarget = (type: TargetType, doc: any, actor: DomainHostingActor) =>
  type === TargetType.DOMAIN ? toPublicDomain(doc, actor) : toPublicHosting(doc, actor);

/* -------------------------------------------------------------------------- */
/* Who the record belongs to, and whether they have been contacted            */
/* -------------------------------------------------------------------------- */

const OWNER_POPULATE = [
  { path: "project", select: "name" },
  { path: "client", select: "firstName lastName companyName phone email" },
  { path: "contactedBy", select: "firstName lastName fullName email" },
];

const fullName = (person?: { firstName?: string; lastName?: string; fullName?: string } | null) =>
  person?.fullName || [person?.firstName, person?.lastName].filter(Boolean).join(" ");

/**
 * Turns the populated references back into ids and adds the names and contact details.
 * For our projects they come from the client record, otherwise from the typed customer.
 */
const withOwnerInfo = ({ project, client, contactedBy, contactedExpiry, ...doc }: any) => {
  const contacted = isContacted({ ...doc, contactedExpiry });
  return {
    ...doc,
    project: project?._id ?? null,
    client: client?._id ?? null,
    customerName: project ? project.name : doc.clientName,
    contactName: project ? fullName(client) || client?.companyName || "" : (doc.customer?.contactPerson ?? ""),
    contactPhone: (project ? client?.phone : doc.customer?.phone) ?? "",
    contactEmail: (project ? client?.email : doc.customer?.email) ?? "",
    contacted,
    contactedAt: contacted ? doc.contactedAt : null,
    contactedByName: contacted ? fullName(contactedBy) || contactedBy?.email || "" : "",
  };
};

/* -------------------------------------------------------------------------- */
/* List / detail                                                              */
/* -------------------------------------------------------------------------- */

const SORTABLE_FIELDS = ["expiryDate", "createdAt", "clientName", "status"];

const buildSort = (sort?: string): Record<string, 1 | -1> => {
  const raw = sort || "expiryDate";
  const field = raw.replace(/^-/, "");
  const direction = raw.startsWith("-") ? -1 : 1;

  // Nearest expiry first by default
  if (!SORTABLE_FIELDS.includes(field)) return { expiryDate: 1 };

  return { [field]: direction, _id: 1 };
};

const parseDateParam = (value: string): Date | null => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const buildListFilter = (type: TargetType, query: Record<string, unknown>) => {
  const filter: Record<string, any> = { isDeleted: false };

  const status = str(query.status);
  if (Object.values(RenewalStatus).includes(status as RenewalStatus)) {
    filter.status = status;
  }

  const provider = str(query.provider);
  if (provider) {
    // Domains filter by registrar, hosting by provider
    filter[type === TargetType.DOMAIN ? "registrar" : "provider"] = {
      $regex: escapeRegex(provider),
      $options: "i",
    };
  }

  const project = str(query.project);
  if (OBJECT_ID_PATTERN.test(project)) filter.project = project;

  const client = str(query.client);
  if (OBJECT_ID_PATTERN.test(client)) filter.client = client;

  const expiryFrom = parseDateParam(str(query.expiryFrom));
  const expiryTo = parseDateParam(str(query.expiryTo));
  if (expiryFrom || expiryTo) {
    const range: Record<string, Date> = {};
    if (expiryFrom) range.$gte = startOfDay(expiryFrom);
    if (expiryTo) range.$lte = endOfDay(expiryTo);
    filter.expiryDate = range;
  }

  const term = str(query.searchTerm);
  if (term) {
    const regex = { $regex: escapeRegex(term), $options: "i" };
    const fields =
      type === TargetType.DOMAIN
        ? ["domainName", "clientName", "registrar"]
        : ["provider", "planName", "clientName", "serverIp"];
    filter.$or = fields.map((field) => ({ [field]: regex }));
  }

  return filter;
};

const listTargets = async (
  type: TargetType,
  query: Record<string, unknown>,
  actor: DomainHostingActor,
) => {
  const Target = getModel(type);
  const filter = buildListFilter(type, query);

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));

  let listQuery = Target.find(filter)
    .sort(buildSort(str(query.sort)))
    .skip((page - 1) * limit)
    .limit(limit);

  if (type === TargetType.HOSTING) {
    listQuery = listQuery.populate("linkedDomains", "domainName status expiryDate");
  }

  const [docs, total] = await Promise.all([
    listQuery.lean(),
    Target.countDocuments(filter),
  ]);

  return {
    result: docs.map((doc: any) => toPublicTarget(type, doc, actor)),
    meta: {
      page,
      limit,
      total,
      totalPage: Math.ceil(total / limit),
    },
  };
};

const getTargetById = async (type: TargetType, id: string, actor: DomainHostingActor) => {
  assertObjectId(id);

  const Target = getModel(type);
  let query = Target.findOne({ _id: id, isDeleted: false });

  if (type === TargetType.HOSTING) {
    query = query.populate("linkedDomains", "domainName status expiryDate");
  }

  const doc = await query.populate(OWNER_POPULATE).lean();
  if (!doc) {
    throw new AppError(httpStatus.NOT_FOUND, "Record not found");
  }

  return toPublicTarget(type, withOwnerInfo(doc), actor);
};

/* -------------------------------------------------------------------------- */
/* Domain CRUD                                                                */
/* -------------------------------------------------------------------------- */

type Owner = Awaited<ReturnType<typeof resolveOwner>>;

const serviceDefaults = (payload: CreateDomainInput | CreateHostingInput) => ({
  accountOwner: payload.accountOwner ?? AccountOwner.COMPANY,
  vat: payload.vat ?? 0,
  termMonths: payload.termMonths ?? null,
  purchaseDate: toDate(payload.purchaseDate) ?? null,
  expiryDate: toDate(payload.expiryDate) ?? null,
  purchasePrice: payload.purchasePrice ?? 0,
  renewalPrice: payload.renewalPrice ?? 0,
  currency: payload.currency ?? DEFAULT_CURRENCY,
  paidBy: payload.paidBy ?? PaidBy.COMPANY,
  status: deriveStatus(payload.status ?? RenewalStatus.ACTIVE, toDate(payload.expiryDate)),
  notes: payload.notes ?? "",
});

const domainDocument = (payload: CreateDomainInput, owner: Owner, actor: DomainHostingActor) => ({
  ...owner,
  ...serviceDefaults(payload),
  domainName: payload.domainName ?? "",
  registrar: payload.registrar ?? "",
  registrarUrl: payload.registrarUrl ?? "",
  autoRenew: payload.autoRenew ?? false,
  nameservers: payload.nameservers ?? [],
  dnsNotes: payload.dnsNotes ?? "",
  whoisPrivacy: payload.whoisPrivacy ?? false,
  credentials: buildDomainCredentials(payload.credentials),
  createdBy: toId(actor.userId),
  updatedBy: toId(actor.userId),
});

const hostingDocument = (payload: CreateHostingInput, owner: Owner, actor: DomainHostingActor) => ({
  ...owner,
  ...serviceDefaults(payload),
  linkedDomains: (payload.linkedDomains ?? []).map(toId),
  hostingType: payload.hostingType ?? HostingType.SHARED,
  provider: payload.provider ?? "",
  planName: payload.planName ?? "",
  serverLocation: payload.serverLocation ?? "",
  serverIp: payload.serverIp ?? "",
  controlPanel: payload.controlPanel ?? "",
  controlPanelUrl: payload.controlPanelUrl ?? "",
  billingCycle: payload.billingCycle ?? BillingCycle.YEARLY,
  credentials: buildHostingCredentials(payload.credentials ?? []),
  createdBy: toId(actor.userId),
  updatedBy: toId(actor.userId),
});

/** Creates a domain, a hosting or both from the single form, all or nothing. */
const createRecords = async (payload: CreateRecordsInput, actor: DomainHostingActor) => {
  const owner = await resolveOwner(payload.project, payload.customer);
  await assertLinkedDomains(payload.hosting?.linkedDomains);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const created: { type: TargetType; id: Types.ObjectId }[] = [];
      let domainId: Types.ObjectId | null = null;

      if (payload.domain) {
        const [domain] = await Domain.create([domainDocument(payload.domain, owner, actor)], { session });
        domainId = domain._id as Types.ObjectId;
        created.push({ type: TargetType.DOMAIN, id: domainId });
      }

      if (payload.hosting) {
        const document = hostingDocument(payload.hosting, owner, actor);
        if (domainId) document.linkedDomains.push(domainId);
        const [hosting] = await Hosting.create([document], { session });
        created.push({ type: TargetType.HOSTING, id: hosting._id as Types.ObjectId });
      }

      if (payload.note) {
        // Written once: the row shows the history of all its records together.
        await RenewalLog.create(
          [
            {
              targetType: created[0].type,
              targetId: created[0].id,
              action: RenewalAction.NOTE,
              note: payload.note,
              createdBy: toId(actor.userId),
            },
          ],
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }
};

/* -------------------------------------------------------------------------- */
/* Combined list                                                              */
/* -------------------------------------------------------------------------- */

/** Status is filtered by expiry date, so it is right even if the daily job has not run. */
const recordsFilter = (type: TargetType, query: Record<string, unknown>) => {
  const { status, ...rest } = query;
  const filter = buildListFilter(type, rest);
  const today = startOfDay(new Date());
  const soon = endOfDay(addDays(today, EXPIRING_SOON_DAYS));
  const and: Record<string, unknown>[] = [];

  if (status === RenewalStatus.CANCELLED) {
    filter.status = RenewalStatus.CANCELLED;
  } else {
    filter.status = { $ne: RenewalStatus.CANCELLED };
    if (status === RenewalStatus.EXPIRED) and.push({ expiryDate: { $lt: today } });
    if (status === RenewalStatus.EXPIRING_SOON) and.push({ expiryDate: { $gte: today, $lte: soon } });
    if (status === RenewalStatus.ACTIVE) and.push({ expiryDate: { $not: { $lte: soon } } });
  }

  const owner = str(query.accountOwner);
  if (owner === AccountOwner.CLIENT) filter.accountOwner = AccountOwner.CLIENT;
  // Records saved before this field existed count as our own account.
  if (owner === AccountOwner.COMPANY) filter.accountOwner = { $ne: AccountOwner.CLIENT };

  if (and.length) filter.$and = and;
  const term = str(query.searchTerm);
  if (term) {
    const regex = { $regex: escapeRegex(term), $options: "i" };
    const contact = ["customer.contactPerson", "customer.phone", "customer.email"];
    filter.$or = [...(filter.$or ?? []), ...contact.map((field) => ({ [field]: regex }))];
  }
  return filter;
};

const listRecords = async (query: Record<string, unknown>, actor: DomainHostingActor) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 15));
  const wanted = str(query.type);
  const contacted = ["yes", "no"].includes(str(query.contacted)) ? str(query.contacted) : "";

  const load = async (type: TargetType) => {
    if (wanted && wanted !== type) return { items: [] as any[], matched: [] as string[] };
    const Target = getModel(type);
    let find = Target.find({ isDeleted: false }).populate(OWNER_POPULATE);
    if (type === TargetType.HOSTING) find = find.populate("linkedDomains", "domainName status expiryDate");
    // Everything is read, because a row also shows the records next to the one that matched.
    // The list is small; page it in the database if that stops being true.
    const [docs, matches] = await Promise.all([find.lean(), Target.find(recordsFilter(type, query)).select("_id").lean()]);
    return {
      items: docs.map((doc: any) => ({ ...doc, targetType: type })),
      matched: matches.map((doc: any) => String(doc._id)),
    };
  };

  const [domains, hosting] = await Promise.all([load(TargetType.DOMAIN), load(TargetType.HOSTING)]);
  const { rows, total } = groupRows<any>(
    [...domains.items, ...hosting.items],
    new Set([...domains.matched, ...hosting.matched]),
    page,
    limit,
    contacted ? (items) => isRowContacted(items) === (contacted === "yes") : undefined
  );

  const notes = await RenewalLog.find({
    targetId: { $in: rows.flatMap((row) => row.items.map((item) => item._id)) },
    note: { $ne: "" },
  })
    .sort({ createdAt: -1 })
    .populate("createdBy", "firstName lastName fullName email")
    .lean();

  const toRecord = ({ targetType, ...doc }: any) => {
    const own = notes.filter((note) => String(note.targetId) === String(doc._id));
    return {
      ...toPublicTarget(targetType, withOwnerInfo(doc), actor),
      targetType,
      status: deriveStatus(doc.status, doc.expiryDate),
      noteCount: own.length,
      latestNote: own[0] ? { note: own[0].note, createdBy: own[0].createdBy, createdAt: own[0].createdAt } : null,
    };
  };

  const result = rows.map((row) => ({ key: row.key, items: row.items.map(toRecord) }));
  return { result, meta: { page, limit, total, totalPage: Math.ceil(total / limit) } };
};

/* -------------------------------------------------------------------------- */
/* Updates                                                                    */
/* -------------------------------------------------------------------------- */

const updateDomain = async (id: string, payload: UpdateDomainInput, actor: DomainHostingActor) => {
  assertObjectId(id);

  const existing = await Domain.findOne({ _id: id, isDeleted: false }).lean();
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Domain not found");
  }

  const { credentials, project, customer, purchaseDate, expiryDate, ...fields } = payload;

  const $set: Record<string, unknown> = {
    ...withoutUndefined(fields as Record<string, unknown>),
    updatedBy: toId(actor.userId),
  };

  if (project !== undefined || customer !== undefined) {
    Object.assign($set, await resolveOwner(project, customer));
  }

  if (purchaseDate !== undefined) {
    $set.purchaseDate = toDate(purchaseDate);
  }

  const nextExpiry = expiryDate !== undefined ? (toDate(expiryDate) ?? null) : existing.expiryDate;
  if (expiryDate !== undefined) {
    $set.expiryDate = nextExpiry;
  }

  if (credentials) {
    $set.credentials = buildDomainCredentials(credentials, existing.credentials);
  }

  $set.status = deriveStatus(payload.status ?? existing.status, nextExpiry);

  const updated = await Domain.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true }).lean();

  return toPublicDomain(updated, actor);
};

/* -------------------------------------------------------------------------- */
/* Hosting CRUD                                                               */
/* -------------------------------------------------------------------------- */

const updateHosting = async (id: string, payload: UpdateHostingInput, actor: DomainHostingActor) => {
  assertObjectId(id);

  const existing = await Hosting.findOne({ _id: id, isDeleted: false }).lean();
  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Hosting record not found");
  }

  const { credentials, project, customer, purchaseDate, expiryDate, linkedDomains, ...fields } = payload;

  const $set: Record<string, unknown> = {
    ...withoutUndefined(fields as Record<string, unknown>),
    updatedBy: toId(actor.userId),
  };

  if (project !== undefined || customer !== undefined) {
    Object.assign($set, await resolveOwner(project, customer));
  }

  if (linkedDomains !== undefined) {
    await assertLinkedDomains(linkedDomains);
    $set.linkedDomains = linkedDomains;
  }

  if (purchaseDate !== undefined) {
    $set.purchaseDate = toDate(purchaseDate);
  }

  const nextExpiry = expiryDate !== undefined ? (toDate(expiryDate) ?? null) : existing.expiryDate;
  if (expiryDate !== undefined) {
    $set.expiryDate = nextExpiry;
  }

  if (credentials) {
    $set.credentials = buildHostingCredentials(credentials, existing.credentials);
  }

  $set.status = deriveStatus(payload.status ?? existing.status, nextExpiry);

  const updated = await Hosting.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true })
    .populate("linkedDomains", "domainName status expiryDate")
    .lean();

  return toPublicHosting(updated, actor);
};

/* -------------------------------------------------------------------------- */
/* Soft delete (shared)                                                       */
/* -------------------------------------------------------------------------- */

const softDeleteTarget = async (type: TargetType, id: string, actor: DomainHostingActor) => {
  assertObjectId(id);

  const result = await getModel(type).updateOne(
    { _id: id, isDeleted: false },
    { $set: { isDeleted: true, updatedBy: actor.userId } },
  );

  if (result.matchedCount === 0) {
    throw new AppError(httpStatus.NOT_FOUND, "Record not found");
  }
};

/* -------------------------------------------------------------------------- */
/* Renewal and contact logs                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Extends the expiry date, sets the status, stores the amount paid and writes a
 * renewal log entry. Both writes happen in one transaction.
 */
const renewTarget = async (
  type: TargetType,
  id: string,
  payload: RenewInput,
  actor: DomainHostingActor,
) => {
  assertObjectId(id);

  const Target = getModel(type);
  const existing = await Target.findOne({ _id: id, isDeleted: false }).lean();

  if (!existing) {
    throw new AppError(httpStatus.NOT_FOUND, "Record not found");
  }

  if (existing.status === RenewalStatus.CANCELLED) {
    throw new AppError(httpStatus.BAD_REQUEST, "A cancelled item cannot be renewed");
  }

  const newExpiry = new Date(payload.newExpiryDate);
  if (existing.expiryDate && newExpiry <= new Date(existing.expiryDate)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "New expiry date must be after the current expiry date",
    );
  }

  const nextStatus = deriveStatus(payload.status ?? RenewalStatus.RENEWED, newExpiry);
  const amountPaid = payload.amountPaid ?? 0;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Target.updateOne(
        { _id: id },
        {
          $set: {
            expiryDate: newExpiry,
            status: nextStatus,
            lastRenewedAt: new Date(),
            lastPaidAmount: amountPaid,
            updatedBy: toId(actor.userId),
          },
        },
        { session },
      );

      await RenewalLog.create(
        [
          {
            targetType: type,
            targetId: toId(id),
            action: RenewalAction.RENEWED,
            contactMethod: payload.contactMethod ?? null,
            oldExpiryDate: existing.expiryDate,
            newExpiryDate: newExpiry,
            amountPaid,
            note: payload.note ?? "",
            createdBy: toId(actor.userId),
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  return getTargetById(type, id, actor);
};

const ensureTargetExists = async (type: TargetType, id: string) => {
  assertObjectId(id);

  const exists = await getModel(type).exists({ _id: id, isDeleted: false });
  if (!exists) {
    throw new AppError(httpStatus.NOT_FOUND, "Record not found");
  }
};

const addLog = async (
  type: TargetType,
  id: string,
  payload: AddLogInput,
  actor: DomainHostingActor,
) => {
  await ensureTargetExists(type, id);

  const log = await RenewalLog.create({
    targetType: type,
    targetId: toId(id),
    action: payload.action as RenewalAction,
    contactMethod: payload.contactMethod ?? null,
    note: payload.note ?? "",
    createdBy: toId(actor.userId),
  });

  return log.toObject();
};

const getLogs = async (type: TargetType, id: string) => {
  assertObjectId(id);

  return RenewalLog.find({ targetType: type, targetId: id })
    .sort({ createdAt: -1 })
    .limit(200)
    .populate("createdBy", "firstName lastName fullName email")
    .lean();
};

/**
 * Marks every given record as contacted (or not) for its current expiry, and writes one
 * history entry for the whole row.
 */
const setContacted = async (payload: SetContactedInput, actor: DomainHostingActor) => {
  const records = await Promise.all(
    payload.records.map(async ({ type, id }) => {
      const doc: any = await getModel(type).findOne({ _id: id, isDeleted: false }).select("expiryDate").lean();
      if (!doc) throw new AppError(httpStatus.NOT_FOUND, "Record not found");
      return { type, id, expiryDate: doc.expiryDate ?? null };
    }),
  );

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const { type, id, expiryDate } of records) {
        await getModel(type).updateOne(
          { _id: id },
          {
            $set: {
              contactedAt: payload.contacted ? new Date() : null,
              contactedBy: payload.contacted ? toId(actor.userId) : null,
              contactedExpiry: payload.contacted ? expiryDate : null,
            },
          },
          { session },
        );
      }

      if (payload.contacted) {
        await RenewalLog.create(
          [
            {
              targetType: records[0].type,
              targetId: toId(records[0].id),
              action: RenewalAction.CLIENT_CONTACTED,
              contactMethod: payload.contactMethod ?? null,
              note: payload.note ?? "",
              createdBy: toId(actor.userId),
            },
          ],
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }
};

/* -------------------------------------------------------------------------- */
/* Credential reveal (audited)                                                */
/* -------------------------------------------------------------------------- */

/**
 * Decrypts one stored password and writes an audit entry first.
 * If the audit entry cannot be written, the password is not returned.
 */
const revealCredential = async (
  type: TargetType,
  id: string,
  credentialId: string | undefined,
  actor: DomainHostingActor,
  ipAddress: string,
) => {
  assertObjectId(id);

  if (!canSeeCredentials(actor)) {
    throw new AppError(httpStatus.FORBIDDEN, "You are not allowed to reveal credentials");
  }

  const doc: any = await getModel(type).findOne({ _id: id, isDeleted: false }).lean();
  if (!doc) {
    throw new AppError(httpStatus.NOT_FOUND, "Record not found");
  }

  let encrypted: any = null;
  let resolvedCredentialId: Types.ObjectId | null = null;

  if (type === TargetType.DOMAIN) {
    encrypted = doc.credentials?.passwordEncrypted ?? null;
  } else {
    if (!credentialId) {
      throw new AppError(httpStatus.BAD_REQUEST, "credentialId is required for hosting credentials");
    }
    assertObjectId(credentialId, "credential ID");

    const row = (doc.credentials ?? []).find(
      (item: any) => String(item._id) === credentialId,
    );
    if (!row) {
      throw new AppError(httpStatus.NOT_FOUND, "Credential not found");
    }

    encrypted = row.passwordEncrypted ?? null;
    resolvedCredentialId = row._id;
  }

  if (!encrypted) {
    throw new AppError(httpStatus.NOT_FOUND, "No password is stored for this credential");
  }

  // Audit first: if this write fails, the password is not returned
  await CredentialAuditLog.create({
    userId: toId(actor.userId),
    role: actor.role,
    action: "reveal",
    targetType: type,
    targetId: toId(id),
    credentialId: resolvedCredentialId,
    ipAddress,
  });

  return { password: decryptSecret(encrypted) };
};

/* -------------------------------------------------------------------------- */
/* Dashboard summary                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Counts for the overview cards. The "expiring within N days" counts are cumulative:
 * within 15 days includes everything within 7 days.
 */
const getDashboardSummary = async () => {
  const today = startOfDay(new Date());
  const windowEnd = (days: number) => endOfDay(addDays(today, days));

  const liveFilter = { isDeleted: false, status: { $ne: RenewalStatus.CANCELLED } };

  const countsFor = async (Target: Model<any>) => {
    const [expired, within7, within15, within30, totalActive, costRows] = await Promise.all([
      Target.countDocuments({ ...liveFilter, expiryDate: { $lt: today } }),
      Target.countDocuments({ ...liveFilter, expiryDate: { $gte: today, $lte: windowEnd(7) } }),
      Target.countDocuments({ ...liveFilter, expiryDate: { $gte: today, $lte: windowEnd(15) } }),
      Target.countDocuments({ ...liveFilter, expiryDate: { $gte: today, $lte: windowEnd(30) } }),
      // Records without a renew date are active too.
      Target.countDocuments({ ...liveFilter, expiryDate: { $not: { $lt: today } } }),
      Target.aggregate([
        {
          $match: {
            ...liveFilter,
            expiryDate: { $gte: today, $lte: windowEnd(EXPIRING_SOON_DAYS) },
          },
        },
        { $group: { _id: "$currency", total: { $sum: "$renewalPrice" } } },
      ]),
    ]);

    return { expired, within7, within15, within30, totalActive, costRows };
  };

  const [domains, hosting] = await Promise.all([countsFor(Domain), countsFor(Hosting)]);

  // Costs are summed per currency, never across currencies
  const upcomingRenewalCost: Record<string, number> = {};
  [...domains.costRows, ...hosting.costRows].forEach((row: any) => {
    const currency = row._id || DEFAULT_CURRENCY;
    upcomingRenewalCost[currency] = (upcomingRenewalCost[currency] ?? 0) + row.total;
  });

  return {
    expired: domains.expired + hosting.expired,
    expiringWithin7Days: domains.within7 + hosting.within7,
    expiringWithin15Days: domains.within15 + hosting.within15,
    expiringWithin30Days: domains.within30 + hosting.within30,
    totalActive: domains.totalActive + hosting.totalActive,
    upcomingRenewalCost,
  };
};

/* -------------------------------------------------------------------------- */
/* In-app reminder notifications                                              */
/* -------------------------------------------------------------------------- */

const getNotifications = async (actor: DomainHostingActor) => {
  const [docs, unreadCount] = await Promise.all([
    ReminderNotification.find({ audience: actor.role })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    ReminderNotification.countDocuments({
      audience: actor.role,
      readBy: { $ne: actor.userId },
    }),
  ]);

  const items = docs.map((doc) => ({
    _id: doc._id,
    targetType: doc.targetType,
    targetId: doc.targetId,
    subjectName: doc.subjectName,
    clientName: doc.clientName,
    expiryDate: doc.expiryDate,
    daysBefore: doc.daysBefore,
    title: doc.title,
    message: doc.message,
    createdAt: doc.createdAt,
    isRead: doc.readBy.some((userId) => String(userId) === actor.userId),
  }));

  return { items, unreadCount };
};

const markNotificationRead = async (id: string, actor: DomainHostingActor) => {
  assertObjectId(id);

  const result = await ReminderNotification.updateOne(
    { _id: id, audience: actor.role },
    { $addToSet: { readBy: actor.userId } },
  );

  if (result.matchedCount === 0) {
    throw new AppError(httpStatus.NOT_FOUND, "Notification not found");
  }
};

/* -------------------------------------------------------------------------- */
/* Exports                                                                    */
/* -------------------------------------------------------------------------- */

export const DomainHostingService = {
  listTargets,
  getTargetById,
  createRecords,
  listRecords,
  updateDomain,
  updateHosting,
  softDeleteTarget,
  renewTarget,
  addLog,
  setContacted,
  getLogs,
  revealCredential,
  getDashboardSummary,
  getNotifications,
  markNotificationRead,
};
