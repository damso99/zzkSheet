import assert from "node:assert/strict";
import test from "node:test";
import { buildRaidSchedule } from "../src/pages/RaidSchedulePage/utils/raidParser.js";
import { canSelectOption, classifyEntry, getOptimalRaidSelection, parsePart2GoldOptions, parseRosterCharacters } from "../src/pages/WeeklyGoldPage/part2GoldOptions.js";

const source = "https://lostark.game.onstove.com/News/Update/List";
const row = (raidName, fields = {}) => ({
  raidName, mode: "파티", difficulty: "하드", minLevel: 1700, minCombatPower: 1500,
  tradableGold: 80, boundGold: 20, bonusCost: 10, ...fields,
});
const makeData = (rows) => ({ruleset: "2026-12-23-part2", source, rows});
const fixture = [
  row("고통의 마녀, 세르카"),
  row("세르카", {difficulty: "마스터", minCombatPower: 2300, tradableGold: 500}),
  row("벨가르딘", {tradableGold: 90, bonusCost: null}),
  row("벨가르딘", {mode: "동료", tradableGold: 40, boundGold: 100}),
  row("지평의 성당", {tradableGold: 60, boundGold: 20}),
  row("지평의 성당", {difficulty: "나이트메어"}),
  row("카멘", {tradableGold: 99999}),
];
const character = {levelValue: 1800, combatPower: 1800};

test("only confirmed 2부 modes, no legacy or impossible tier; keys survive row reordering", () => {
  assert.deepEqual(parsePart2GoldOptions({rows: fixture}), []);
  const parsed = parsePart2GoldOptions(makeData(fixture));
  assert.equal(parsed.length, 5);
  assert.deepEqual(parsed.map(o => o.id).sort(), parsePart2GoldOptions(makeData([...fixture].reverse())).map(o => o.id).sort());
  assert.equal(parsed.find(o => o.raidName === "벨가르딘" && o.mode === "파티").bonusCost, null);
});

test("recommendation limits to two distinct raids and checks both thresholds", () => {
  const parsed = parsePart2GoldOptions(makeData(fixture));
  const resolved = (mode) => getOptimalRaidSelection(character, parsed, mode).map(id => parsed.find(x => x.id === id));
  assert.deepEqual(resolved("total").map(o => [o.raidName, o.mode]), [["벨가르딘", "동료"], ["세르카", "파티"]]);
  assert.deepEqual(resolved("tradable").map(o => [o.raidName, o.mode]), [["벨가르딘", "파티"], ["세르카", "파티"]]);
  assert.deepEqual(getOptimalRaidSelection({levelValue: 1600, combatPower: 9000}, parsed), ["", ""]);
});

test("unknown power can be manually estimated but never confirmed or auto-selected", () => {
  const parsed = parsePart2GoldOptions(makeData(fixture));
  const unknown = {levelValue: 1800, combatPower: null};
  assert.equal(classifyEntry(unknown, parsed[0]), "unknown");
  assert.equal(canSelectOption(unknown, parsed[0]), true);
  assert.deepEqual(getOptimalRaidSelection(unknown, parsed), ["", ""]);
  const [pending] = parsePart2GoldOptions(makeData([row("세르카", {boundGold: ""})]));
  assert.equal(pending.totalGold, null);
  assert.equal(canSelectOption(character, pending), false);
});

test("aliases for the same raid mode and tier do not make duplicate reward rows", () => {
  assert.deepEqual(parsePart2GoldOptions(makeData([row("세르카"), row("고통의 마녀, 세르카")])), []);
});

test("roster identity is stable across reorder, and unavailable power stays unknown", () => {
  const rows = [
    {CharacterName: "표본가", ServerName: "루페온", ItemAvgLevel: "1,750.00", CombatPower: "1,400.25"},
    {CharacterName: "표본나", ServerName: "루페온", ItemAvgLevel: "1,720.00"},
  ];
  const result = parseRosterCharacters(rows);
  assert.deepEqual(result, parseRosterCharacters(rows.toReversed()));
  assert.equal(result[0].combatPower, 1400.25);
  assert.equal(result[1].combatPower, null);
});

test("schedule keeps each 2부 and legacy party in its own columns", () => {
  const names = ["표본가", "표본나", "표본다", "표본라", "표본마"];
  const settingRows = [["", "Character"], ...names.map((n) => ["", n, "", "1700", "10", "", "", "", "", n + " 담당"])];
  const result = buildRaidSchedule({settingRows, raidCalendarRows: [
    ["", "고통의 마녀, 세르카 (마스터)", "", "지평의 성당 하드", "", "카제로스"],
    ["2026. 12. 23", "", "", "", "", ""],
    ["22:00", ...names],
  ]});
  assert.deepEqual(result.map((r) => [r.raidName, r.startCol, r.endCol, r.participants.map((p) => p.characterName)]), [
    ["세르카 마스터", 1, 2, names.slice(0, 2)],
    ["지평의 성당 하드", 3, 4, names.slice(2, 4)],
    ["카제로스", 5, 5, names.slice(4)],
  ]);
  assert.equal(result[0].participants[0].ownerName, "표본가 담당");
  assert.equal(result[0].time, "22:00");
});

test("existing equipment list retains Part 2 items with the legacy JSON shape and missing quality", async () => {
  const { normalizeCharacterDetail, EMPTY_TEXT } = await import("../src/pages/RaidSchedulePage/utils/characterParser.js");
  const types = ["무기","완갑","투구","견갑","상의","하의","장갑","허리띠",
    "목걸이","귀걸이","귀걸이","반지","반지","팔찌","성물","인장"];
  const payload = {armory:{equipment:types.map(Type => ({Type,Name:`표본 ${Type}`}))}};
  const {equipment} = normalizeCharacterDetail(payload);
  assert.equal(equipment.length, 16);
  assert.equal(equipment.find(x => x.type === "성물").category, "accessory");
  assert.equal(equipment.find(x => x.type === "인장").category, "accessory");
  assert.equal(equipment.find(x => x.type === "완갑").quality, EMPTY_TEXT);
});
