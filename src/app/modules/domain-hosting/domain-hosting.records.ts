/** Pure helpers for the combined domain + hosting list, so they can be tested without a database. */

export interface ListItem {
  _id: unknown;
  targetType: "domain" | "hosting";
  expiryDate?: Date | string | null;
  status?: string;
  project?: { _id: unknown } | null;
  clientName?: string;
  customer?: { phone?: string; email?: string } | null;
  linkedDomains?: { _id: unknown }[];
  contactedAt?: Date | string | null;
  contactedExpiry?: Date | string | null;
}

const day = (value?: Date | string | null) => (value ? new Date(value).toDateString() : "");

/** A contact counts only for the expiry it was made about, so renewing starts over. */
export const isContacted = (item: Pick<ListItem, "expiryDate" | "contactedAt" | "contactedExpiry">) =>
  Boolean(item.contactedAt) && day(item.contactedExpiry) === day(item.expiryDate);

/** A row is contacted when every running service in it is. */
export const isRowContacted = (items: ListItem[]) => {
  const live = items.filter((item) => item.status !== "cancelled");
  return live.length > 0 && live.every(isContacted);
};

/** Records without a renew date go to the end of the list. */
const time = (item: ListItem) => (item.expiryDate ? new Date(item.expiryDate).getTime() : Number.MAX_SAFE_INTEGER);

/**
 * One row per project, or per customer. Records with neither stand alone, except a hosting
 * created together with a domain, which stays beside it.
 */
const rowKey = (item: ListItem): string => {
  if (item.project) return `project:${item.project._id}`;
  const customer = [item.clientName, item.customer?.phone, item.customer?.email]
    .map((value) => (value ?? "").trim().toLowerCase())
    .join("|");
  if (customer !== "||") return `customer:${customer}`;
  return `record:${item.linkedDomains?.[0]?._id ?? item._id}`;
};

/**
 * Groups records into rows and returns one page of them. A row is listed when any of its
 * records matched the filters, ordered by the nearest matching expiry. Cancelled records
 * show only when they matched themselves.
 */
export const groupRows = <T extends ListItem>(
  items: T[],
  matched: Set<string>,
  page: number,
  limit: number,
  keepRow: (items: T[]) => boolean = () => true
) => {
  const rows = new Map<string, { key: string; due: number; items: T[] }>();

  for (const item of [...items].sort((a, b) => time(a) - time(b))) {
    const isMatch = matched.has(String(item._id));
    if (!isMatch && item.status === "cancelled") continue;

    const key = rowKey(item);
    const row = rows.get(key) ?? { key, due: Infinity, items: [] as T[] };
    row.items.push(item);
    if (isMatch) row.due = Math.min(row.due, time(item));
    rows.set(key, row);
  }

  const listed = [...rows.values()].filter((row) => row.due !== Infinity && keepRow(row.items)).sort((a, b) => a.due - b.due);
  return { rows: listed.slice((page - 1) * limit, page * limit), total: listed.length };
};
