# Real ma’lumotlarni ulash

Ilovada to‘rtta ma’lumot manbasi bor. Manba **Stock Analysis** formasida tanlanadi. Ulanishlar holati **Settings & Data Sources** sahifasida ko‘rinadi.

| Manba | Qayerda ishlaydi | Nimani beradi | Belgisi |
|---|---|---|---|
| Simulyatsiya | Hamma joyda | Sun’iy narx, fundamental, makro, yangiliklar | **SIMULYATSIYA** (har bir sahifada) |
| CSV / qo‘lda | Hamma joyda | Siz yuklagan OHLCV va qo‘lda kiritilgan qiymatlar | “Foydalanuvchi ma’lumoti” (tekshirilmagan) |
| IBKR connector | Faqat Claude ichida | Kunlik narx tarixi, joriy kotirovka, hisobot sharhlari | Connector nomi va vositasi |
| Server API | O‘z kompyuteringizda (`npm start`) | Twelve Data / Alpha Vantage / Finnhub / FRED | Provayder nomi |

Barcha rejimlarda har bir manba ikki vaqt bilan saqlanadi:

- `asOf`: ma’lumot qaysi sanaga tegishli;
- `retrievedAt`: ma’lumot qachon olingan.

Hisobotning 1-bo‘limida va har bir agent kartasida ikkalasi ham ko‘rsatiladi.

## 1. Claude ichida: Interactive Brokers (IBKR) connector

Bu rejim connector’ni **faqat o‘qish uchun** ishlatadi. Sahifa manifestida quyidagi to‘qqizta o‘qish vositasi e’lon qilingan, xolos:

| Vosita | Nima uchun |
|---|---|
| `search_contracts` | Tickerni IBKR kontrakt raqamiga (conid) aylantirish |
| `get_price_history` | 2 yillik kunlik OHLCV (`ONE_DAY`) |
| `get_price_snapshot` | Oxirgi narx, kotirovka holati (REALTIME/DELAYED), 52 haftalik oraliq, tarixiy volatillik, dividend daromadi |
| `search_earnings_insights` | Oxirgi 15 oy va keyingi 4 oydagi hisobot sharhlari ro‘yxati (katalizatorlar uchun) |
| `get_earnings_insight` | Oxirgi 4 ta chorak hisoboti: tushum, EPS, o‘tgan yilga nisbatan o‘zgarish, prognozdan farq, KPI, rahbariyat yo‘riqnomasi, IBKR baholagan mavzular va manba havolalari (Fundamental va Yangiliklar agentlari uchun) |
| `get_account_summary` | Hisob: NAV, naqd pul, xarid qobiliyati, marja (faqat tugma bosilganda) |
| `get_account_positions` | Ochiq pozitsiyalar: soni, narx, qiymat, o‘rtacha narx, ochiq P&L |
| `get_account_balances` | Valyuta bo‘yicha balans va umumiy ochiq P&L |
| `get_pa_allocation` (`type: ALL`) | Sektor, mamlakat va aktiv turi bo‘yicha NAV taqsimoti |

- **Ishlatilmaydigan vositalar:** buyurtma yaratish yoki yuborish, alert, watchlist va savdolar tarixi bilan ishlaydigan vositalar manifestga kiritilmagan. Ilova ularni chaqira olmaydi.
- **Hisob ma’lumotlari:** faqat “IBKR hisobimni yuklash” bosilganda o‘qiladi (keshsiz), faqat sahifa xotirasida turadi va localStorage’ga yozilmaydi. Hisob raqami olinmaydi va ko‘rsatilmaydi. “Pozitsiyalarni Portfel agentiga berish” bosilsa, faqat ticker va qiymatlar portfel jadvaliga yoziladi (bu jadval brauzeringizda saqlanadi). IBKR pozitsiya bo‘yicha sektor bermaydi: sektorlar “Ko‘rsatilmagan” bo‘lib keladi, Portfel agenti buni chegara buzilishi deb emas, noaniqlik deb yozadi. Sektorni Portfel sahifasida o‘zingiz belgilashingiz mumkin. `tests/account.test.js` sintetik namunalar bilan sinaydi (haqiqiy hisob ma’lumoti repoga kiritilmaydi).
- **Qanday yoqiladi:**
  1. claude.ai → Sozlamalar → Connectors bo‘limida Interactive Brokers’ni ulang.
  2. Artefaktni oching. Connector topilsa, Boshqaruv markazida “IBKR bilan tahlil” tugmasi chiqadi, formada esa IBKR manbasi oldindan tanlanadi.
  3. Real tickerni kiriting (masalan, AAPL). Sintetik `BENCH` o‘rniga AQSh bozorlari uchun SPY taklif qilinadi; bu hisobotda ochiq yoziladi.
  4. Birinchi chaqiruvda ruxsat bering.
  5. Oxirgi tahlil IBKR bilan bo‘lgan bo‘lsa, sahifa qayta ochilganda avval simulyatsiya ko‘rsatiladi, so‘ng o‘sha so‘rov IBKR’dan jim tarzda qayta olinadi. Connector mavjud bo‘lmasa, bu haqda ogohlantirish chiqadi.
