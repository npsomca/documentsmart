import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const {
      company_id,
      dept_code = "GENERAL",
      category_code = "OTHER",
      file_name,
      content_type = "application/octet-stream",
    } = req.body || {};

    if (!company_id || !file_name) {
      return res.status(400).json({ error: "Thiếu company_id hoặc file_name" });
    }

    // Làm sạch tên file để tránh lỗi ký tự đặc biệt trên URL
    const safeName = file_name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9._-]/g, "_");

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const r2Key = `${company_id}/${dept_code}/${category_code}/${yyyy}/${mm}/${Date.now()}_${safeName}`;

    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: r2Key,
      ContentType: content_type,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });

    return res.status(200).json({
      uploadUrl,
      r2Key,
    });
  } catch (err) {
    console.error("R2 upload presign error:", err);
    return res.status(500).json({ error: "Không tạo được link upload R2" });
  }
}
