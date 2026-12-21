const crypto = require("crypto");
const { mint } = require("./_lib");
const h = (a) => crypto.createHash("sha256").update(String(a)).digest();
const same = (a, b) => crypto.timingSafeEqual(h(a), h(b));

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const e = process.env;
  if (!e.AUTH_SECRET || !e.ADMIN_PASSWORD || !e.REPORT_PASSWORD)
    return res.status(500).json({ error: "Máy chủ chưa cấu hình AUTH_SECRET, ADMIN_PASSWORD, REPORT_PASSWORD." });
  const { u, p } = req.body || {};
  const L = u === "quantri" ? ["admin", "Quản trị viên", e.ADMIN_PASSWORD]
          : u === "baocao" ? ["report", "Cán bộ báo cáo", e.REPORT_PASSWORD] : null;
  if (!L || !same(p, L[2])) {
    await new Promise((r) => setTimeout(r, 700));
    return res.status(401).json({ error: "Sai tên đăng nhập hoặc mật khẩu." });
  }
  res.json({ token: mint(L[0], L[1]), role: L[0], name: L[1] });
};
