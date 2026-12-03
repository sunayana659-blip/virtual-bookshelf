// Shared shelf changes for the Vercel site: the same API as server.py, stored in Upstash Redis.
//
// Setup in the Vercel dashboard (once):
//   1. Storage → Create → Upstash for Redis (free) → connect it to this project.
//      That adds KV_REST_API_URL / KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL / _TOKEN).
//   2. Settings → Environment Variables → EDIT_KEY = a passcode of your choice.
//      Anyone can view the site; only devices that know the passcode can save changes.
//   3. Redeploy.
//
// GET  /api/edits[?since=<version>]  → { version, edits } (or { version, unchanged: true })
// PUT  /api/edits  { base, edits }    → { version }, or 409 with the newer copy to merge

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const EDIT_KEY = process.env.EDIT_KEY || "";
const K_VERSION = "shelf:version";
const K_EDITS = "shelf:edits";

// Saves only if nobody else saved since `base`; returns [saved?, version]
const SAVE_IF_CURRENT = `
local v = tonumber(redis.call('GET', KEYS[1]) or '0')
if v ~= tonumber(ARGV[1]) then return {0, v} end
redis.call('SET', KEYS[2], ARGV[2])
redis.call('SET', KEYS[1], v + 1)
return {1, v + 1}`;

async function redis(...command) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const data = await r.json();
  if (!r.ok || data.error) throw new Error(data.error || `redis ${r.status}`);
  return data.result;
}

async function readStore() {
  const [v, e] = await redis("MGET", K_VERSION, K_EDITS);
  return { version: Number(v || 0), edits: e ? JSON.parse(e) : {} };
}

function sameKey(given) {
  // constant-time comparison, so the passcode can't be guessed letter by letter
  const a = Buffer.from(String(given || "")), b = Buffer.from(EDIT_KEY);
  return a.length === b.length && require("crypto").timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) return res.status(503).json({ error: "storage not set up" });
  try {
    if (req.method === "GET") {
      const since = req.query.since;
      if (since !== undefined) {
        const v = Number((await redis("GET", K_VERSION)) || 0);
        if (String(v) === String(since)) return res.status(200).json({ version: v, unchanged: true });
      }
      return res.status(200).json(await readStore());
    }

    if (req.method === "PUT") {
      if (!EDIT_KEY) return res.status(503).json({ error: "EDIT_KEY not set" });
      if (!sameKey(req.headers["x-edit-key"])) return res.status(401).json({ error: "passcode needed" });
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (!body || typeof body.edits !== "object" || body.edits === null || !Number.isFinite(Number(body.base))) {
        return res.status(400).json({ error: "bad request" });
      }
      const [saved, version] = await redis("EVAL", SAVE_IF_CURRENT, 2, K_VERSION, K_EDITS, String(body.base), JSON.stringify(body.edits));
      if (saved) return res.status(200).json({ version });
      return res.status(409).json(await readStore()); // someone else saved first: merge and retry
    }

    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "method not allowed" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "storage error" });
  }
};
