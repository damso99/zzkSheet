const LOSTARK_BASE_URL = "https://developer-lostark.game.onstove.com";
const CACHE_TTL_MS = 5 * 60 * 1000;
const characterCache = new Map();
const characterInFlight = new Map();

const CHARACTER_ENDPOINTS = {
  summary: "",
  profile: "profiles",
  equipment: "equipment",
  avatars: "avatars",
  combatSkills: "combat-skills",
  engravings: "engravings",
  arkPassive: "arkpassive",
  arkGrid: "arkgrid",
  cards: "cards",
  gems: "gems",
};

export function sendJson(response, status, body) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

export function getLostarkApiKey() {
  return String(
    process.env.LOSTARK_API_KEY ||
      process.env.LOSTARK_OPENAPI_KEY ||
      process.env.LOSTARK_API_JWT ||
      process.env.LOSTARK_JWT ||
      process.env.VITE_LOSTARK_API_KEY ||
      "",
  )
    .replace(/^["']|["']$/g, "")
    .trim();
}

export async function getLostarkCharacterBundle(characterName) {
  const safeCharacterName = String(characterName || "").trim();

  if (!safeCharacterName) {
    return { status: 400, body: { error: "characterName path parameter is required." } };
  }

  const lostarkApiKey = getLostarkApiKey();
  if (!lostarkApiKey) {
    return {
      status: 503,
      body: {
        code: "MISSING_LOSTARK_API_KEY",
        error: "LOSTARK_API_KEY is missing. Add it to server environment variables.",
        detail:
          "Vercel Environment Variables에 LOSTARK_API_KEY를 추가한 뒤 Production 재배포를 해주세요. 프론트 번들에는 키를 넣지 않습니다.",
      },
    };
  }

  const cacheKey = safeCharacterName.toLocaleLowerCase("ko-KR");
  const cached = characterCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < CACHE_TTL_MS) {
    return {
      status: 200,
      body: {
        ...cached.body,
        cache: { hit: true, ttlMs: CACHE_TTL_MS },
      },
    };
  }

  if (characterInFlight.has(cacheKey)) {
    return characterInFlight.get(cacheKey);
  }

  const encodedName = encodeURIComponent(safeCharacterName);
  const requestPromise = (async () => {
    const endpoints = Object.entries(CHARACTER_ENDPOINTS);
    const settledEntries = await Promise.allSettled(
      endpoints.map(async ([key, endpoint]) => {
        const apiUrl = `${LOSTARK_BASE_URL}/armories/characters/${encodedName}${endpoint ? `/${endpoint}` : ""}`;
        const { body, response, validJson } = await fetchLostarkJson(apiUrl, lostarkApiKey);

        if (!response.ok) {
          return { error: { status: response.status, statusText: response.statusText, detail: validJson ? body : null } };
        }

        if (!validJson || !isValidArmorySection(key, body)) {
          return { error: { status: 502, detail: "Unexpected Lost Ark OpenAPI response." } };
        }

        return { body };
      }),
    );

    const armory = {};
    const errors = {};

    for (const [index, entry] of settledEntries.entries()) {
      // A network error belongs to its endpoint, even if fetch never returned.
      const [key] = endpoints[index];
      if (entry.status === "rejected") {
        errors[key] = { status: 502, detail: "Failed to contact Lost Ark OpenAPI." };
        continue;
      }
      if (entry.value.error) errors[key] = entry.value.error;
      else armory[key] = entry.value.body;
    }

    if (!isProfile(armory.profile) && !isProfile(armory.summary?.ArmoryProfile)) {
      const explicitlyMissing = armory.profile === null && (armory.summary === null || armory.summary?.ArmoryProfile === null);
      return {
        status: errors.profile?.status || (explicitlyMissing ? 404 : 502),
        body: {
          error: explicitlyMissing ? "Lost Ark character not found." : "Lost Ark OpenAPI profile request failed.",
          detail: errors.profile?.detail,
          errors,
        },
      };
    }

    const complete = Object.keys(errors).length === 0;
    const body = {
      characterName: safeCharacterName,
      fetchedAt: new Date().toISOString(),
      armory,
      errors,
      cache: { hit: false, ttlMs: complete ? CACHE_TTL_MS : 0 },
    };

    if (complete) characterCache.set(cacheKey, {
      createdAt: Date.now(),
      body,
    });

    return { status: 200, body };
  })();

  characterInFlight.set(cacheKey, requestPromise);

  try {
    return await requestPromise;
  } finally {
    if (characterInFlight.get(cacheKey) === requestPromise) {
      characterInFlight.delete(cacheKey);
    }
  }
}

const ARRAY_SECTIONS = new Set(["equipment", "avatars", "combatSkills"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isProfile(value) {
  return isRecord(value) && typeof value.CharacterName === "string" && Boolean(value.CharacterName.trim());
}

function isValidArmorySection(key, value) {
  // A valid JSON null represents an absent optional section; an empty HTTP
  // body or an HTML error document is not a successful empty response.
  if (value === null) return true;
  if (key === "profile") return isProfile(value);
  if (key === "summary") return isRecord(value) && Object.hasOwn(value, "ArmoryProfile") &&
    (value.ArmoryProfile === null || isProfile(value.ArmoryProfile));
  return ARRAY_SECTIONS.has(key) ? Array.isArray(value) && value.every(isRecord) : isRecord(value);
}

export async function fetchLostarkJson(apiUrl, lostarkApiKey) {
  const response = await fetch(apiUrl, {
    headers: {
      accept: "application/json",
      authorization: `bearer ${lostarkApiKey}`,
    },
  });
  const text = await response.text();

  try {
    return { body: JSON.parse(text), response, validJson: true };
  } catch {
    return { body: null, response, validJson: false };
  }
}