- **Cheklovlar:**
  - Narx real vaqtda yoki kechiktirilgan bo‘lishi IBKR obunangizga bog‘liq. Kotirovka holati manba izohida ko‘rsatiladi.
  - **Fundamental — cheklangan rejim:** connector balans, qarz, naqd pul va erkin pul oqimini bermaydi. Shuning uchun Fundamental agent faqat choraklik hisobotlar asosida ishlaydi: tushum va EPS o‘sishi, prognozdan farq, P/E (TTM — faqat 4 ta ketma-ket chorak bo‘lsa), KPI. Ishonch 45% dan oshmaydi, sarlavhada “Hisobotlar asosida (cheklangan)” yoziladi, Red Team esa bu cheklovni alohida qayd etadi.
  - **Yangiliklar:** IBKR hisobot sharhidagi baholangan mavzular (ijobiy/neytral/salbiy) yangilik sifatida beriladi; kayfiyat manbasi “IBKR reytingi” deb ko‘rsatiladi. Sharh matni ingliz tilida.
  - **Kichik yoki OTC aksiyalar:** IBKR ularning ko‘pchiligi uchun hisobot sharhi bermaydi. Bunda Fundamental va Yangiliklar agentlari “Ma’lumot kerak” holatida qoladi va qaysi ma’lumot kerakligini aytadi.
  - **Qo‘shimcha ma’lumotlar (ixtiyoriy):** IBKR rejimida formada shu bo‘lim bor. U yerga fundamental ko‘rsatkichlar (qarz, naqd pul, FCF, aksiyalar soni), makro va yangiliklarni manba va sana bilan kiritish mumkin. Ular faqat kiritilgan tickerga qo‘llanadi; boshqa ticker tahlilida e’tiborsiz qoladi va bu izohda yoziladi. Manba yoki sana bo‘lmasa, qabul qilinmaydi.
  - Makro ma’lumotni connector bermaydi: qo‘shimcha ma’lumotlarda kiritilmasa, Makro agent “Ma’lumot kerak” holatida qoladi.
  - Narxlar IBKR “Last” (savdo) barlari, oddiy savdo soatlari. Dividend/split tuzatishlari IBKR qoidalariga bog‘liq; Data Validator barlardagi 52 haftalik oraliqni kotirovkadagisi bilan solishtiradi (±3%).
  - Javoblarni o‘qish 2026-12-07 da real IBKR javob shakllari bilan tekshirilgan: ustunli `get_price_history` (`time/open/high/low/close/volume` massivlari), `results[]` li `search_contracts`, ichki obyektli `get_price_snapshot`, `insights[]`. `tests/ibkr.test.js` shu shakllardagi sintetik namunalar bilan sinaydi. Javob kutilganidan farq qilsa, ilova uni taxmin bilan to‘ldirmaydi: xatoni ochiq aytadi.
  - Bitta ticker bir nechta birjada bo‘lsa, tanlangan bozorga mos birja, so‘ng AQSh listingi tanlanadi; muqobillar soni hisobotda yoziladi.

## 2. O‘z serveringiz: API kalitlari bilan

Server API kalitlarini `.env` faylidan o‘qiydi va brauzerga faqat normallashtirilgan ma’lumotni qaytaradi. Kalitlar javobda ham, loglarda ham bo‘lmaydi; testlar buni tekshiradi.

```bash
cp .env.example .env
```

`.env` ni to‘ldiring, keyin serverni ishga tushiring:

```bash
npm start
```

### Provayderlar

