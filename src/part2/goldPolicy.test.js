import test from "node:test";
import assert from "node:assert/strict";
import { classifyPart2GoldEligibility as classify, MAX_END_GOLD_RUNS } from "./goldPolicy.js";

const extra = { isEndContent: true, isDesignatedCharacter: false };

test("extra character eligibility uses six designations, independent of receipts, and requires opt-in", () => {
  assert.equal(MAX_END_GOLD_RUNS, 2);
  assert.equal(classify({ ...extra, designatedCount: 6, optedIn: true, designatedGoldReceivedCount: 0 }), "character-bound");
  assert.equal(classify({ ...extra, designatedCount: 6, optedIn: false }), "no-gold");
  assert.equal(classify({ ...extra, designatedCount: 6 }), "opt-in-required");
});
test("fewer than six designations allow a designation on clear or no gold", () => {
  assert.equal(classify({ ...extra, designatedCount: 5, optedIn: true }), "designates-on-clear");
  assert.equal(classify({ ...extra, designatedCount: 5, optedIn: false }), "no-gold");
});
test("unknown is not zero and old content is outside the rule", () => {
  for (const n of [undefined, null, -1, 7, "6"]) assert.equal(classify({ ...extra, designatedCount: n }), "unknown");
  assert.equal(classify({ isEndContent: false }), "not-end-content");
  assert.equal(classify({ ...extra, isDesignatedCharacter: true }), "designated");
});
