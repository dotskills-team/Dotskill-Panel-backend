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
}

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
export const groupRows = <T extends ListItem>(items: T[], matched: Set<string>, page: number, limit: number) => {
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

  const listed = [...rows.values()].filter((row) => row.due !== Infinity).sort((a, b) => a.due - b.due);
  return { rows: listed.slice((page - 1) * limit, page * limit), total: listed.length };
};
