import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LeadContactStatus, LeadPriority, LeadStatus } from "../../lead/lead.interface";
import {
  bdDay,
  decideFollowUp,
  FollowUpAnalysis,
  FollowUpLead,
  followUpSourceHash,
  parseAnalysisReply,
  toAnalysisInput,
} from "./followup.utils";

const NOW = new Date("2026-06-20T06:00:00Z");
const at = (value: string) => new Date(`${value}T06:00:00Z`);

const lead = (extra: Partial<FollowUpLead> = {}): FollowUpLead => ({
  _id: "1",
  firstName: "Demo",
  lastName: "Lead",
  phone: "01700000000",
  status: LeadStatus.CONTACTED,
  priority: LeadPriority.MEDIUM,
  notes: [{ message: "Will inform next week", createdAt: at("2026-06-18") }],
  createdAt: at("2026-06-01"),
  ...extra,
});

const analysis = (extra: Partial<FollowUpAnalysis> = {}): FollowUpAnalysis => ({
  needsFollowUp: true,
  followUpOn: null,
  urgency: "MEDIUM",
  clientState: "Interested",
  reason: "Note of 2026-06-18",
  nextAction: "Call",
  ...extra,
});

describe("bdDay", () => {
  it("uses the Bangladesh date after 18:00 UTC", () => {
    assert.equal(bdDay(new Date("2026-06-19T20:00:00Z")), "2026-06-20");
  });
});

describe("decideFollowUp", () => {
  it("is due when the date from the notes has passed", () => {
    const d = decideFollowUp(lead(), analysis({ followUpOn: "2026-06-19" }), NOW);
    assert.equal(d.due, true);
    assert.equal(d.basis, "date_from_notes");
    assert.equal(d.overdueDays, 1);
  });

  it("is not due before the date from the notes", () => {
    const d = decideFollowUp(lead(), analysis({ followUpOn: "2026-06-25" }), NOW);
    assert.equal(d.due, false);
    assert.equal(d.upcomingOn, "2026-06-25");
  });

  it("prefers the date staff scheduled over the date from the notes", () => {
    const d = decideFollowUp(
      lead({ contactStatus: LeadContactStatus.NEXT_CONTACT, nextContactAt: at("2026-06-20") }),
      analysis({ followUpOn: "2026-06-30" }),
      NOW,
    );
    assert.equal(d.due, true);
    assert.equal(d.basis, "scheduled_date");
  });

  it("ignores a scheduled date once a later note was written", () => {
    const d = decideFollowUp(
      lead({ contactStatus: LeadContactStatus.NEXT_CONTACT, nextContactAt: at("2026-06-15") }),
      analysis({ followUpOn: "2026-06-28" }),
      NOW,
    );
    assert.equal(d.due, false);
  });

  it("skips a lead that needs no follow-up, unless staff scheduled one", () => {
    const declined = analysis({ needsFollowUp: false });
    assert.equal(decideFollowUp(lead(), declined, NOW).due, false);
    const scheduled = lead({
      contactStatus: LeadContactStatus.NEXT_CONTACT,
      nextContactAt: at("2026-06-19"),
    });
    assert.equal(decideFollowUp(scheduled, declined, NOW).due, true);
  });

  it("without a date, is due only after the idle days of its status", () => {
    assert.equal(decideFollowUp(lead(), analysis(), NOW).due, false);
    const idle = lead({ notes: [{ message: "Talked", createdAt: at("2026-06-10") }] });
    const d = decideFollowUp(idle, analysis(), NOW);
    assert.equal(d.basis, "no_recent_activity");
    assert.equal(d.daysSinceLastNote, 10);
  });

  it("uses the creation date for a lead without notes", () => {
    const d = decideFollowUp(lead({ status: LeadStatus.NEW, notes: [] }), undefined, NOW);
    assert.equal(d.due, true);
    assert.equal(d.daysSinceLastNote, undefined);
  });

  it("ranks an urgent negotiation above a low-interest new lead", () => {
    const hot = decideFollowUp(
      lead({ status: LeadStatus.NEGOTIATION, priority: LeadPriority.URGENT }),
      analysis({ urgency: "HIGH", followUpOn: "2026-06-20" }),
      NOW,
    );
    const cold = decideFollowUp(
      lead({ status: LeadStatus.NEW, priority: LeadPriority.LOW }),
      analysis({ urgency: "LOW", followUpOn: "2026-06-20" }),
      NOW,
    );
    assert.ok(hot.score > cold.score);
  });
});

describe("followUpSourceHash", () => {
  it("changes when a note is edited, and not with note order", () => {
    const a = { message: "a", createdAt: at("2026-06-01") };
    const b = { message: "b", createdAt: at("2026-06-02") };
    assert.equal(
      followUpSourceHash(lead({ notes: [a, b] })),
      followUpSourceHash(lead({ notes: [b, a] })),
    );
    assert.notEqual(
      followUpSourceHash(lead({ notes: [a, b] })),
      followUpSourceHash(lead({ notes: [a, { ...b, message: "c" }] })),
    );
  });
});

describe("toAnalysisInput", () => {
  it("leaves out name and phone", () => {
    const text = JSON.stringify(toAnalysisInput(lead(), 1));
    assert.ok(!text.includes("Demo"));
    assert.ok(!text.includes("01700000000"));
  });
});

describe("parseAnalysisReply", () => {
  const item = { ref: 1, ...analysis({ followUpOn: "2026-06-25" }) };

  it("reads fenced JSON", () => {
    const reply = "```json\n" + JSON.stringify({ leads: [item] }) + "\n```";
    assert.equal(parseAnalysisReply(reply, 1).get(1)?.followUpOn, "2026-06-25");
  });

  it("drops an impossible date but keeps the rest", () => {
    const reply = JSON.stringify({ leads: [{ ...item, followUpOn: "2026-02-30" }] });
    assert.equal(parseAnalysisReply(reply, 1).get(1)?.followUpOn, null);
  });

  it("skips broken items and unknown refs", () => {
    const reply = JSON.stringify({ leads: [{ ref: 1 }, { ...item, ref: 9 }, { ...item, ref: 2 }] });
    assert.deepEqual([...parseAnalysisReply(reply, 2).keys()], [2]);
  });

  it("returns nothing for text that is not JSON", () => {
    assert.equal(parseAnalysisReply("sorry", 3).size, 0);
  });
});
