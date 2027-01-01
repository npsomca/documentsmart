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

async function verifyUser(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) return null;

  const supaUrl = process.env.SUPABASE_URL;
  const supaKey = process.env.SUPABASE_ANON_KEY;

  const userRes = await fetch(`${supaUrl}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supaKey,
    },
  });
  if (!userRes.ok) return null;
  const user = await userRes.json();

  const profRes = await fetch(
    `${supaUrl}/rest/v1/profiles?id=eq.${user.id}&select=company_id`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supaKey,
      },
    }
  );
  if (!profRes.ok) return null;
  const profiles = await profRes.json();
  const company_id = profiles?.[0]?.company_id;
  if (!company_id) return null;

  return { user, company_id };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const auth = await verifyUser(req);
    if (!auth) {
      return res.status(401).json({ error: "Unauthorized: Vui lòng đăng nhập lại." });
    }

    const { r2_key, file_name, mode } = req.body || {};
    if (!r2_key) {
      return res.status(400).json({ error: "Missing r2_key" });
    }

    // Chặn chéo công ty (Multi-tenant): chỉ cho tải file nằm trong thư mục company_id của mình
    if (!r2_key.startsWith(`${auth.company_id}/`)) {
      return res.status(403).json({ error: "Forbidden: Bạn không có quyền truy cập tài liệu này." });
    }

    const safeFileName = (file_name || "document.pdf").replace(/"/g, "");
    const command = new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: r2_key,
      ResponseContentDisposition:
        mode === "download"
          ? `attachment; filename="${safeFileName}"`
          : `inline; filename="${safeFileName}"`,
    });

    const downloadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
    return res.status(200).json({ downloadUrl });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
