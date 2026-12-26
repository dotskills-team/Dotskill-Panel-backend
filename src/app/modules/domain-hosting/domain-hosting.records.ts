/** Pure helpers for the combined domain + hosting list, so they can be tested without a database. */

export interface ExpiringItem {
  expiryDate?: Date | string | null;
}

/** Records without a renew date go to the end of the list. */
const time = (item: ExpiringItem) => (item.expiryDate ? new Date(item.expiryDate).getTime() : Number.MAX_SAFE_INTEGER);

/** Merges two expiry-sorted lists and returns one page of the result. */
export const mergeByExpiry = <T extends ExpiringItem>(a: T[], b: T[], page: number, limit: number): T[] =>
  [...a, ...b]
    .sort((x, y) => time(x) - time(y))
    .slice((page - 1) * limit, page * limit);
