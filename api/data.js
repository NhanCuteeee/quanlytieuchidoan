const { rd, pipe, verify, hasDb } = require("./_lib");
const { head, del, list } = require("@vercel/blob");

const DG = ["Chính trị – tư tưởng", "Xây dựng Đoàn", "Phong trào tình nguyện", "Học tập – nghiên cứu khoa học", "Văn hóa – thể thao"];
const SEED = [
  [0, "Tổ chức học tập chuyên đề, Nghị quyết của Đoàn", "Ban Tuyên giáo"],
  [1, "Sinh hoạt chi đoàn định kỳ hằng tháng", "Các chi đoàn"],
  [1, "Giới thiệu đoàn viên ưu tú kết nạp Đảng", "Ban Thường vụ Đoàn trường"],
  [2, "Xây dựng công trình, phần việc thanh niên", "Ban Phong trào"],
  [2, "Chiến dịch Mùa hè xanh", "Ban Phong trào"],
  [3, "Đề tài nghiên cứu khoa học sinh viên", "Ban Học tập – NCKH"],
  [4, "Hoạt động văn nghệ, thể thao cấp trường", "Ban Văn thể"],
];
const I = "doan:items", G = "doan:groups";

async function init() {
  if (await rd(["EXISTS", "doan:init"])) return;
  await rd(["SET", G, JSON.stringify(DG)]);
  for (const [i, [g, n, o]] of SEED.entries())
    await rd(["HSET", I, String(1000 + i), JSON.stringify({ id: 1000 + i, n, g: DG[g], o, d: "", max: 10, note: "" })]);
  await rd(["SET", "doan:init", "1"]);
}
const getG = async () => JSON.parse((await rd(["GET", G])) || "[]");
const all = async () => {
  const f = (await rd(["HGETALL", I])) || [], o = [];
  for (let i = 1; i < f.length; i += 2) o.push(JSON.parse(f[i]));
  return o.sort((a, b) => a.id - b.id);
};
const getItem = async (id) => { const s = await rd(["HGET", I, String(id)]); return s ? JSON.parse(s) : null; };
const putItem = (it) => rd(["HSET", I, String(it.id), JSON.stringify(it)]);
const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
const FM = "doan:fmeta";
const delFile = async (id) => { await rd(["DEL", "doan:file:" + id]); await rd(["HDEL", FM, id]); };
const delAny = async (f) => { if (f.url) { try { await del(f.url); } catch (e) {} } else await delFile(f.id); };
const BLOB_URL = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/doan\//i;

