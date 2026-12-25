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

test("recommendation limits to two distinct raids and checks combat power only", () => {
  const parsed = parsePart2GoldOptions(makeData(fixture));
  const resolved = (mode) => getOptimalRaidSelection(character, parsed, mode).map(id => parsed.find(x => x.id === id));
  assert.deepEqual(resolved("total").map(o => [o.raidName, o.mode]), [["벨가르딘", "동료"], ["세르카", "파티"]]);
  assert.deepEqual(resolved("tradable").map(o => [o.raidName, o.mode]), [["벨가르딘", "파티"], ["세르카", "파티"]]);
  assert.deepEqual(getOptimalRaidSelection({levelValue: 1600, combatPower: 1499}, parsed), ["", ""]);
  assert.deepEqual(getOptimalRaidSelection({levelValue: null, combatPower: 1800}, parsed), getOptimalRaidSelection(character, parsed));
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

test("official 2부 dataset enables 17 tiers and keeps bound, tradable and paid gold separate", async () => {
  const { readFile } = await import("node:fs/promises");
  const data = JSON.parse(await readFile(new URL("../src/part2/endContentGold.json", import.meta.url), "utf8"));
  const options = parsePart2GoldOptions(data);
  assert.equal(options.length, 17);
  assert.deepEqual(parsePart2GoldOptions({...data, source: data.source.replace("/uploadfiles/", ".invalid/uploadfiles/")}), []);
  const find = (raid, mode, tier) => options.find(o => o.raidName === raid && o.mode === mode && o.difficulty === tier);
  const values = o => [o.minLevel, o.minCombatPower, o.tradableGold, o.boundGold, o.totalGold, o.bonusCost];
  assert.deepEqual(values(find("지평의 성당", "파티", "마스터")), [1740, 3900, 0, 50000, 50000, 16000]);
  assert.deepEqual(values(find("세르카", "파티", "하드")), [1715, 2650, 10500, 31500, 42000, 13440]);
  assert.deepEqual(values(find("세르카", "파티", "나이트메어")), [1765, 6900, 48000, 16000, 64000, 20480]);
  assert.deepEqual(values(find("벨가르딘", "파티", "나이트메어")), [1790, 8800, 75000, 0, 75000, 24000]);
  const night = find("벨가르딘", "파티", "나이트메어");
  assert.equal(classifyEntry({levelValue: 1790, combatPower: 8799}, night), "ineligible");
  assert.equal(classifyEntry({levelValue: 1790, combatPower: 8800}, night), "eligible");
  assert.deepEqual(getOptimalRaidSelection({levelValue: 1790, combatPower: 8800}, options), [night.id, find("세르카", "파티", "나이트메어").id]);
});

test("public OpenAPI v11 fields keep character details working without removed endpoints", async () => {
  const { normalizeCharacterDetail } = await import("../src/pages/RaidSchedulePage/utils/characterParser.js");
  const normalized = normalizeCharacterDetail({ armory: {
    equipment: [{ Type: "성물", Name: "표본 성물", EnhanceLevel: 11, EnhanceTier: 2, EnchantLevel: 5 }],
    combatSkills: [
      { Name: "용출권", Level: 14, DamageGem: { Name: "광휘", Level: 8 }, HasteGem: { Name: "광휘", Level: 7 } },
      { Name: "미장착", Level: 1, DamageGem: null, HasteGem: null },
    ],
    engravings: { Effects: [{ Name: "원한", Grade: "유물", Level: 4, EnhanceLevel: 2 }] },
    arkPassive: { Styles: [{ Name: "일격", IsLearned: true }], Stats: [{ Name: "진화", Point: 80 }] },
  } });
  assert.deepEqual(normalized.gems.map(g => [g.skillName, g.level, g.effectType]), [["용출권", "8", "데미지"], ["용출권", "7", "쿨감"]]);
  assert.equal(normalized.engravings[0].enhanceLevel, 2);
  assert.equal(normalized.equipment[0].enhancement, 11);
  assert.equal(normalized.equipment[0].enchantLevel, 5);
  assert.equal(normalized.arkPassive.styles[0].learned, true);
  assert.equal(normalized.arkPassive.sections[0].value, "80");
  assert.equal(normalized.arkPassive.isArkPassive, null);
});

test("power-only recommendations match all 11 sheet bands without requiring item level", async () => {
  const { readFile } = await import("node:fs/promises");
  const raw = JSON.parse(await readFile(new URL("../src/part2/endContentGold.json", import.meta.url), "utf8"));
  const rows = parsePart2GoldOptions(raw);
  const bands = [[1000, 30000], [1250, 60000], [2000, 70000], [2350, 80000], [2650, 82000],
    [3400, 92000], [3900, 100000], [4400, 100000], [5700, 112000], [6900, 126000], [8800, 139000]];
  for (const [combatPower, amount] of bands) {
    const options = getOptimalRaidSelection({levelValue: null, combatPower}, rows)
      .filter(Boolean).map(id => rows.find(row => row.id === id));
    assert.equal(options.reduce((sum, row) => sum + row.totalGold, 0), amount, String(combatPower));
    assert.equal(new Set(options.map(row => row.raidName)).size, options.length);
  }
  const result = getOptimalRaidSelection({levelValue: 1715, combatPower: 3400}, rows);
  assert.equal(result.filter(Boolean).reduce((sum, id) => sum + rows.find(row => row.id === id).totalGold, 0), 92000);
  const tie = getOptimalRaidSelection({combatPower: 4400}, rows)
    .map(id => rows.find(row => row.id === id));
  assert.equal(tie.reduce((sum, row) => sum + row.tradableGold, 0), 50000);
  assert.deepEqual(getOptimalRaidSelection({levelValue: 1790, combatPower: null}, rows), ["", ""]);
  assert.equal(parseRosterCharacters([{CharacterName: "자료 없음", CombatPower: 3400}])[0].levelValue, null);
  const [unverified] = parsePart2GoldOptions(makeData([row("세르카", {minCombatPower: null})]));
  assert.equal(canSelectOption({combatPower: 8800}, unverified), false);
});
