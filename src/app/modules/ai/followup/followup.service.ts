import { Types } from "mongoose";
import { LeadServices } from "../../lead/lead.service";
import { getAiProvider } from "../providers";
import { AiProviderError } from "../providers/ai-provider.interface";
import {
  FOLLOWUP_BATCH_SIZE,
  FOLLOWUP_DEFAULT_PAGE_SIZE,
  FOLLOWUP_DETAIL_MAX_NOTES,
  FOLLOWUP_DETAIL_NOTE_CHARS,
  FOLLOWUP_MAX_PAGE_SIZE,
} from "./followup.constant";
import { LeadFollowUpInsight } from "./followup.model";
import { buildAnalysisMessage, buildAnalysisSystemPrompt } from "./followup.prompt";
import {
  bdDay,
  decideFollowUp,
  FollowUpAnalysis,
  FollowUpLead,
  followUpSourceHash,
  parseAnalysisReply,
  sortNotes,
} from "./followup.utils";

/**
 * Every open lead with its saved analysis. `analysis` is only set when it is up to date;
 * `pending` marks a lead that has notes but still needs to be analyzed.
 */
const loadState = async () => {
  const leads: FollowUpLead[] = await LeadServices.getOpenLeadsForFollowUp();
  const insights = await LeadFollowUpInsight.find({
    leadId: { $in: leads.map((l) => l._id as Types.ObjectId) },
  }).lean();
  const byLead = new Map(insights.map((i) => [String(i.leadId), i]));

  return leads.map((lead) => {
    const hasNotes = Boolean(lead.notes?.length);
    const hash = hasNotes ? followUpSourceHash(lead) : "";
    const saved = byLead.get(String(lead._id));
    const analysis: FollowUpAnalysis | undefined =
      hasNotes && saved?.sourceHash === hash ? saved : undefined;
    return { lead, hash, analysis, pending: hasNotes && !analysis };
  });
};

type LeadState = Awaited<ReturnType<typeof loadState>>[number];

const lastNoteTime = (lead: FollowUpLead) => {
  const notes = sortNotes(lead.notes);
  const at = notes[notes.length - 1]?.createdAt;
  return at ? new Date(at).getTime() : 0;
};

const analyzeBatch = async (batch: LeadState[]): Promise<number> => {
  const response = await getAiProvider().chat({
    system: buildAnalysisSystemPrompt(bdDay(new Date())),
    messages: [{ role: "user", text: buildAnalysisMessage(batch.map((s) => s.lead)) }],
    tools: [],
    json: true,
  });

  const analyses = parseAnalysisReply(response.text, batch.length);
  if (!analyses.size) {
    console.warn(`[followup] no usable analysis in the model reply (${response.finishReason})`);
    return 0;
  }

  const analyzedAt = new Date();
  await LeadFollowUpInsight.bulkWrite(
    [...analyses].map(([ref, analysis]) => {
      const { lead, hash } = batch[ref - 1];
      return {
        updateOne: {
          filter: { leadId: lead._id as never },
          update: { $set: { ...analysis, sourceHash: hash, analyzedAt } },
          upsert: true,
        },
      };
    }),
  );
  return analyses.size;
};

export interface FollowUpSyncResult {
  analyzed: number;
  /** Sent to the model but not saved; they are tried again next time. */
  failed: number;
  /** Leads that still need analysis. */
  remaining: number;
  /** Set when the run stopped early because the AI service failed. */
  stoppedBy?: "rate_limit" | "ai_error";
}

/**
 * Analyzes new and changed leads, most recently noted first. Bounded by both limits; the time budget
 * is only checked before starting a batch. AI errors stop the run and are reported, not thrown.
 */
const syncInsights = async (options: {
  maxBatches: number;
  budgetMs: number;
  /** Leads to leave out of this run (used by the backfill script to move past failing ones). */
  skip?: Set<string>;
}): Promise<FollowUpSyncResult> => {
  const startedAt = Date.now();
  const pending = (await loadState())
    .filter((s) => s.pending)
    .sort((a, b) => lastNoteTime(b.lead) - lastNoteTime(a.lead));
  const queue = pending.filter((s) => !options.skip?.has(String(s.lead._id)));

  const result: FollowUpSyncResult = { analyzed: 0, failed: 0, remaining: pending.length };

  for (let i = 0; i < options.maxBatches; i++) {
    if (Date.now() - startedAt >= options.budgetMs) break;
    const batch = queue.slice(i * FOLLOWUP_BATCH_SIZE, (i + 1) * FOLLOWUP_BATCH_SIZE);
    if (!batch.length) break;

    try {
      const saved = await analyzeBatch(batch);
      result.analyzed += saved;
      result.failed += batch.length - saved;
      result.remaining -= saved;
      if (saved < batch.length) batch.forEach((s) => options.skip?.add(String(s.lead._id)));
    } catch (err) {
      if (!(err instanceof AiProviderError)) throw err;
      console.error("[followup] provider error", err.status, err.message);
      result.stoppedBy = err.isRateLimit ? "rate_limit" : "ai_error";
      break;
    }
  }

  return result;
};