| Endpoint | Provayder | Manba so‘rovi | Kesh |
|---|---|---|---|
| `GET /api/prices?symbol=&range=3m\|6m\|1y\|2y\|5y` | Twelve Data, bo‘lmasa Alpha Vantage | `time_series` (1day) / `TIME_SERIES_DAILY` | 10 daqiqa |
| `GET /api/fundamentals?symbol=` | Alpha Vantage | `OVERVIEW`, `BALANCE_SHEET`, `CASH_FLOW` | 12 soat |
| `GET /api/news?symbol=&days=1..90` | Finnhub | `company-news`, `calendar/earnings` | 15 daqiqa |
| `GET /api/macro` | FRED | `FEDFUNDS`, `CPIAUCSL`, `UNRATE`, `DGS10`, `DGS2` | 6 soat |
| `GET /api/health` | — | Qaysi manbalar sozlangani (kalitlarning o‘zi emas) | — |

**Normalizatsiya qoidalari** (`server/providers/*.js`):

- **Narxlar:**
  - eskidan yangiga saralanadi va takror sanalar olib tashlanadi;
  - OHLC qiymatlari bir-biriga zid qatorlar (masalan, high < low) tashlab yuboriladi va soni `dropped` maydonida qaytariladi.
- **Fundamental:**
  - Alpha Vantage’dagi “None”, “-” kabi qiymatlar `null` ga aylanadi, 0 ga emas.
  - Hisoblab chiqarilgan qiymatlar (yalpi marja, sof foyda, erkin pul oqimi) izohda alohida belgilanadi.
  - Erkin pul oqimi oxirgi 4 chorak bo‘yicha hisoblanadi. 4 chorak ma’lumoti bo‘lmasa, qiymat `null` bo‘lib qoladi.
  - Noma’lum sektor nomi taxmin qilinmaydi: `null` bo‘lib qoladi va izohda asl nomi yoziladi.
- **Yangiliklar:**
  - takror sarlavhalar va tanlangan oynadan eski xabarlar olib tashlanadi;
  - faqat `http(s)` havolalar qoldiriladi;
  - eng ko‘pi 40 ta xabar olinadi.
  - Hisobot kalendaridan faqat kelgusi sanalar olinadi.
- **Makro:**
  - CPI yillik o‘zgarishi indeksdan hisoblanadi.
  - `asOf` sifatida stavka, CPI va ishsizlik qatorlarining **eng eskisi** olinadi (ehtiyotkor yondashuv).
  - FRED faqat AQSh ma’lumotini beradi. PMI berilmaydi va `null` bo‘lib qoladi.

**Xatolar:** provayder chegarasi tugasa 429, kalit noto‘g‘ri bo‘lsa 502, ticker topilmasa 404, kalit berilmagan bo‘lsa 503 qaytadi. Har bir xato o‘zbekcha xabar bilan keladi. Narx so‘rovi bajarilmasa, tahlil boshlanmaydi va xato ko‘rsatiladi. Qo‘shimcha so‘rov (fundamental, yangiliklar, makro) bajarilmasa, bu audit jurnali va ma’lumot sifati bo‘limida qayd etiladi; tegishli agent “Ma’lumot kerak” holatida qoladi. Bo‘sh joy hech qachon simulyatsiya bilan to‘ldirilmaydi.

**Bepul tariflar:** provayderlarning bepul tariflarida kunlik va daqiqalik chegaralar bor. Joriy chegaralarni provayder saytida tekshiring; server keshi takroriy so‘rovlarni kamaytiradi.

### Claude (ixtiyoriy)

| O‘zgaruvchi | Ma’nosi |
|---|---|
| `ANTHROPIC_API_KEY` | Anthropic API kaliti (faqat serverda) |
| `CLAUDE_MODEL` | Model identifikatori. Kodda model nomi yo‘q: joriy modellar ro‘yxatidan tanlab yozing |
| `CLAUDE_EFFORT` | Ixtiyoriy: `low`, `medium`, `high`, `xhigh` yoki `max` |
| `CLAUDE_FALLBACKS` | `default`: xavfsizlik klassifikatori so‘rovni rad etsa, Anthropic tavsiya qilgan model bilan qayta uriniladi. `off`: o‘chiq |
| `AI_RATE_LIMIT_PER_MIN`, `AI_DAILY_LIMIT` | Xarajatni cheklash uchun so‘rovlar chegarasi |

Claude SDK ixtiyoriy bog‘liqlik:

```bash
npm install @anthropic-ai/sdk
```

