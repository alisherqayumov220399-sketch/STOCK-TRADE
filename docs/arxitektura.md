# Arxitektura

Ilova ikki qismdan iborat:

1. **Brauzer ilovasi** (`public/`). U build talab qilmaydi va oddiy JavaScript’da yozilgan. Barcha hisob-kitoblar shu yerda bajariladi.
2. **Ixtiyoriy Node server** (`server/`). U statik fayllarni beradi va tashqi API’larga faqat o‘qiladigan proksi vazifasini bajaradi. API kalitlari faqat shu yerda turadi.

Server ishlamasa yoki ilova Claude ichida ochilsa, brauzer ilovasi mustaqil ishlayveradi. Bunday holatda simulyatsiya, CSV va (Claude ichida) IBKR connector rejimlari ishlaydi.

## Brauzer modullari

Har bir fayl `globalThis.AIO` nomlar fazosiga bitta modul qo‘shadi. Fayllar `index.html` da tartib bilan yuklanadi.

| Modul | Fayl | Vazifasi |
|---|---|---|
| `AIO.util` | `js/core/util.js` | Sana/son formatlash, ish kunlari, xavfsiz `localStorage`, HTML escape |
| `AIO.ind` | `js/core/indicators.js` | SMA, EMA, RSI, ATR, Bollinger, MACD, regressiya, korrelyatsiya, maksimal pasayish |
| `AIO.patterns` | `js/core/patterns.js` | Pivotlar, support/resistance, grafik patternlar: shartlar, tasdiq darajasi, bekor bo‘lish darajasi |
| `AIO.quant` | `js/core/quant.js` | Statistikalar, xarajatli backtest, oddiy qoidalarning statistik ahamiyati |
| `AIO.risk` | `js/core/risk.js` | VaR/CVaR, stress ssenariylari, stop nuqtalari, risk/reward, pozitsiya hajmi |
| `AIO.csv` | `js/data/csv.js` | OHLCV va keng (portfel) CSV importi |
| `AIO.sim` | `js/data/simulation.js` | Deterministik sun’iy ma’lumot (SIMULYATSIYA) |
| `AIO.providers` | `js/data/providers.js` | Manbalar: `simulation`, `manual`, `ibkr`, `server` |
| `AIO.agents` | `js/agents/*.js` | 10 agent, orkestrator, hisobot |
| `AIO.ai` | `js/ai/claude.js` | Claude bilan ishlash (faqat tugma bosilganda) |
| `AIO.dom`, `AIO.charts`, `AIO.views` | `js/ui/*.js` | DOM yordamchilari, SVG grafiklar, sahifalar |
| — | `js/app.js` | Holat, marshrutlar (`#markaz`, `#ofis`, `#tahlil`, `#grafik`, `#risk`, `#portfel`, `#audit`, `#sozlamalar`, `#hisobot`), hodisalar |

## Ma’lumot to‘plami (dataset)

Har bir provayder bir xil shakldagi obyekt qaytaradi:

```js
{
  mode: 'simulation' | 'manual' | 'ibkr' | 'server',
  simulated: boolean,           // true bo‘lsa, butun interfeysda SIMULYATSIYA belgisi chiqadi
  request: { ticker, market, period, horizon, benchmark, ... },
  instrument: { ticker, name, sector, currency, exchange },
  bars: [{ t, o, h, l, c, v }], // kunlik, eskidan yangiga
  benchmark: { ticker, bars } | null,
  fundamentals: { asOf, source, data: {...} } | null,
  macro: { asOf, source, data: {...} } | null,
  news: [{ date, headline, source, url, ... }],
  catalysts: [{ date, event, importance, source }],
  sources: [{ id, label, provider, kind, asOf, retrievedAt, note }],
  notes: [ ... ]
}
```

- Har bir manbada `asOf` (ma’lumot qaysi sanaga tegishli) va `retrievedAt` (qachon olingan) alohida saqlanadi.
- Yo‘q ma’lumot `null` yoki bo‘sh ro‘yxat bo‘lib qoladi. Hech qanday qiymat taxmin bilan to‘ldirilmaydi.

## Agentlar tartibi

`js/agents/orchestrator.js` agentlarni bosqichma-bosqich ishga tushiradi. Bir bosqichdagi agentlar bir-biriga bog‘liq emas.

```
1. validator
2. macro · fundamental · technical · news
3. quant · risk
4. portfolio
5. redteam
6. lead
```

### Data Validator: ishonch chegarasi

Validator ma’lumot sifatini quyidagi jihatlar bo‘yicha tekshiradi:

