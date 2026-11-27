import test from "node:test";
import assert from "node:assert/strict";
import { classifyPart2GoldEligibility as classify } from "./goldPolicy.js";

const extra = { isEndContent: true, isDesignatedCharacter: false };

test("non-end content has no Part 2 end-content gold eligibility", () => {
  assert.equal(classify({ isEndContent: false, isDesignatedCharacter: true }), "not-end-content");
});

test("designated character is classified separately from extra characters", () => {
  assert.equal(classify({ isEndContent: true, isDesignatedCharacter: true }), "designated");
});

test("extra character waits until all six designated characters meet receipt condition", () => {
  for (let count = 0; count < 6; count++) {
    assert.equal(classify({ ...extra, designatedGoldReceivedCount: count }), "pending-designated");
  }
  assert.equal(classify({ ...extra, designatedGoldReceivedCount: 6 }), "character-bound");
});

test("missing or invalid receipt counts are unknown, not zero", () => {
  for (const count of [undefined, null, -1, 7, 5.5, "6", NaN]) {
    assert.equal(classify({ ...extra, designatedGoldReceivedCount: count }), "unknown");
  }
});

test("unknown content or designation does not imply eligibility", () => {
  assert.equal(classify(), "unknown");
  assert.equal(classify({ isEndContent: true, designatedGoldReceivedCount: 6 }), "unknown");
});
