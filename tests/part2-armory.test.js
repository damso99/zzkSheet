import test from "node:test";
import assert from "node:assert/strict";
import armory from "../api/lostark/characters/[characterName].js";
import roster from "../api/roster.js";

async function invoke(handler, url) {
  const headers = {};
  const response = {
    setHeader(name, value) { headers[name.toLowerCase()] = value; },
    end(value) { this.body = JSON.parse(value); },
  };
  await handler({ url, headers: {} }, response);
  return { status: response.statusCode, body: response.body, headers };
}

test("armory and roster distinguish temporary invalid data from empty results", async (t) => {
  const oldKey = process.env.LOSTARK_API_KEY;
  process.env.LOSTARK_API_KEY = "fixture";
  t.after(() => {
    if (oldKey === undefined) delete process.env.LOSTARK_API_KEY;
    else process.env.LOSTARK_API_KEY = oldKey;
  });

  let phase = "partial";
  let count = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    count += 1;
    assert.doesNotMatch(url, /\/(?:gems|cards)$/);
    if (phase === "network") throw new Error("offline");
    if (phase === "missing") return Response.json(null);
    if (phase === "summary-only" && url.endsWith("/profiles")) throw new Error("offline");
    if (phase === "summary-only" && url.endsWith("/Fixture4")) return Response.json({ ArmoryProfile: { CharacterName: "Fixture4" } });
    if (phase === "invalid") return new Response("<html>maintenance</html>");
    if (url.endsWith("/siblings")) return Response.json([]);
    if (url.endsWith("/profiles")) return Response.json({ CharacterName: "Fixture" });
    if (url.endsWith("/Fixture")) return Response.json({ ArmoryProfile: { CharacterName: "Fixture" } });
    if (phase === "partial" && url.endsWith("/combat-skills")) return Response.json({}, { status: 429 });
    return Response.json(null);
  });

  const path = "/api/lostark/characters/Fixture";
  const [partial, same] = await Promise.all([invoke(armory, path), invoke(armory, path)]);
  assert.equal(count, 8);
  assert.equal(same.status, 200);
  assert.equal(partial.body.armory.profile.CharacterName, "Fixture");
  assert.equal(partial.body.errors.combatSkills.status, 429);
  assert.equal(partial.body.cache.ttlMs, 0);
  assert.equal(partial.headers["vercel-cdn-cache-control"], "no-store");

  phase = "valid";
  const recovered = await invoke(armory, path);
  assert.equal(recovered.body.armory.combatSkills, null);
  assert.deepEqual(recovered.body.errors, {});
  assert.equal(recovered.body.cache.hit, false);
  assert.equal(count, 16);
  assert.equal((await invoke(armory, path)).body.cache.hit, true);
  assert.equal(count, 16);
  assert.deepEqual((await invoke(roster, "/api/roster?name=Fixture")).body.characters, []);

  phase = "invalid";
  assert.equal((await invoke(armory, path + "2")).status, 502);
  assert.equal((await invoke(roster, "/api/roster?name=Fixture")).status, 502);
  phase = "network";
  const failed = await invoke(armory, path + "3");
  assert.equal(failed.status, 502);
  assert.equal(failed.body.errors.profile.status, 502);
  phase = "summary-only";
  const fallback = await invoke(armory, path + "4");
  assert.equal(fallback.status, 200);
  assert.equal(fallback.body.armory.summary.ArmoryProfile.CharacterName, "Fixture4");
  assert.equal(fallback.body.cache.ttlMs, 0);
  phase = "missing";
  assert.equal((await invoke(armory, path + "5")).status, 404);
});

test("selected roster profile resolves only verified combat power; fallbacks are not cached", async t => {
  const previous = process.env.LOSTARK_API_KEY;
  process.env.LOSTARK_API_KEY = "fixture";
  t.after(() => {
    if (previous === undefined) delete process.env.LOSTARK_API_KEY;
    else process.env.LOSTARK_API_KEY = previous;
  });
  let count = 0;
  t.mock.method(globalThis, "fetch", async url => {
    count++;
    assert.match(url, /\/armories\/characters\/PowerFixture\/profiles$/);
    if (count === 1) return Response.json(null, { status: 429 });
    return Response.json({ CharacterName: "PowerFixture", ServerName: "테스트", CombatPower: "3,400.50" });
  });
  const path = "/api/roster?name=PowerFixture&view=power";
  assert.equal((await invoke(roster, path)).body.combatPower, null);
  const [one,two] = await Promise.all([invoke(roster,path), invoke(roster,path)]);
  assert.equal(count, 2);
  assert.deepEqual(two.body, one.body);
  assert.deepEqual(one.body, {characterName:"PowerFixture", serverName:"테스트", combatPower:3400.5});
  assert.equal(one.headers["cache-control"], "no-store");
});