- manba turi;
- narx tarixi hajmi;
- yangiligi (freshness);
- OHLC izchilligi;
- sanalardagi bo‘shliqlar va keskin sakrashlar;
- hajm ma’lumoti;
- benchmark mosligi va manbalar orasidagi ziddiyatlar;
- fundamental, makro va yangilik ma’lumotlari bor-yo‘qligi va yoshi.

Shu tekshiruvlar asosida u boshqa agentlar uchun **ishonch chegarasini** (`data.cap`) belgilaydi:

| Holat | Chegara |
|---|---|
| Ulangan manba (connector yoki server API) | 0,85 |
| Foydalanuvchi CSV’si | 0,60 |
| Simulyatsiya | 0,35 |
| Narx ma’lumoti yo‘q | 0,10 |

- Eskirgan ma’lumot, ziddiyatlar yoki past sifat ballari chegarani yanada pasaytiradi.
- Boshqa har bir agent o‘z ishonchini `A.capConf()` orqali shu chegaradan oshirmaydi. Testlar buni har bir ssenariyda tekshiradi.

### Agent natijasi

Har bir agent quyidagi shakldagi natija qaytaradi:

```js
{
  id, status,                  // 'done' | 'needs_data' | 'error'
  stance,                      // +1 ijobiy, 0 neytral, −1 salbiy, null — baho yo‘q
  confidence,                  // 0..1, validator chegarasidan oshmaydi
  headline, summary,
  findings: [{ label, value, note, tone }],
  evidence: [ ... ],           // dalillar
  sources: [{ label, provider, asOf, kind }],
  uncertainties: [ ... ],      // noaniqliklar
  requests: [{ what, why, priority }],  // yetishmayotgan ma’lumot so‘rovlari
  data: { ... },               // grafik va hisobot uchun raqamlar
  log: [{ action, detail, inputs }]     // audit jurnaliga yoziladi
}
```

- **Ma’lumot yetishmasa,** agent `status: 'needs_data'` va `stance: null` qaytaradi va `requests` ro‘yxatini to‘ldiradi. U hech qachon yetishmayotgan qiymatni o‘ylab topmaydi.
- **Quant agenti** qoidalarning hech biri statistik ahamiyatli bo‘lmasa, yo‘nalish bo‘yicha neytral ovoz beradi. Momentum ijobiy bo‘lsa ham shunday.
- **Lead Analyst** agentlarning ovozlarini sanaydi, ziddiyatli juftlarni topadi va ularni yakuniy hisobotda **yashirmasdan** ko‘rsatadi.

## Hisobot

`js/agents/report.js` 10 bo‘limli hisobot tuzadi:

1. Ticker, bozor, sana va manbalar
2. Ma’lumot sifati
3. Fundamental holat
4. Texnik va patternlar
5. Yangiliklar va katalizatorlar
6. Bull, base va bear ssenariylari
7. Risklar va risk/reward
8. Portfelga ta’sir
9. Agentlar kelishgan va kelishmagan fikrlar
10. Xulosa, ishonch darajasi va xulosani o‘zgartirishi mumkin bo‘lgan shartlar

Hisobotni Markdown ko‘rinishida nusxalash mumkin. Claude ichida esa uni `.md` yoki `.json` fayl sifatida yuklab olish ham mumkin. Hisobot matni testlarda “kafolat” va “sotib oling/soting” kabi iboralarga tekshiriladi.

## Holat va saqlash

Quyidagilar faqat shu brauzerning `localStorage` xotirasida saqlanadi:

- sozlamalar;
- kiritilgan ma’lumotlar;
- risk chegaralari;
- portfel;
- oxirgi 20 ta tahlil;
- audit jurnali (1000 yozuvgacha).

Serverga hech narsa yuborilmaydi va API kalitlari brauzerda saqlanmaydi. “Mahalliy ma’lumotlarni tozalash” tugmasi hammasini o‘chiradi.

## Server

| Fayl | Vazifasi |
|---|---|
| `server/server.js` | HTTP server: statik fayllar, `GET /api/health`, `/api/prices`, `/api/fundamentals`, `/api/news`, `/api/macro`, `POST /api/ai/messages` |
| `server/providers/*.js` | Har bir provayder uchun `fetch…` va sof `normalize…` funksiyalari (normalizatorlar alohida testlanadi) |
| `server/lib/util.js` | `HttpError`, TTL kesh, so‘rovlar chegarasi, timeoutli `getJSON`, OHLC tozalash |
| `server/ai.js` | Claude proksi: so‘rovni tekshiradi, server qoidalarini qo‘shadi, xatolarni o‘zbekcha xabarga aylantiradi |

Serverda buyurtma, savdo yoki hisob bilan ishlaydigan endpoint **ataylab yo‘q**: bunday so‘rovlar 404 qaytaradi.
