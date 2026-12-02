import { model, Schema, Types } from "mongoose";
import { FOLLOWUP_URGENCY } from "./followup.constant";
import { FollowUpAnalysis } from "./followup.utils";

export interface ILeadFollowUpInsight extends FollowUpAnalysis {
  leadId: Types.ObjectId;
  /** Hash of the lead data this was made from; a different hash means it is out of date. */
  sourceHash: string;
  analyzedAt: Date;
}

/**
 * Saved AI analysis of a lead's notes. Kept in its own collection so analyzing never writes to
 * lead documents (their updatedAt stays untouched). Safe to delete: it is rebuilt from the leads.
 */
const leadFollowUpInsightSchema = new Schema<ILeadFollowUpInsight>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true, unique: true },
    sourceHash: { type: String, required: true },
    needsFollowUp: { type: Boolean, required: true },
    followUpOn: { type: String, default: null },
    urgency: { type: String, enum: [...FOLLOWUP_URGENCY], required: true },
    clientState: { type: String, default: "" },
    reason: { type: String, default: "" },
    nextAction: { type: String, default: "" },
    analyzedAt: { type: Date, required: true },
  },
  { versionKey: false },
);

export const LeadFollowUpInsight = model<ILeadFollowUpInsight>(
  "LeadFollowUpInsight",
  leadFollowUpInsightSchema,
);
