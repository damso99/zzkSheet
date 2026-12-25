import { MAX_END_GOLD_RUNS } from "../../part2/goldPolicy.js";

export const PART2_RULESET = "2026-12-23-part2";
const RAIDS = new Map([
  ["세르카", "세르카"], ["고통의마녀세르카", "세르카"],
  ["벨가르딘", "벨가르딘"], ["죽음의계율자벨가르딘", "벨가르딘"],
  ["지평", "지평의 성당"], ["지평의성당", "지평의 성당"],
]);
const MODES = new Map([["동료", "동료"], ["동료모드", "동료"], ["파티", "파티"], ["파티모드", "파티"]]);
const DIFFICULTY = { 동료: ["노말", "하드", "마스터"], 파티: ["하드", "마스터", "나이트메어"] };

export function cleanText(value) {
  return String(value ?? "").replace(/^[\s'"]+|[\s'"]+$/g, "").trim();
}
function key(value) {
  return cleanText(value).replace(/[\s,]/g, "").toLowerCase();
}
export function parseOptionalNumber(value) {
  const input = cleanText(value).replace(/,/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(input)) return null;
  const n = Number(input);
  return Number.isFinite(n) ? n : null;
}
function goldNumber(value) {
  const n = parseOptionalNumber(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function parseRosterCharacters(characters) {
  if (!Array.isArray(characters)) return [];
  const seen = new Map();
  for (const character of characters) {
    const characterName = cleanText(character?.CharacterName);
    const serverName = cleanText(character?.ServerName);
    const level = cleanText(character?.ItemAvgLevel || character?.ItemMaxLevel);
    const levelValue = parseOptionalNumber(level);
    if (!characterName) continue;
    const id = JSON.stringify([serverName, characterName]);
    // Do not infer combat power from item level. Only consume it if returned.
    const combatPower = parseOptionalNumber(character?.CombatPower);
    const entry = { id, characterName, serverName, level, levelValue,
      combatPower: combatPower > 0 ? combatPower : null,
      className: cleanText(character?.CharacterClassName) };
    const previous = seen.get(id);
    if (!previous || (entry.levelValue ?? -1) > (previous.levelValue ?? -1)) seen.set(id, entry);
  }
  return [...seen.values()].sort((a, b) => (b.levelValue ?? -1) - (a.levelValue ?? -1) ||
    a.characterName.localeCompare(b.characterName, "ko") || a.serverName.localeCompare(b.serverName, "ko"));
}

export function parsePart2GoldOptions(dataset) {
  if (dataset?.ruleset !== PART2_RULESET || !Array.isArray(dataset?.rows) ||
      typeof dataset.source !== "string" ||
      !/^https:\/\/(?:(?:cdn-)?lostark\.game\.onstove\.com|www\.inven\.co\.kr)\//.test(dataset.source)) return [];
  const records = new Map();
  const duplicated = new Set();
  for (const row of dataset.rows) {
    const raidName = RAIDS.get(key(row?.raidName));
    const mode = MODES.get(key(row?.mode));
    const difficulty = cleanText(row?.difficulty).replace(/^일반$/, "노말");
    if (!raidName || !mode || !DIFFICULTY[mode].includes(difficulty) ||
        (raidName === "지평의 성당" && difficulty === "나이트메어")) continue;
    const id = JSON.stringify([raidName, mode, difficulty]);
    const minLevel = parseOptionalNumber(row.minLevel);
    const minCombatPower = parseOptionalNumber(row.minCombatPower);
    const tradableGold = goldNumber(row.tradableGold);
    const boundGold = goldNumber(row.boundGold);
    const bonusCost = goldNumber(row.bonusCost);
    if (records.has(id)) duplicated.add(id);
    records.set(id, {
      id, raidName, mode, difficulty, minLevel, minCombatPower, tradableGold, boundGold,
      totalGold: tradableGold === null || boundGold === null ? null : tradableGold + boundGold,
      bonusCost,
    });
  }
  return [...records.values()].filter((option) => !duplicated.has(option.id));
}

export function classifyEntry(character, option) {
  if (!Number.isFinite(option?.minCombatPower) || !Number.isFinite(character?.combatPower)) return "unknown";
  return character.combatPower >= option.minCombatPower ? "eligible" : "ineligible";
}
export function canSelectOption(character, option) {
  return option?.totalGold > 0 && Number.isFinite(option.minCombatPower) &&
    classifyEntry(character, option) !== "ineligible";
}
export function compareGoldOptions(a, b, metric = "total") {
  return (metric === "tradable" ? b.tradableGold - a.tradableGold : b.totalGold - a.totalGold) ||
    (metric === "tradable" ? b.totalGold - a.totalGold : b.tradableGold - a.tradableGold) ||
    b.minCombatPower - a.minCombatPower || a.id.localeCompare(b.id, "ko");
}
export function getOptimalRaidSelection(character, options, metric = "total") {
  const byRaid = new Map();
  const sorted = options.filter((option) => canSelectOption(character, option) &&
    classifyEntry(character, option) === "eligible").sort((a, b) => compareGoldOptions(a, b, metric));
  for (const row of sorted) if (!byRaid.has(row.raidName)) byRaid.set(row.raidName, row.id);
  const selection = [...byRaid.values()].slice(0, MAX_END_GOLD_RUNS);
  while (selection.length < MAX_END_GOLD_RUNS) selection.push("");
  return selection;
}
