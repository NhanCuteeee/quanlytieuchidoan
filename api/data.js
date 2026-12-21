const { rd, verify, hasDb } = require("./_lib");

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
    await rd(["HSET", I, String(1000 + i), JSON.stringify({ id: 1000 + i, n, g: DG[g], o, d: "", note: "" })]);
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

module.exports = async (req, res) => {
  try {
    if (!process.env.AUTH_SECRET) return res.status(500).json({ error: "Máy chủ chưa cấu hình AUTH_SECRET." });
    if (!hasDb) return res.status(500).json({ error: "Chưa kết nối cơ sở dữ liệu Upstash Redis cho dự án." });
    const u = verify(req);
    if (!u) return res.status(401).json({ error: "Chưa đăng nhập hoặc phiên đã hết hạn." });
    await init();
    if (req.method === "GET") return res.json({ groups: await getG(), items: await all() });
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    const b = req.body || {};
    const bad = (m) => res.status(400).json({ error: m });
    if (b.op === "report") {
      const it = await getItem(b.id);
      if (!it) return bad("Không tìm thấy tiêu chí.");
      const rp = str(b.rp, 1000), rl = str(b.rl, 500);
      if (!rp) return bad("Hãy nhập nội dung báo cáo.");
      if (rl && !/^https?:\/\/\S+$/i.test(rl)) return bad("Link phải bắt đầu bằng http:// hoặc https://");
      await putItem(Object.assign(it, { rp, rl, rb: u.name, ra: new Date().toISOString() }));
    } else {
      if (u.role !== "admin") return res.status(403).json({ error: "Bạn không có quyền thực hiện thao tác này." });
      const gs = await getG();
      if (b.op === "saveItem") {
        const s = b.item || {}, n = str(s.n, 160), d = str(s.d, 10);
        if (!n) return bad("Hãy nhập tên tiêu chí.");
        if (!gs.includes(s.g)) return bad("Nhóm không hợp lệ.");
        if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return bad("Hạn báo cáo không hợp lệ.");
        let it = s.id ? await getItem(s.id) : null;
        if (s.id && !it) return bad("Không tìm thấy tiêu chí.");
        await putItem(Object.assign(it || { id: Date.now() }, { n, g: s.g, o: str(s.o, 80), d, note: str(s.note, 300) }));
      } else if (b.op === "delItem") {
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
