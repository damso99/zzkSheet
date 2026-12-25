import { fetchLostarkJson, getLostarkApiKey, sendJson } from "./_lostark.js";

const profileRequests = new Map();
const POWER_TTL_MS = 60_000;
const MAX_PROFILE_CACHE = 200;

function readPowerProfile(name, apiKey) {
  const key = name.toLowerCase();
  const now = Date.now();
  const existing = profileRequests.get(key);
  if (existing && now < existing.expires) return existing.promise;
  const promise = (async () => {
    try {
      const url = `https://developer-lostark.game.onstove.com/armories/characters/${encodeURIComponent(name)}/profiles`;
      const { body, response, validJson } = await fetchLostarkJson(url, apiKey, AbortSignal.timeout(5000));
      const rawPower = typeof body?.CombatPower === "number" || typeof body?.CombatPower === "string"
        ? String(body.CombatPower).trim().replaceAll(",", "") : "";
      const combatPower = /^\d+(?:\.\d+)?$/.test(rawPower) ? Number(rawPower) : null;
      if (response.ok && validJson && typeof body?.CharacterName === "string" &&
          body.CharacterName.toLowerCase() === key && Number.isFinite(combatPower) && combatPower > 0) {
        return { characterName: body.CharacterName, serverName: body.ServerName || "", combatPower };
      }
    } catch {
      // A missing/rate-limited profile must not break the roster or imply eligibility.
    }
    if (profileRequests.get(key)?.promise === promise) profileRequests.delete(key);
    return { combatPower: null };
  })();
  if (profileRequests.size >= MAX_PROFILE_CACHE) profileRequests.delete(profileRequests.keys().next().value);
  profileRequests.set(key, { promise, expires: now + POWER_TTL_MS });
  return promise;
}

export default async function handler(request, response) {
  const lostarkApiKey = getLostarkApiKey();

  if (!lostarkApiKey) {
    sendJson(response, 500, {
      error: "LOSTARK_API_KEY is missing. Add it to Vercel Environment Variables.",
    });
    return;
  }

  const url = new URL(request.url, `https://${request.headers.host || "localhost"}`);
  const characterName = url.searchParams.get("name")?.trim();

  if (!characterName) {
    sendJson(response, 400, { error: "name query is required." });
    return;
  }

  if (url.searchParams.get("view") === "power") {
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, await readPowerProfile(characterName, lostarkApiKey));
    return;
  }

  const apiUrl = `https://developer-lostark.game.onstove.com/characters/${encodeURIComponent(characterName)}/siblings`;

  try {
    const { body, response: apiResponse, validJson } = await fetchLostarkJson(apiUrl, lostarkApiKey);

    if (!apiResponse.ok) {
      sendJson(response, apiResponse.status, {
        error: "Lost Ark OpenAPI request failed.",
        detail: body,
      });
      return;
    }

    if (!validJson || (body !== null && (!Array.isArray(body) || body.some(
      (entry) => typeof entry?.CharacterName !== "string" || !entry.CharacterName.trim(),
    )))) {
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, 502, { error: "Unexpected Lost Ark OpenAPI roster response." });
      return;
    }

    sendJson(response, 200, { representative: characterName, characters: body ?? [] });
  } catch (error) {
    sendJson(response, 502, {
      error: "Failed to contact Lost Ark OpenAPI.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
