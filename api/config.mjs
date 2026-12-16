/**
 * Cấu hình dùng chung giữa các máy, lưu trong Upstash Redis.
 * GET trả về bản đã lưu (hoặc null), PUT ghi đè. Không có mật khẩu: ai có link đều ghi được.
 */
const KEY = 'lucky-draw.config';
const MAX_BYTES = 100_000;

async function redis(command) {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Chưa gắn Redis vào project Vercel');
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error(`Redis trả về lỗi ${response.status}`);
  return (await response.json()).result;
}

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const saved = await redis(['GET', KEY]);
      return res.status(200).json(saved ? JSON.parse(saved) : null);
    }
    if (req.method === 'PUT') {
      const { lists, people, attendance, order } = req.body ?? {};
      const valid = isObject(lists) && [1, 2, 3].every((tier) => Array.isArray(lists[tier])) && (people === null || Array.isArray(people)) && isObject(attendance) && Array.isArray(order);
      if (!valid) return res.status(400).json({ error: 'Cấu hình sai định dạng' });
      const config = { updatedAt: new Date().toISOString(), lists, people, attendance, order };
      const text = JSON.stringify(config);
      if (Buffer.byteLength(text) > MAX_BYTES) return res.status(413).json({ error: 'Cấu hình quá lớn' });
      await redis(['SET', KEY, text]);
      return res.status(200).json({ updatedAt: config.updatedAt });
    }
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Không hỗ trợ' });
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
}
