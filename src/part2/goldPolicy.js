// 2026-12-23 official patch notes: designation, not prior receipts.
export const DESIGNATED_GOLD_CHARACTER_COUNT = 6;
export const MAX_END_GOLD_RUNS = 2;

export function classifyPart2GoldEligibility({isEndContent, isDesignatedCharacter, designatedCount, optedIn} = {}) {
  if (isEndContent === false) return "not-end-content";
  if (isEndContent !== true) return "unknown";
  if (isDesignatedCharacter === true) return "designated";
  if (isDesignatedCharacter !== false || !Number.isInteger(designatedCount) ||
      designatedCount < 0 || designatedCount > DESIGNATED_GOLD_CHARACTER_COUNT) return "unknown";
  if (optedIn === false) return "no-gold";
  if (optedIn !== true) return "opt-in-required";
  return designatedCount === DESIGNATED_GOLD_CHARACTER_COUNT ? "character-bound" : "designates-on-clear";
}
