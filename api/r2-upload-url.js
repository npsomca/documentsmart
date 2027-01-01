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

async function verifyUser(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) return null;

  const supaUrl = process.env.SUPABASE_URL;
  const supaKey = process.env.SUPABASE_ANON_KEY;

  // 1. Hỏi Supabase xem token có hợp lệ không
  const userRes = await fetch(`${supaUrl}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supaKey,
    },
  });
  if (!userRes.ok) return null;
  const user = await userRes.json();

  // 2. Lấy đúng company_id của user từ bảng profiles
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

    const { dept_code, category_code, file_name, content_type } = req.body || {};
    if (!file_name) {
      return res.status(400).json({ error: "Missing file_name" });
    }

    // Luôn ép company_id theo token thật của user, không tin dữ liệu client gửi lên
    const safeName = file_name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const r2Key = `${auth.company_id}/${dept_code || "GENERAL"}/${category_code || "OTHER"}/${yyyy}/${mm}/${Date.now()}_${safeName}`;

    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: r2Key,
      ContentType: content_type || "application/octet-stream",
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
    return res.status(200).json({ uploadUrl, r2Key });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
