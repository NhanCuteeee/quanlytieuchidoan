const { handleUpload, handleUploadPresigned } = require("@vercel/blob/client");
const { issueSignedToken } = require("@vercel/blob");
const { verify } = require("./_lib");

const MAX = 5 * 1024 * 1024; // mỗi tệp không quá 5 MB (tổng của báo cáo cũng không quá 5 MB, kiểm tra ở data.js)
const TYPES = [
  "image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];
const mode = () => (process.env.BLOB_READ_WRITE_TOKEN ? "token" : "presigned");

function check(pathname, clientPayload) {
  if (!verify({ headers: { authorization: "Bearer " + (clientPayload || "") } }))
    throw new Error("Chưa đăng nhập hoặc phiên đã hết hạn.");
  if (!/^doan\/[^/]+\.(jpe?g|png|webp|gif|pdf|docx?|xlsx?|pptx?)$/i.test(pathname))
    throw new Error("Tên hoặc định dạng tệp không hợp lệ.");
}

module.exports = async (req, res) => {
  if (req.method === "GET") return res.json({ mode: mode() });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.AUTH_SECRET) return res.status(500).json({ error: "Máy chủ chưa cấu hình AUTH_SECRET." });
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
    return res.status(500).json({ error: "Chưa kết nối kho lưu trữ Vercel Blob cho dự án." });
  try {
    if (mode() === "token") {
      const json = await handleUpload({
        body: req.body,
        request: req,
        onBeforeGenerateToken: async (pathname, clientPayload) => {
          check(pathname, clientPayload);
          return { allowedContentTypes: TYPES, maximumSizeInBytes: MAX, addRandomSuffix: true };
        },
      });
      return res.json(json);
    }
    const json = await handleUploadPresigned({
      body: req.body,
      request: req,
      getSignedToken: async (pathname, clientPayload) => {
        check(pathname, clientPayload);
        const token = await issueSignedToken({ pathname, operations: ["put"], allowedContentTypes: TYPES, maximumSizeInBytes: MAX });
        return { token, urlOptions: { addRandomSuffix: true, allowedContentTypes: TYPES, maximumSizeInBytes: MAX } };
      },
    });
    res.json(json);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
