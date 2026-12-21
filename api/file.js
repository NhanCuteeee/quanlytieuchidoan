const crypto = require("crypto");
const { rd, verify, hasDb } = require("./_lib");

const OK = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const MAX = 3000000; // 3 MB mỗi tệp (giới hạn body của Vercel là khoảng 4,5 MB sau khi mã hóa base64)

module.exports = async (req, res) => {
  try {
    if (!process.env.AUTH_SECRET || !hasDb) return res.status(500).json({ error: "Máy chủ chưa cấu hình đầy đủ." });
    const u = verify(req);
    if (!u) return res.status(401).json({ error: "Chưa đăng nhập hoặc phiên đã hết hạn." });

    if (req.method === "GET") {
      const id = String((req.query && req.query.id) || "");
      if (!/^[a-f0-9-]{36}$/.test(id)) return res.status(400).json({ error: "Mã tệp không hợp lệ." });
      const m = await rd(["HGET", "doan:fmeta", id]);
      const d = await rd(["GET", "doan:file:" + id]);
      if (!m || !d) return res.status(404).json({ error: "Không tìm thấy tệp." });
      const meta = JSON.parse(m);
      const inline = /^(image\/|application\/pdf)/.test(meta.type);
      res.setHeader("Content-Type", meta.type);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("Content-Disposition", (inline ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(meta.name));
      return res.status(200).send(Buffer.from(d, "base64"));
    }

    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    const { name, data } = req.body || {};
    const n = String(name || "").trim().slice(0, 120);
    const type = OK[(n.split(".").pop() || "").toLowerCase()];
    if (!n || !type) return res.status(400).json({ error: "Định dạng tệp không được hỗ trợ. Chỉ nhận ảnh, PDF, Word, Excel, PowerPoint." });
    if (typeof data !== "string" || !data || !/^[A-Za-z0-9+/=]+$/.test(data)) return res.status(400).json({ error: "Dữ liệu tệp không hợp lệ." });
    const size = Buffer.from(data, "base64").length;
    if (!size || size > MAX) return res.status(400).json({ error: "Tệp quá lớn (tối đa 3 MB)." });
    const id = crypto.randomUUID();
    await rd(["SET", "doan:file:" + id, data]);
    await rd(["HSET", "doan:fmeta", id, JSON.stringify({ name: n, size, type })]);
    res.json({ id, name: n, size, type });
  } catch (e) {
    res.status(500).json({ error: "Lỗi máy chủ: " + e.message });
  }
};
