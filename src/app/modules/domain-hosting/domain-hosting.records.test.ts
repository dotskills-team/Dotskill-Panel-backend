import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeByExpiry } from "./domain-hosting.records";

test("merges both kinds, nearest expiry first, one page at a time", () => {
  const domains = [{ id: "d1", expiryDate: "2027-01-01" }, { id: "d2", expiryDate: "2027-03-01" }];
  const hosting = [{ id: "h1", expiryDate: "2026-12-01" }, { id: "h2", expiryDate: "2027-02-01" }];
  assert.deepEqual(mergeByExpiry(domains, hosting, 1, 3).map((r) => r.id), ["h1", "d1", "h2"]);
  assert.deepEqual(mergeByExpiry(domains, hosting, 2, 3).map((r) => r.id), ["d2"]);
  assert.deepEqual(mergeByExpiry([{ id: "none", expiryDate: null }], hosting, 1, 3).map((r) => r.id), ["h1", "h2", "none"]);
});