const fullName = (lead: FollowUpLead) =>
  [lead.firstName, lead.lastName].filter(Boolean).join(" ");

/** One page of the open leads that should be followed up today, most important first. */
const getRecommendations = async (options: { page?: number; limit?: number }) => {
  const page = Math.max(options.page ?? 1, 1);
  const limit = Math.min(
    Math.max(options.limit ?? FOLLOWUP_DEFAULT_PAGE_SIZE, 1),
    FOLLOWUP_MAX_PAGE_SIZE,
  );
  const now = new Date();
  const states = await loadState();

  const due = states
    .map((s) => ({ ...s, decision: decideFollowUp(s.lead, s.analysis, now) }))
    .filter((s) => s.decision.due)
    .sort((a, b) => b.decision.score - a.decision.score || lastNoteTime(b.lead) - lastNoteTime(a.lead));

  return {
    today: bdDay(now),
    openLeads: states.length,
    totalDue: due.length,
    notYetAnalyzed: states.filter((s) => s.pending).length,
    page,
    totalPages: Math.ceil(due.length / limit),
    leads: due.slice((page - 1) * limit, page * limit).map(({ lead, analysis, pending, decision }, i) => {
      const notes = sortNotes(lead.notes);
      return {
        rank: (page - 1) * limit + i + 1,
        id: String(lead._id),
        name: fullName(lead),
        company: lead.company || undefined,
        phone: lead.phone,
        status: lead.status,
        priority: lead.priority,
        why: decision.basis,
        dueOn: decision.dueOn,
        overdueDays: decision.overdueDays,
        daysSinceLastNote: decision.daysSinceLastNote,
        urgency: analysis?.urgency,
        clientState: analysis?.clientState.slice(0, 80),
        reason: analysis?.reason.slice(0, 180),
        nextAction: analysis?.nextAction.slice(0, 180),
        // Without an analysis the note itself is the only clue
        ...(pending
          ? { analyzed: false, latestNote: notes[notes.length - 1]?.message.slice(0, 180) }
          : {}),
        ...(notes.length ? {} : { hasNotes: false }),
      };
    }),
  };
};

const personName = (value: unknown): string | undefined => {
  const v = value as { firstName?: string; lastName?: string } | null | undefined;
  return [v?.firstName, v?.lastName].filter(Boolean).join(" ") || undefined;
};

/** Everything needed to advise how to follow up one lead, read fresh from the lead itself. */
const getLeadDetail = async (leadId: string) => {
  const { data } = await LeadServices.getLeadById(leadId);
  const lead = data.toObject();
  const notes = sortNotes(lead.notes);
  const saved = await LeadFollowUpInsight.findOne({ leadId: lead._id }).lean();
  const analysis = saved && saved.sourceHash === followUpSourceHash(lead) ? saved : undefined;
  const decision = decideFollowUp(lead, analysis);

  return {
    today: bdDay(new Date()),
    id: String(lead._id),
    name: fullName(lead),
    company: lead.company || undefined,
    phone: lead.phone,
    status: lead.status,
    priority: lead.priority,
    contactStatus: lead.contactStatus ?? undefined,
    nextContactAt: lead.nextContactAt ? bdDay(lead.nextContactAt) : undefined,
    preferredContactMethod: lead.preferredContactMethod,
    requirementTitle: lead.requirementTitle || undefined,
    requirementDescription: lead.requirementDescription?.slice(0, 600) || undefined,
    services: lead.services?.length ? lead.services : undefined,
    budget: lead.budget || undefined,
    timeline: lead.timeline || undefined,
    followUp: lead.isConverted
      ? "This lead is already converted to a client."
      : {
          dueToday: decision.due,
          why: decision.basis,
          dueOn: decision.dueOn ?? decision.upcomingOn,
          daysSinceLastNote: decision.daysSinceLastNote,
        },
    totalNotes: notes.length,
    // Newest first, so that older notes are the ones lost if the result is cut off
    notes: notes
      .slice(-FOLLOWUP_DETAIL_MAX_NOTES)
      .reverse()
      .map((n) => ({
        writtenOn: n.createdAt ? bdDay(n.createdAt) : undefined,
        by: personName((n as { createdBy?: unknown }).createdBy),
        text: n.message.slice(0, FOLLOWUP_DETAIL_NOTE_CHARS),
      })),
  };
};

export const FollowUpService = { syncInsights, getRecommendations, getLeadDetail };
