const { handleUpload } = require("@vercel/blob/client");
const { verify } = require("./_lib");

const MAX = 5 * 1024 * 1024; // 5 MB mỗi tệp
const TYPES = [
  "image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.AUTH_SECRET) return res.status(500).json({ error: "Máy chủ chưa cấu hình AUTH_SECRET." });
  if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(500).json({ error: "Chưa kết nối kho lưu trữ Vercel Blob cho dự án." });
  try {
    const json = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!verify({ headers: { authorization: "Bearer " + (clientPayload || "") } }))
          throw new Error("Chưa đăng nhập hoặc phiên đã hết hạn.");
        if (!/^doan\/[^/]+\.(jpe?g|png|webp|gif|pdf|docx?|xlsx?|pptx?)$/i.test(pathname))
          throw new Error("Tên hoặc định dạng tệp không hợp lệ.");
        return { allowedContentTypes: TYPES, maximumSizeInBytes: MAX, addRandomSuffix: true };
      },
    });
    res.json(json);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
