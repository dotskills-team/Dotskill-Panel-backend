import assert from "node:assert/strict";
import { test } from "node:test";

import { groupRows, type ListItem } from "./domain-hosting.records";

const item = (_id: string, targetType: ListItem["targetType"], extra: Partial<ListItem> = {}): ListItem => ({
  _id,
  targetType,
  expiryDate: "2027-06-01",
  status: "active",
  ...extra,
});

const ids = (result: ReturnType<typeof groupRows<ListItem>>) => result.rows.map((row) => row.items.map((i) => i._id));
const all = (items: ListItem[]) => new Set(items.map((i) => String(i._id)));

test("domain and hosting of one project or customer share a row, nearest expiry first", () => {
  const items = [
    item("d1", "domain", { project: { _id: "p1" } }),
    item("h1", "hosting", { project: { _id: "p1" }, expiryDate: "2027-05-01" }),
    item("d2", "domain", { clientName: "Rahim", expiryDate: "2027-01-01" }),
    item("h2", "hosting", { clientName: "rahim ", expiryDate: null }),
    item("d3", "domain"),
    item("h3", "hosting", { linkedDomains: [{ _id: "d3" }] }),
    item("h4", "hosting", { expiryDate: null }),
  ];

  assert.deepEqual(ids(groupRows(items, all(items), 1, 10)), [["d2", "h2"], ["h1", "d1"], ["d3", "h3"], ["h4"]]);
  assert.equal(groupRows(items, all(items), 2, 3).total, 4);
  assert.deepEqual(ids(groupRows(items, all(items), 2, 3)), [["h4"]]);
});

test("a match brings its partner along, but not a cancelled one", () => {
  const items = [
    item("d1", "domain", { project: { _id: "p1" } }),
    item("h1", "hosting", { project: { _id: "p1" } }),
    item("h2", "hosting", { project: { _id: "p1" }, status: "cancelled" }),
    item("d2", "domain", { project: { _id: "p2" } }),
  ];

  assert.deepEqual(ids(groupRows(items, new Set(["d1"]), 1, 10)), [["d1", "h1"]]);
});
