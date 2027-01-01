import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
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
    const { r2_key, file_name, mode = "view" } = req.body || {};

    if (!r2_key) {
      return res.status(400).json({ error: "Thiếu r2_key" });
    }

    const command = new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: r2_key,
      ResponseContentDisposition:
        mode === "download" && file_name
          ? `attachment; filename="${encodeURIComponent(file_name)}"`
          : "inline",
    });

    const downloadUrl = await getSignedUrl(s3, command, { expiresIn: 900 });

    return res.status(200).json({ downloadUrl });
  } catch (err) {
    console.error("R2 download presign error:", err);
    return res.status(500).json({ error: "Không tạo được link tải file từ R2" });
  }
}
