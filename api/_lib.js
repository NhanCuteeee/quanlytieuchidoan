const crypto = require("crypto");
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOK = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

async function rd(cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOK, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const sign = (s) => crypto.createHmac("sha256", process.env.AUTH_SECRET).update(s).digest("base64url");
function mint(role, name) {
  const p = Buffer.from(JSON.stringify({ role, name, exp: Date.now() + 12 * 3600e3 })).toString("base64url");
  return p + "." + sign(p);
}
function verify(req) {
  const t = (req.headers.authorization || "").replace(/^Bearer /, "");
  const [p, s] = t.split(".");
  if (!p || !s) return null;
  const e = sign(p);
  if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
  try {
    const o = JSON.parse(Buffer.from(p, "base64url").toString());
    return o.exp > Date.now() ? o : null;
  } catch (x) {
    return null;
  }
}
module.exports = { rd, mint, verify, hasDb: !!(URL_ && TOK) };
