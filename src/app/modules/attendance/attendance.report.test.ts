import assert from "node:assert/strict";
import { test } from "node:test";

import { parseReport, REPORT_MAX_CHARS, textToReport, toCsv } from "./attendance.report";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...content: unknown[]) => ({ type: "doc", content });

test("keeps allowed formatting and writes numbered and bullet lists as text", () => {
  const { content, text } = parseReport(
    doc(
      { type: "paragraph", content: [{ type: "text", text: "Today", marks: [{ type: "bold" }] }] },
      {
        type: "orderedList",
        attrs: { start: 1, type: null },
        content: [
          {
            type: "listItem",
            content: [paragraph("Design"), { type: "bulletList", content: [{ type: "listItem", content: [paragraph("Logo")] }] }],
          },
          { type: "listItem", content: [paragraph("Meeting")] },
        ],
      },
    ),
  );
  assert.equal(text, "Today\n1. Design\n   • Logo\n2. Meeting");
  assert.deepEqual(content.content![0].content![0].marks, [{ type: "bold" }]);
  assert.equal(content.content![1].attrs, undefined);
});

test("rejects empty reports, unknown nodes, unknown marks and long text", () => {
  assert.throws(() => parseReport(undefined));
  assert.throws(() => parseReport(doc({ type: "paragraph" })));
  assert.throws(() => parseReport(textToReport("-  \n1. ")));
  assert.throws(() => parseReport(doc({ type: "image", attrs: { src: "x" } })));
  assert.throws(() =>
    parseReport(doc({ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "link" }] }] })),
  );
  assert.throws(() => parseReport(doc(paragraph("a".repeat(REPORT_MAX_CHARS + 1)))));
});

test("accepts Bangla text and converts assistant lines into lists", () => {
  assert.equal(parseReport(textToReport("1. ডিজাইন\n2) মিটিং\n- কল")).text, "1. ডিজাইন\n2. মিটিং\n• কল");
});

test("CSV quotes cells and neutralises formulas", () => {
  assert.equal(toCsv([['say "hi"', "=1+1", "a\nb"]]), '"say ""hi""","\'=1+1","a\nb"');
});
