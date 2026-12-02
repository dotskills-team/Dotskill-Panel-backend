import { LeadPriority, LeadStatus } from "../../lead/lead.interface";

/** Bump when the analysis prompt or output shape changes, so every lead is analyzed again. */
export const FOLLOWUP_PROMPT_VERSION = 1;

/** Leads with these statuses never need a follow-up (converted and deleted leads are skipped too). */
export const FOLLOWUP_CLOSED_STATUSES: LeadStatus[] = [LeadStatus.WON, LeadStatus.LOST];

/** Leads sent to the model in one request. */
export const FOLLOWUP_BATCH_SIZE = 10;
/** Newest notes per lead sent for analysis, and the max length of each. */
export const FOLLOWUP_ANALYSIS_MAX_NOTES = 12;
export const FOLLOWUP_ANALYSIS_NOTE_CHARS = 500;

/** Analysis done inside a chat question: kept small so the answer is not delayed too long. */
export const FOLLOWUP_CHAT_SYNC_BATCHES = 2;
export const FOLLOWUP_CHAT_SYNC_BUDGET_MS = 20_000;

/** Analysis done by one POST /ai/followup/sync call (serverless functions have a time limit). */
export const FOLLOWUP_API_SYNC_BATCHES = 4;
export const FOLLOWUP_API_SYNC_BUDGET_MS = 40_000;

/** Records per page of the recommendation list (must fit in MAX_TOOL_RESULT_CHARS). */
export const FOLLOWUP_DEFAULT_PAGE_SIZE = 10;
export const FOLLOWUP_MAX_PAGE_SIZE = 12;

/** Notes returned for one lead's detailed review. */
export const FOLLOWUP_DETAIL_MAX_NOTES = 20;
export const FOLLOWUP_DETAIL_NOTE_CHARS = 450;

/** With no follow-up date at all, a lead is due after this many days without any new note. */
export const FOLLOWUP_IDLE_DAYS: Partial<Record<LeadStatus, number>> = {
  [LeadStatus.NEW]: 2,
  [LeadStatus.CONTACTED]: 7,
  [LeadStatus.QUALIFIED]: 5,
  [LeadStatus.PROPOSAL_SENT]: 3,
  [LeadStatus.CONFIRMED_MEETING]: 3,
  [LeadStatus.NEGOTIATION]: 3,
  [LeadStatus.ON_HOLD]: 30,
};

export const FOLLOWUP_STAGE_SCORE: Partial<Record<LeadStatus, number>> = {
  [LeadStatus.NEGOTIATION]: 25,
  [LeadStatus.PROPOSAL_SENT]: 20,
  [LeadStatus.CONFIRMED_MEETING]: 20,
  [LeadStatus.QUALIFIED]: 12,
  [LeadStatus.CONTACTED]: 5,
  [LeadStatus.NEW]: 3,
};

export const FOLLOWUP_PRIORITY_SCORE: Record<LeadPriority, number> = {
  [LeadPriority.URGENT]: 20,
  [LeadPriority.HIGH]: 12,
  [LeadPriority.MEDIUM]: 5,
  [LeadPriority.LOW]: 0,
};

export const FOLLOWUP_URGENCY = ["HIGH", "MEDIUM", "LOW"] as const;
export type FollowUpUrgency = (typeof FOLLOWUP_URGENCY)[number];

export const FOLLOWUP_URGENCY_SCORE: Record<FollowUpUrgency, number> = {
  HIGH: 30,
  MEDIUM: 15,
  LOW: 5,
};
