/**
 * First-time (or catch-up) analysis of lead notes for the AI follow-up suggestions.
 *
 *   npm run followup:sync -- --limit=20    analyze about 20 leads, to check the quality first
 *   npm run followup:sync                  analyze everything that is pending
 *
 * Writes only to the LeadFollowUpInsight collection; leads are only read. The note texts are sent
 * to Google Gemini. Safe to stop and run again: finished leads are not analyzed twice.
 */
import mongoose from "mongoose";
import { envVars } from "../app/config/env";
import { FOLLOWUP_BATCH_SIZE } from "../app/modules/ai/followup/followup.constant";
import { FollowUpService } from "../app/modules/ai/followup/followup.service";

/** Pause between requests, to stay under the per-minute limit of the AI service. */
const PAUSE_MS = 5_000;
const RATE_LIMIT_PAUSE_MS = 60_000;
/** Give up after this many runs in a row that saved nothing. */
const MAX_EMPTY_RUNS = 5;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const run = async () => {
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : Infinity;
  // A wrong value must not turn a small trial run into a full run
  if (!(limit > 0)) throw new Error("--limit must be a positive number");

  await mongoose.connect(envVars.DB_URL);

  const skip = new Set<string>();
  let analyzed = 0;
  let emptyRuns = 0;

  while (analyzed < limit) {
    const result = await FollowUpService.syncInsights({ maxBatches: 1, budgetMs: 60_000, skip });
    analyzed += result.analyzed;
    console.log(
      `[followup:sync] analyzed ${analyzed}, remaining ${result.remaining}` +
        (result.failed ? `, ${result.failed} failed` : "") +
        (result.stoppedBy ? `, stopped by ${result.stoppedBy}` : ""),
    );

    // Nothing was sent: everything is done, or only previously failed leads are left
    if (!result.analyzed && !result.failed && !result.stoppedBy) break;

    emptyRuns = result.analyzed ? 0 : emptyRuns + 1;
    if (emptyRuns >= MAX_EMPTY_RUNS) {
      console.log("[followup:sync] no progress, giving up. Run it again later.");
      break;
    }
    if (!result.remaining) break;

    await sleep(result.stoppedBy ? RATE_LIMIT_PAUSE_MS : PAUSE_MS);
  }

  if (skip.size) console.log(`[followup:sync] ${skip.size} leads were skipped; run again to retry.`);
  console.log(`[followup:sync] done (batch size ${FOLLOWUP_BATCH_SIZE}).`);
};

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