SDK o‘rnatilmagan yoki kalit berilmagan bo‘lsa, AI tugmalari ko‘rinmaydi. Ilovaning qolgan qismi ishlayveradi.

## 3. CSV va qo‘lda kiritish

**OHLCV CSV:**

- **Ajratgich:** vergul, nuqta-vergul yoki TAB (avtomatik aniqlanadi).
- **O‘nlik vergul** (`101,25`) nuqta-vergulli fayllarda avtomatik taniladi.
- **Sana formatlari:** `YYYY-MM-DD`, `YYYYMMDD`, `DD.MM.YYYY`, `MM/DD/YYYY` yoki `DD/MM/YYYY` (fayl bo‘yicha aniqlanadi), Unix vaqt (soniya yoki millisekund).
- **Ustun nomlari** inglizcha, o‘zbekcha yoki ruscha bo‘lishi mumkin. Masalan: `date/sana/дата`, `open/ochilish/открытие`, `close/yopilish/закрытие`, `volume/hajm/объем`.
- **Majburiy ustunlar:** sana va yopilish narxi.
- **Narx manbasining nomi** majburiy. U hisobotda manba sifatida ko‘rsatiladi va “avtomatik tekshirilmagan” deb belgilanadi.

```csv
date,open,high,low,close,volume
2026-01-05,100.00,101.20,99.40,100.80,1250000
2026-01-06,100.80,102.10,100.10,101.90,1310000
```

(Bu faqat format namunasi; qiymatlar shartli.)

**Benchmark** uchun xuddi shu formatdagi alohida CSV yuklanadi.

**Portfel korrelyatsiyasi** uchun keng formatdagi CSV ishlatiladi: `date,TICKER1,TICKER2,...`. Ustunlarda yopilish narxlari bo‘ladi.

**Qo‘lda kiritiladigan maydonlar** (fundamental va makro bloklarining har biri uchun manba va sana so‘raladi):

- **Fundamental:**
  - `revenueTTM`, `revenueGrowth`
  - `grossMargin`, `operatingMargin`
  - `netIncomeTTM`, `fcfTTM`, `ebitdaTTM`
  - `totalDebt`, `cash`
  - `sharesOut`, `epsTTM`, `dividendYield`
- **Makro:**
  - `policyRate` / `policyRatePrev`
  - `cpiYoY` / `cpiYoYPrev`
  - `unemployment` / `unemploymentPrev`
  - `y10`, `y2`, `pmi`
- **Risk chegaralari:** kapital, savdo boshiga risk %, maksimal pozitsiya %, maksimal pasayish %, sektor limiti %. Pozitsiya hajmi **faqat** shu qiymatlar asosida taxminiy hisoblanadi.

Bo‘sh qoldirilgan maydon nolga tenglashtirilmaydi: tegishli agent uni “yetishmayapti” deb ko‘rsatadi.

## 4. Yangi provayder qo‘shish

**Server tomoni:**

1. `server/providers/<nom>.js` faylini yarating. Unda ikki xil funksiya bo‘lsin:
   - sof `normalize…(json)` funksiyalari: tarmoqsiz, testlash oson;
   - `fetch…(symbol, key, { fetchImpl })` funksiyasi.
2. Javobni yuqoridagi dataset shakliga keltiring:
   - `source` (provayder nomi);
   - `asOf` (ma’lumot sanasi);
   - qiymatlar (yo‘q bo‘lsa `null`);
   - `notes` (hisoblangan yoki taxminiy joylar izohi).
3. `server/server.js` ga route qo‘shing. Kalitni `env` dan oling, `need()` bilan tekshiring va keshlang.
4. `tests/helpers/fixtures.js` ga provayder hujjatidagi shaklda **sun’iy** javob qo‘shing. `tests/server.test.js` da normalizator va endpointni sinang.

**Brauzer tomoni:** `public/js/data/providers.js` da `PV.server.load` ni kengaytiring yoki yangi `PV.<nom> = { id, name, status, load }` qo‘shing. `load` dataset qaytarishi kerak. Har bir manba `sources` ro‘yxatiga `asOf` va `retrievedAt` bilan yozilishi shart.

**Tekshiruv ro‘yxati:**

- Yo‘q qiymat `null`, 0 emas.
- Kalit javobda ham, logda ham yo‘q.
- Xatolar o‘zbekcha va aniq.
- Simulyatsiya bilan aralashtirilmaydi.
- `npm test` o‘tadi.
