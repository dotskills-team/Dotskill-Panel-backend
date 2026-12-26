import { differenceInCalendarDays } from "date-fns";

/**
 * Whole calendar days from `now` until `expiryDate`.
 * 0 = expires today, negative = already expired, null = no renew date saved.
 * Calendar days are used so that time-of-day never changes the result.
 */
export const getDaysLeft = (expiryDate: Date | string | null | undefined, now: Date = new Date()): number | null =>
  expiryDate ? differenceInCalendarDays(new Date(expiryDate), now) : null;
