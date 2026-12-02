import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { computeCommission, computeCommissionLedger } from "./project.commission.utils";
import { PaymentCategory, PaymentStatus, ProjectStatus } from "./project.interface";

const payments = [
  { amount: 30000, status: PaymentStatus.ADVANCED },
  { amount: 20000, status: PaymentStatus.COMPLETE },
  { amount: 50000, status: PaymentStatus.DUE },
  { amount: 5000, status: PaymentStatus.COMPLETE, category: PaymentCategory.MAINTENANCE },
];

describe("project commission", () => {
  it("splits the commission into earned and pending", () => {
    assert.deepEqual(computeCommission({ budget: 100000, commissionPercentage: 10, payments }), {
      commissionAmount: 10000,
      earnedAmount: 5000,
      pendingAmount: 5000,
    });
  });

  it("never earns more than the total when the client overpays", () => {
    const out = computeCommission({ budget: 40000, commissionPercentage: 10, payments });
    assert.equal(out.earnedAmount, 4000);
    assert.equal(out.pendingAmount, 0);
  });

  it("expects nothing more from a cancelled project", () => {
    const out = computeCommission({
      budget: 100000,
      commissionPercentage: 10,
      payments,
      status: ProjectStatus.CANCELLED,
    });
    assert.deepEqual(out, { commissionAmount: 5000, earnedAmount: 5000, pendingAmount: 0 });
  });

  it("returns zeros without a budget or percentage", () => {
    const zero = { commissionAmount: 0, earnedAmount: 0, pendingAmount: 0 };
    assert.deepEqual(computeCommission({ commissionPercentage: 10, payments }), zero);
    assert.deepEqual(computeCommission({ budget: 100000, payments }), zero);
  });

  it("tracks what is paid, due and still payable", () => {
    const project = { budget: 100000, commissionPercentage: 10, payments };

    const unpaid = computeCommissionLedger(project);
    assert.equal(unpaid.payState, "UNPAID");
    assert.equal(unpaid.dueAmount, 5000);
    assert.equal(unpaid.remainingAmount, 10000);

    const partial = computeCommissionLedger(project, 3000);
    assert.equal(partial.payState, "PARTIAL");
    assert.equal(partial.dueAmount, 2000);
    assert.equal(partial.remainingAmount, 7000);

    const paid = computeCommissionLedger(project, 10000);
    assert.equal(paid.payState, "PAID");
    assert.equal(paid.dueAmount, 0);
    assert.equal(paid.remainingAmount, 0);
  });

  it("never reports a negative balance after the value is lowered", () => {
    const out = computeCommissionLedger({ budget: 20000, commissionPercentage: 10, payments }, 5000);
    assert.equal(out.remainingAmount, 0);
    assert.equal(out.dueAmount, 0);
  });

  it("counts only the paid money for a project in the trash", () => {
    const out = computeCommissionLedger(
      { budget: 100000, commissionPercentage: 10, payments, isDeleted: true },
      3000,
    );
    assert.equal(out.commissionAmount, 3000);
    assert.equal(out.remainingAmount, 0);
    assert.equal(out.payState, "PAID");
  });

  it("rounds to two decimals", () => {
    assert.equal(computeCommission({ budget: 1000, commissionPercentage: 3.333 }).commissionAmount, 33.33);
  });
});
