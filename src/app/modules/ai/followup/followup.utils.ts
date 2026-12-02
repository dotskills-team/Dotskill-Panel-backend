/**
 * Pure follow-up logic (no database, no model calls), so it can be unit tested.
 *
 * The saved AI analysis holds facts and dates only, never "is it due now": that is worked out here
 * every time, so a saved result stays correct as days pass.
 */
import { createHash } from "crypto";
import { z } from "zod";
import { LeadContactStatus, LeadPriority, LeadStatus } from "../../lead/lead.interface";
import {
  FOLLOWUP_ANALYSIS_MAX_NOTES,
  FOLLOWUP_ANALYSIS_NOTE_CHARS,
  FOLLOWUP_IDLE_DAYS,
  FOLLOWUP_PRIORITY_SCORE,
  FOLLOWUP_PROMPT_VERSION,
  FOLLOWUP_STAGE_SCORE,
  FOLLOWUP_URGENCY,
  FOLLOWUP_URGENCY_SCORE,
  FollowUpUrgency,
} from "./followup.constant";

export interface FollowUpNote {
  _id?: unknown;
  message: string;
  createdAt?: Date | null;
}

export interface FollowUpLead {
  _id: unknown;
  firstName?: string;
  lastName?: string;
  phone?: string;
  company?: string;
  status: LeadStatus;
  priority?: LeadPriority;
  contactStatus?: LeadContactStatus | null;
  nextContactAt?: Date | null;
  requirementTitle?: string;
  notes?: FollowUpNote[];
  createdAt?: Date | null;
}

export interface FollowUpAnalysis {
  needsFollowUp: boolean;
  /** YYYY-MM-DD (Bangladesh date), or null when the notes give no date. */
  followUpOn: string | null;
  urgency: FollowUpUrgency;
  clientState: string;
  reason: string;
  nextAction: string;
}

// Bangladesh is a fixed UTC+6 (no DST).
const BD_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const bdDay = (date: Date): string =>
  new Date(date.getTime() + BD_OFFSET_MS).toISOString().slice(0, 10);

/** Whole days from one YYYY-MM-DD to another (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const time = (date?: Date | null) => (date ? new Date(date).getTime() : 0);

export const sortNotes = (notes: FollowUpNote[] = []): FollowUpNote[] =>
  [...notes].sort((a, b) => time(a.createdAt) - time(b.createdAt));

/** Changes whenever anything the analysis depends on changes, which marks the lead for re-analysis. */
export const followUpSourceHash = (lead: FollowUpLead): string =>
  createHash("sha256")
    .update(
      JSON.stringify([
        FOLLOWUP_PROMPT_VERSION,
        lead.status,
        lead.contactStatus ?? null,
        time(lead.nextContactAt),
        lead.requirementTitle ?? "",
        sortNotes(lead.notes).map((n) => [n.message, time(n.createdAt)]),
      ]),
    )
    .digest("hex");

/** What the model sees for one lead. Name, phone and email are deliberately left out. */
export const toAnalysisInput = (lead: FollowUpLead, ref: number) => ({
  ref,
  status: lead.status,
  priority: lead.priority,
  contactStatus: lead.contactStatus ?? undefined,
  scheduledNextContact: lead.nextContactAt ? bdDay(new Date(lead.nextContactAt)) : undefined,
  requirement: lead.requirementTitle || undefined,
  totalNotes: lead.notes?.length ?? 0,
  // Oldest first, newest last
  notes: sortNotes(lead.notes)
    .slice(-FOLLOWUP_ANALYSIS_MAX_NOTES)
    .map((n) => ({
      writtenOn: n.createdAt ? bdDay(new Date(n.createdAt)) : undefined,
      text: n.message.slice(0, FOLLOWUP_ANALYSIS_NOTE_CHARS),
    })),
});

