// Part 2 preview only. Do not import into the live app until launch validation.
// Source: official notice 2026-11-25, section on end-content rewards.
export const DESIGNATED_GOLD_CHARACTER_COUNT = 6;

/**
 * Classifies the announced gold eligibility policy only, not reward amounts.
 * designatedGoldReceivedCount must represent confirmed distinct designated
 * characters who have satisfied the weekly receipt condition, not raid count.
 * This helper does not verify entry requirements, weekly caps or claims.
 */
export function classifyPart2GoldEligibility({
  isEndContent,
  isDesignatedCharacter,
  designatedGoldReceivedCount,
} = {}) {
  if (isEndContent === false) return "not-end-content";
  if (isEndContent !== true) return "unknown";
  if (isDesignatedCharacter === true) return "designated";
  if (isDesignatedCharacter !== false) return "unknown";

  if (!Number.isInteger(designatedGoldReceivedCount) ||
      designatedGoldReceivedCount < 0 ||
      designatedGoldReceivedCount > DESIGNATED_GOLD_CHARACTER_COUNT) {
    return "unknown";
  }

  return designatedGoldReceivedCount === DESIGNATED_GOLD_CHARACTER_COUNT
    ? "character-bound"
    : "pending-designated";
}
