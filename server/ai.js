// Claude proksi: brauzer API kalitini hech qachon ko‘rmaydi. Kalit (ANTHROPIC_API_KEY) va model (CLAUDE_MODEL) faqat .env’da.
// Kodda model identifikatori yo‘q — uni .env orqali tanlaysiz.
// SDK (@anthropic-ai/sdk) ixtiyoriy bog‘liqlik: o‘rnatilmagan bo‘lsa, AI funksiyalari o‘chiq turadi.
import { HttpError, clip } from './lib/util.js';

// Server tomonidagi qoidalar — brauzer yuborgan matndan qat’i nazar har doim qo‘shiladi.
export const SYSTEM = [
  'Sen “AI Stock Market Analysts Office” ilovasidagi yordamchi tahlilchisan. Faqat o‘zbek tilida (lotin yozuvi) yoz; tickerlar va standart moliyaviy atamalar asl holida qolishi mumkin.',
  'Faqat foydalanuvchi xabaridagi ma’lumotlarga tayan. Yangi raqam, yangilik, manba yoki sanani o‘ylab topma; ma’lumot yetishmasa, aynan qaysi ma’lumot kerakligini ayt.',
  '“Sotib oling” yoki “soting” kabi buyruq yoki savdo tavsiyasi berma. Natijani kafolatlangan yoki 100% aniq deb ko‘rsatma; ehtimollik, noaniqlik va cheklovlarni ochiq ayt.',
  'Sen brokerga ulanmagansan, buyurtma yubora olmaysan va savdo qilmaysan.',
  'Ma’lumot SIMULYATSIYA deb belgilangan bo‘lsa, buni birinchi gapda ayt va real bozor tahlili sifatida taqdim etma.',
  'Grafik rasmi berilsa: rasm tahlilining cheklovlarini ayt (masshtab, sanalar, aniq narxlar o‘qilmasligi mumkin) va aniq tahlil uchun OHLCV ma’lumotini so‘ra.',
].join('\n');

const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const IMG_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_MSG = 20;
const MAX_CHARS = 60000;
const MAX_IMG_B64 = 7_200_000; // ~5 MB fayl

let sdkPromise = null;
const loadSdk = () => {
  if (!sdkPromise) sdkPromise = import('@anthropic-ai/sdk').then((m) => m.default || m.Anthropic).catch(() => null);
  return sdkPromise;
};
let client = null;

export const aiConfig = (env = process.env) => ({
  keySet: !!env.ANTHROPIC_API_KEY,
  apiKey: env.ANTHROPIC_API_KEY || '',
  model: env.CLAUDE_MODEL || '',
  effort: EFFORTS.has(env.CLAUDE_EFFORT) ? env.CLAUDE_EFFORT : null,
  fallbacks: (env.CLAUDE_FALLBACKS || 'default') !== 'off',
});

export async function aiAvailable(env = process.env) {
  const c = aiConfig(env);
  if (!c.keySet || !c.model) return false;
  return !!(await loadSdk());
}

/** Brauzerdan kelgan so‘rovni tekshirish: [{role, content: string}], oxirgisi user; ixtiyoriy rasm {media_type, data}. */
export function validateAIBody(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'bad_request', 'So‘rov tanasi JSON obyekt bo‘lishi kerak.');
  const msgs = body.messages;
  if (!Array.isArray(msgs) || !msgs.length || msgs.length > MAX_MSG) throw new HttpError(400, 'bad_request', `messages: 1–${MAX_MSG} ta xabar kerak.`);
  let total = 0;
  const out = msgs.map((m, i) => {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') throw new HttpError(400, 'bad_request', `messages[${i}]: role (user/assistant) va matnli content kerak.`);
    total += m.content.length;
    return { role: m.role, content: m.content };
  });
  if (total > MAX_CHARS) throw new HttpError(413, 'too_large', 'Matn juda uzun.');
  if (out[0].role !== 'user' || out[out.length - 1].role !== 'user') throw new HttpError(400, 'bad_request', 'Birinchi va oxirgi xabar foydalanuvchidan bo‘lishi kerak.');
  for (let i = 1; i < out.length; i++) if (out[i].role === out[i - 1].role) throw new HttpError(400, 'bad_request', 'Xabarlar navbatma-navbat (user/assistant) bo‘lishi kerak.');
  let image = null;
  if (body.image !== undefined && body.image !== null) {
    const im = body.image;
    if (!im || !IMG_TYPES.has(im.media_type) || typeof im.data !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(im.data)) throw new HttpError(400, 'bad_image', 'Rasm PNG, JPEG, WebP yoki GIF (base64) bo‘lishi kerak.');
    if (im.data.length > MAX_IMG_B64) throw new HttpError(413, 'too_large', 'Rasm juda katta (5 MB gacha).');
    image = { media_type: im.media_type, data: im.data.replace(/\s+/g, '') };
  }
  return { messages: out, image };
}