const isRealDate = (value: string) => {
  const ms = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

const shortText = (max: number) => z.string().trim().transform((s) => s.slice(0, max));

const analysisItemSchema = z.object({
  ref: z.coerce.number().int(),
  needsFollowUp: z.boolean(),
  // An unusable date must not throw away the rest of the analysis
  followUpOn: z.preprocess(
    (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDate(v) ? v : null),
    z.string().nullable(),
  ),
  urgency: z.enum(FOLLOWUP_URGENCY),
  clientState: shortText(120),
  reason: shortText(300),
  nextAction: shortText(300),
});

/** Reads the model's JSON reply. Items that are broken or have an unknown/repeated ref are skipped. */
export const parseAnalysisReply = (text: string, batchSize: number): Map<number, FollowUpAnalysis> => {
  const result = new Map<number, FollowUpAnalysis>();
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return result;
  }

  const items = Array.isArray(parsed) ? parsed : (parsed as { leads?: unknown } | null)?.leads;
  if (!Array.isArray(items)) return result;

  for (const item of items) {
    const checked = analysisItemSchema.safeParse(item);
    if (!checked.success) continue;
    const { ref, ...analysis } = checked.data;
    if (ref < 1 || ref > batchSize || result.has(ref)) continue;
    result.set(ref, analysis as FollowUpAnalysis);
  }
  return result;
};

export type FollowUpBasis = "scheduled_date" | "date_from_notes" | "no_recent_activity";

export interface FollowUpDecision {
  due: boolean;
  basis?: FollowUpBasis;
  /** The date the follow-up was due (not set for no_recent_activity). */
  dueOn?: string;
  overdueDays?: number;
  daysSinceLastNote?: number;
  /** A follow-up date that has not arrived yet. */
  upcomingOn?: string;
  score: number;
}

const timingScore = (overdueDays: number) => {
  if (overdueDays === 0) return 30;
  if (overdueDays <= 7) return 25;
  if (overdueDays <= 30) return 15;
  return 5;
};

/**
 * Should this open lead be followed up today?
 *
 * Date used, in order:
 *  1. nextContactAt set by staff, unless a note was added after that time (then it was handled).
 *  2. The date the analysis read from the notes.
 *  3. No date: due once nothing new was written for FOLLOWUP_IDLE_DAYS of its status.
 *
 * `analysis` must be omitted when it is missing or out of date.
 */
export const decideFollowUp = (
  lead: FollowUpLead,
  analysis: FollowUpAnalysis | undefined,
  now: Date = new Date(),
): FollowUpDecision => {
  const today = bdDay(now);
  const notes = sortNotes(lead.notes);
  const lastNoteAt = notes[notes.length - 1]?.createdAt ?? undefined;
  const lastActivity = lastNoteAt ?? lead.createdAt ?? undefined;
  const idleDays = lastActivity ? Math.max(daysBetween(bdDay(new Date(lastActivity)), today), 0) : 0;
  const daysSinceLastNote = lastNoteAt ? idleDays : undefined;

  const baseScore =
    (FOLLOWUP_STAGE_SCORE[lead.status] ?? 0) +
    (lead.priority ? FOLLOWUP_PRIORITY_SCORE[lead.priority] : 0) +
    (analysis ? FOLLOWUP_URGENCY_SCORE[analysis.urgency] : 0);

  const scheduled =
    lead.nextContactAt &&
    lead.contactStatus === LeadContactStatus.NEXT_CONTACT &&
    time(lastNoteAt) < time(lead.nextContactAt)
      ? bdDay(new Date(lead.nextContactAt))
      : undefined;

  // The client declined (or similar). A date staff scheduled themselves still counts.
  if (!scheduled && analysis && !analysis.needsFollowUp) {
    return { due: false, daysSinceLastNote, score: 0 };
  }

  const date = scheduled ?? analysis?.followUpOn ?? undefined;
  if (date) {
    const overdueDays = daysBetween(date, today);
    if (overdueDays < 0) return { due: false, upcomingOn: date, daysSinceLastNote, score: 0 };
    return {
      due: true,
      basis: scheduled ? "scheduled_date" : "date_from_notes",
      dueOn: date,
      overdueDays,
      daysSinceLastNote,
      score: baseScore + timingScore(overdueDays),
    };
  }

  const limit = FOLLOWUP_IDLE_DAYS[lead.status];
  if (limit === undefined || idleDays < limit) return { due: false, daysSinceLastNote, score: 0 };
  return {
    due: true,
    basis: "no_recent_activity",
    daysSinceLastNote,
    score: baseScore + Math.min(Math.floor(idleDays / limit), 10),
  };
};