module.exports = async (req, res) => {
  try {
    if (!process.env.AUTH_SECRET) return res.status(500).json({ error: "Máy chủ chưa cấu hình AUTH_SECRET." });
    if (!hasDb) return res.status(500).json({ error: "Chưa kết nối cơ sở dữ liệu Upstash Redis cho dự án." });
    const u = verify(req);
    if (!u) return res.status(401).json({ error: "Chưa đăng nhập hoặc phiên đã hết hạn." });
    await init();
    if (req.method === "GET") {
      if (req.query && req.query.archives) {
        if (u.role !== "admin") return res.status(403).json({ error: "Bạn không có quyền xem lịch sử." });
        const f = (await rd(["HGETALL", "doan:archives"])) || [], o = [];
        for (let i = 1; i < f.length; i += 2) o.push(JSON.parse(f[i]));
        return res.json(o.sort((a, b) => (a.at < b.at ? 1 : -1)));
      }
      return res.json({ groups: await getG(), items: await all() });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    const b = req.body || {};
    const bad = (m) => res.status(400).json({ error: m });
    if (b.op === "report") {
      const it = await getItem(b.id);
      if (!it) return bad("Không tìm thấy tiêu chí.");
      if (it.dy) return res.status(403).json({ error: "Báo cáo đã được duyệt, không thể chỉnh sửa. Hãy bỏ duyệt trước." });
      const tsr = str(b.ts, 12), ts = Number(tsr), lim = it.max == null ? 1000 : it.max;
      if (tsr === "" || !isFinite(ts) || ts < 0 || ts > lim) return bad("Điểm tự chấm phải từ 0 đến " + lim + ".");
      const rp = str(b.rp, 1000), rl = str(b.rl, 500);
      if (!rp) return bad("Hãy nhập nội dung báo cáo.");
      if (rl && !/^https?:\/\/\S+$/i.test(rl)) return bad("Link phải bắt đầu bằng http:// hoặc https://");
      const rf = [];
      const fl = Array.isArray(b.files) ? b.files : [];
      if (fl.length > 50) return bad("Quá nhiều tệp đính kèm.");
      for (const f of fl) {
        if (typeof f === "string") {
          if (!/^[a-f0-9-]{36}$/.test(f)) continue;
          const m = await rd(["HGET", FM, f]);
          if (m) rf.push(Object.assign({ id: f }, JSON.parse(m)));
        } else if (f && typeof f.url === "string" && BLOB_URL.test(f.url)) {
          const prev = (it.rf || []).find((x) => x.url === f.url);
          if (prev) { rf.push(prev); continue; }
          try {
            const h = await head(f.url);
            rf.push({ url: f.url, name: str(f.name, 120) || "tep", size: h.size, type: h.contentType });
          } catch (e) { return bad("Không tìm thấy tệp đã tải lên. Hãy tải lại tệp."); }
        }
      }
      if (rf.reduce((s, x) => s + (x.size || 0), 0) > 5 * 1024 * 1024) return bad("Tổng dung lượng tệp đính kèm không được quá 5 MB.");
      const kept = new Set(rf.map((x) => x.url || x.id));
      for (const o of it.rf || []) if (!kept.has(o.url || o.id)) await delAny(o);
      delete it.yc; delete it.yct;
      await putItem(Object.assign(it, { rp, rl, rf, ts, rb: u.name, ra: new Date().toISOString() }));
    } else {
      if (u.role !== "admin") return res.status(403).json({ error: "Bạn không có quyền thực hiện thao tác này." });
      const gs = await getG();
      if (b.op === "saveItem") {
        const s = b.item || {}, n = str(s.n, 160), d = str(s.d, 10);
        if (!n) return bad("Hãy nhập tên tiêu chí.");
        const mxr = str(s.max, 12), max = Number(mxr);
        if (mxr === "" || !isFinite(max) || max <= 0 || max > 1000) return bad("Điểm tối đa phải là số lớn hơn 0 và không quá 1000.");
        if (!gs.includes(s.g)) return bad("Nhóm không hợp lệ.");
        if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return bad("Hạn báo cáo không hợp lệ.");
        let it = s.id ? await getItem(s.id) : null;
        if (s.id && !it) return bad("Không tìm thấy tiêu chí.");
        if (it && it.dy) return bad("Tiêu chí đã được duyệt. Hãy bỏ duyệt trước khi sửa.");
        await putItem(Object.assign(it || { id: Date.now() }, { n, g: s.g, o: str(s.o, 80), d, max, note: str(s.note, 300) }));
      } else if (b.op === "review") {
        const it = await getItem(b.id);
        if (!it) return bad("Không tìm thấy tiêu chí.");
        const a = b.action, now = new Date().toISOString();
        if (b.dc !== undefined) {
          const t = str(b.dc, 12), lim = it.max == null ? 1000 : it.max;
          if (t === "") delete it.dc;
          else {
            const v = Number(t);
            if (!isFinite(v) || v < 0 || v > lim) return bad("Điểm Đoàn cấp trên phải từ 0 đến " + lim + ".");
            it.dc = v;
          }
        }
        if (a === "approve") {
          if (!it.ra) return bad("Tiêu chí chưa có báo cáo.");
          it.dy = { by: u.name, at: now }; delete it.yc; delete it.yct;
        } else if (a === "revise") {
          if (!it.ra) return bad("Tiêu chí chưa có báo cáo.");
          const yc = str(b.yc, 500);
          if (!yc) return bad("Hãy nhập nội dung cần chỉnh sửa.");
          it.yc = yc; it.yct = now; delete it.dy;
        } else if (a === "unapprove") delete it.dy;
        else if (a !== "score") return bad("Thao tác không hợp lệ.");
        await putItem(it);
      } else if (b.op === "archive") {
        const name = str(b.name, 100);
        if (!name) return bad("Hãy nhập tên kỳ báo cáo.");
        const items = await all();
        if (!items.some((x) => x.ra)) return bad("Chưa có báo cáo nào để lưu trữ.");
        const snap = { id: String(Date.now()), name, at: new Date().toISOString(), by: u.name, groups: gs, items: JSON.parse(JSON.stringify(items)) };
        await rd(["HSET", "doan:archives", snap.id, JSON.stringify(snap)]);
        const cmds = [], fm = (await rd(["HGETALL", FM])) || [];
        for (let i = 0; i < fm.length; i += 2) cmds.push(["DEL", "doan:file:" + fm[i]], ["HDEL", FM, fm[i]]);
        for (const it of items) {
          for (const k of ["rp", "rl", "rf", "ts", "rb", "ra", "dc", "dy", "yc", "yct"]) delete it[k];
          cmds.push(["HSET", I, String(it.id), JSON.stringify(it)]);
        }
        await pipe(cmds);
        if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
          try {
            let cursor;
            do {
              const r = await list({ prefix: "doan/", cursor, limit: 1000 });
              if (r.blobs.length) await del(r.blobs.map((x) => x.url));
              cursor = r.hasMore ? r.cursor : undefined;
            } while (cursor);
          } catch (e) {}
        }
      } else if (b.op === "delItem") {
        const old = await getItem(b.id);
        for (const f of (old && old.rf) || []) await delAny(f);
        await rd(["HDEL", I, String(b.id)]);
      } else if (b.op === "addGroup") {
        const name = str(b.name, 60);
        if (!name) return bad("Tên nhóm không được để trống.");
        if (gs.includes(name)) return bad("Tên nhóm đã tồn tại.");
        await rd(["SET", G, JSON.stringify([...gs, name])]);
      } else if (b.op === "renameGroup") {
        const to = str(b.to, 60), i = gs.indexOf(b.from);
        if (i < 0) return bad("Không tìm thấy nhóm.");
        if (!to) return bad("Tên nhóm không được để trống.");
        if (gs.includes(to) && to !== b.from) return bad("Tên nhóm đã tồn tại.");
        gs[i] = to;
        await rd(["SET", G, JSON.stringify(gs)]);
        for (const it of await all()) if (it.g === b.from) await putItem(Object.assign(it, { g: to }));
      } else if (b.op === "delGroup") {
        const n = (await all()).filter((x) => x.g === b.name).length;
        if (n) return bad("Nhóm “" + b.name + "” còn " + n + " tiêu chí. Hãy chuyển hoặc xóa các tiêu chí đó trước.");
        await rd(["SET", G, JSON.stringify(gs.filter((g) => g !== b.name))]);
      } else return bad("Thao tác không hợp lệ.");
    }
    res.json({ groups: await getG(), items: await all() });
  } catch (e) {
    res.status(500).json({ error: "Lỗi máy chủ: " + e.message });
  }
};