/** Claude’ga so‘rov. Qaytaradi: { text, truncated }. */
export async function askClaude({ messages, image }, env = process.env) {
  const c = aiConfig(env);
  if (!c.keySet || !c.model) throw new HttpError(503, 'not_configured', 'Claude sozlanmagan: .env faylida ANTHROPIC_API_KEY va CLAUDE_MODEL kerak.');
  const Anthropic = await loadSdk();
  if (!Anthropic) throw new HttpError(503, 'not_configured', 'Claude SDK o‘rnatilmagan: npm install @anthropic-ai/sdk');
  if (!client || client._aioKey !== c.apiKey) {
    client = new Anthropic({ apiKey: c.apiKey }); // kalit faqat server muhitidan (.env)
    client._aioKey = c.apiKey;
  }
  const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
  if (image) {
    const last = msgs[msgs.length - 1];
    last.content = [{ type: 'image', source: { type: 'base64', media_type: image.media_type, data: image.data } }, { type: 'text', text: last.content }];
  }
  const params = { model: c.model, max_tokens: 8192, system: SYSTEM, messages: msgs };
  if (c.effort) params.output_config = { effort: c.effort };
  // Server tomonidagi fallback: xavfsizlik klassifikatori rad etsa, Anthropic tavsiya qilgan model bilan qayta uriniladi.
  // Haiku oilasida server-side fallback yo‘q — u yerda parametr yuborilmaydi.
  const useFallbacks = c.fallbacks && !/haiku/i.test(c.model);
  let res;
  try {
    res = useFallbacks
      ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await client.messages.create(params);
  } catch (e) {
    throw mapSdkError(Anthropic, e);
  }
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'refusal', 'Claude bu so‘rovga javob bermadi (xavfsizlik qoidalari). Savolni boshqacha shakllantirib ko‘ring.');
  const text = (res.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) throw new HttpError(502, 'empty', 'Claude bo‘sh javob qaytardi.');
  return { text, truncated: res.stop_reason === 'max_tokens' };
}

function mapSdkError(Anthropic, e) {
  if (e instanceof HttpError) return e;
  if (Anthropic.AuthenticationError && e instanceof Anthropic.AuthenticationError) return new HttpError(502, 'upstream_auth', 'Anthropic API kaliti qabul qilinmadi (.env ni tekshiring).');
  if (Anthropic.PermissionDeniedError && e instanceof Anthropic.PermissionDeniedError) return new HttpError(502, 'upstream_auth', 'Bu kalit bilan tanlangan modelga ruxsat yo‘q.');
  if (Anthropic.RateLimitError && e instanceof Anthropic.RateLimitError) return new HttpError(429, 'rate_limited', 'Claude so‘rovlar chegarasiga yetildi. Keyinroq urinib ko‘ring.');
  if (Anthropic.BadRequestError && e instanceof Anthropic.BadRequestError) return new HttpError(400, 'bad_request', 'Claude so‘rovni qabul qilmadi: ' + clip(e.message, 200) + ' (CLAUDE_MODEL va CLAUDE_EFFORT qiymatlarini tekshiring).');
  if (Anthropic.NotFoundError && e instanceof Anthropic.NotFoundError) return new HttpError(400, 'bad_request', 'Model topilmadi: CLAUDE_MODEL qiymatini tekshiring.');
  if (Anthropic.APIError && e instanceof Anthropic.APIError) return new HttpError(502, 'upstream_error', `Claude API xatosi (${e.status || '—'}).`);
  return new HttpError(502, 'upstream_error', 'Claude bilan bog‘lanib bo‘lmadi.');
}
