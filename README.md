# AI Stock Market Analysts Office

Aksiyalarni tahlil qiladigan virtual ofis prototipi. Unda 10 ta AI agent ishlaydi. Siz ticker, bozor, tahlil davri, investitsiya ufqi va benchmarkni kiritasiz. Agentlar ma’lumotni turli nuqtai nazardan tekshiradi va **manbasi hamda “as of” sanasi ko‘rsatilgan** 10 bo‘limli hisobot tuzadi.

> **Muhim.** Bu savdo tavsiyasi emas. Ilova brokerga buyurtma yubormaydi, avtomatik savdo qilmaydi va natijani kafolatlamaydi. Har bir xulosa ishonch darajasi, noaniqliklar va uni o‘zgartirishi mumkin bo‘lgan shartlar bilan beriladi. Demo ma’lumotlar har doim **SIMULYATSIYA** deb belgilanadi.

## Nimalar bor

- **8 sahifa va hisobot:**
  - Command Center
  - AI Office Floor: piksel xonalarda 10 ta animatsiyali personaj (uxlaydi — kutmoqda, yozadi — tahlil qilmoqda, qo‘l ko‘taradi — ma’lumot so‘ramoqda, turadi — tugadi). Holat matn bilan ham yoziladi; personajni bossangiz agent paneli ochiladi. Shu sahifada IBKR hisob xonasi bor
  - Stock Analysis formasi
  - Charts & Patterns
  - Risk Desk
  - Portfolio View
  - Audit Trail
  - Settings & Data Sources
  - 10 bo‘limli yakuniy hisobot
- **Agent kartasi** bosilganda drawer ochiladi. Unda agentning tahlili, dalillari, manbalari (as-of bilan), noaniqliklari, so‘ragan ma’lumotlari va boshqa agentlar bilan farqi ko‘rinadi.
- **Tartib:** tahlil Data Validator’dan boshlanadi. U ma’lumot sifatiga qarab boshqa agentlar ishonchining yuqori chegarasini belgilaydi.
- **Ma’lumot yetishmasa** agent uni o‘ylab topmaydi. U “Ma’lumot kerak” holatiga o‘tadi va aynan nima kerakligini so‘raydi.
- **Kelishmovchiliklar yashirilmaydi:** hisobotning 9-bo‘limida qaysi agentlar qarama-qarshi yo‘nalishda ekani va Red Team e’tirozlari ko‘rsatiladi.
- **Grafik rasmi** yuklansa (Claude mavjud bo‘lganda), rasm tahlilining cheklovlari aytiladi va aniq tahlil uchun OHLCV so‘raladi.
- **Rang yagona belgi emas:** holat va risk har doim ikona va matn bilan ham ko‘rsatiladi. Yorug‘ va qorong‘i rejim bor, 390 px kenglikdan boshlab ishlaydi.

## Ishga tushirish

### 1. Claude ichida (artefakt)

`public/` papkasi Claude artefakti sifatida nashr qilinadi va ochilganda darhol ishlaydi:

- **Simulyatsiya** rejimi hamma joyda ishlaydi.
- **CSV / qo‘lda kiritish** rejimi ham hamma joyda ishlaydi.
- **Hisobotni tinglash:** Boshqaruv markazidagi tugma yakuniy hisobotni o‘qib beradi (qisqa xulosa ~3 daqiqa yoki to‘liq 10 bo‘lim).
  - **O‘zbekcha, aksentsiz ovoz (asosiy):** ElevenLabs `eleven_v4` modeli va o‘zbekcha ovozlar (Davronbek (standart), Mirjalol, Xurshid, Dilzoda), claude.ai’dagi “Elevenlabs MCP” connectori orqali. Avval narx ko‘rsatiladi (~1 kredit/belgi, qisqa xulosa ~2 800 kredit); tasdiqlamaguningizcha kredit sarflanmaydi. Tayyor ovoz keshda saqlanadi, qayta tinglash bepul. Artefakt xavfsizlik siyosati tashqi audioni sahifa ichida o‘ynatmagani uchun MP3 yangi oynada ochiladi; havola bir necha soat amal qiladi. Faqat 2 ta vosita chaqiriladi: `creative_generate_speech`, `creative_get_flow_run_status`.
  - **Claude ovozi (zaxira, bepul):** sahifa ichida o‘ynaydi, pauza/tezlik bor, lekin o‘zbekchani chet el aksenti bilan o‘qiydi. Faqat Chrome/Edge (desktop)da.
- **IBKR connector (faqat o‘qish):** Claude ichidagi asosiy real ma’lumot manbasi. claude.ai’da Interactive Brokers connector ulangan va sahifaga ruxsat berilgan bo‘lsa ishlaydi: kunlik narx tarixi, kotirovka holati, benchmark (SPY va boshqalar) va oxirgi 4 chorak hisobot natijalari (tushum, EPS, KPI, yo‘riqnoma, baholangan mavzular). Fundamental agent bular asosida cheklangan baho beradi; balans va FCF kabi yetishmagan ma’lumotlarni “Qo‘shimcha ma’lumotlar” bo‘limida manba va sana bilan kiritish mumkin. Faqat o‘qish vositalari chaqiriladi; buyurtma vositalari hech qachon ishlatilmaydi. Batafsil: `docs/malumot-ulash.md`.
- **IBKR hisobingiz (faqat o‘qish):** AI ofisdagi “IBKR hisob xonasi” va Portfel sahifasida “IBKR hisobimni yuklash” tugmasi bor. U sof likvid qiymat (NAV), naqd pul, ochiq pozitsiyalar, ochiq P&L va sektor taqsimotini o‘qiydi. “Pozitsiyalarni Portfel agentiga berish” tugmasi ularni portfel tahliliga qo‘shadi (naqd pulsiz). Hisob ma’lumoti faqat xotirada turadi, hisob raqami ko‘rsatilmaydi va saqlanmaydi. Buyurtma yuborilmaydi.
- **Claude izohlari:** agent izohi, agentga savol va grafik rasmi tahlili. Har biri faqat foydalanuvchi tugmani bosganda ishlaydi.

### 2. Oddiy statik sayt (serversiz)

```bash
python3 -m http.server 8000 -d public
```

Keyin brauzerda `http://127.0.0.1:8000` ni oching. Simulyatsiya va CSV rejimlari ishlaydi; IBKR, server API va Claude funksiyalari o‘chiq turadi.

### 3. O‘z serveringiz bilan (real API ma’lumotlari)

Node.js 20.12 yoki undan yangi versiya kerak.

```bash
cp .env.example .env
```

`.env` faylida kerakli kalitlarni to‘ldiring (pastdagi jadval). Claude funksiyalari kerak bo‘lsa, SDK’ni o‘rnating (ixtiyoriy):

```bash
npm install
```

```bash
npm start
```

Brauzerda `http://127.0.0.1:8787` ni oching va **Stock Analysis** formasida “Server API” manbasini tanlang.

| O‘zgaruvchi | Nima uchun | Majburiymi |
|---|---|---|
| `TWELVEDATA_API_KEY` | Kunlik OHLCV narx tarixi | Narx uchun bittasi kerak (`TWELVEDATA_API_KEY` yoki `ALPHAVANTAGE_API_KEY`) |
| `ALPHAVANTAGE_API_KEY` | Fundamental ko‘rsatkichlar (OVERVIEW, BALANCE_SHEET, CASH_FLOW); zaxira narx manbasi | Fundamental tahlil uchun |
| `FINNHUB_API_KEY` | Kompaniya yangiliklari va hisobotlar kalendari | Yangiliklar agenti uchun |
| `FRED_API_KEY` | AQSh makro: FEDFUNDS, CPI, ishsizlik, 10Y/2Y daromadlilik | Makro agent uchun |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | Claude izohlari, savol-javob, rasm tahlili | Ixtiyoriy |
| `CLAUDE_EFFORT`, `CLAUDE_FALLBACKS` | Claude javob chuqurligi; server tomonidagi zaxira model | Ixtiyoriy |

- Kalitlar **faqat serverda** turadi; brauzerga ular hech qachon yuborilmaydi.
- Kalit berilmagan manba “sozlanmagan” deb ko‘rsatiladi. Tegishli agent esa “Ma’lumot kerak” holatida qoladi.
- Batafsil ma’lumot: [docs/malumot-ulash.md](docs/malumot-ulash.md).

## Testlar

```bash
npm test
```

Testlar quyidagilarni qamraydi:

- **Hisob-kitoblar:** indikatorlar, patternlar, VaR/CVaR, backtest xarajatlari va pozitsiya hajmi.
- **CSV import:** inglizcha, o‘zbekcha va ruscha sarlavhalar, nuqta-vergul ajratgich, o‘nlik vergul.
- **Simulyatsiya va orkestrator:**
  - Validator birinchi ishlaydi.
  - Ishonch chegarasi saqlanadi.
  - Har bir xulosaning manbasi bor.
  - “Kafolat” yoki “sotib oling” kabi iboralar yo‘q.
- **Server:** normalizatorlar sun’iy fixture’lar bilan tekshiriladi. Endpointlar soxta `fetch` bilan sinaladi, tarmoqqa chiqilmaydi.
- **Xavfsizlik:** Origin tekshiruvi, yo‘l aylanib o‘tish (path traversal) va savdo endpointlari yo‘qligi.

## Cheklovlar (ochiq aytamiz)

- **Simulyatsiya** ma’lumoti sun’iy: undagi narxlar, yangiliklar va fundamental ko‘rsatkichlar real emas. Ular faqat ilova qanday ishlashini ko‘rsatish uchun.
- **Provayder normalizatorlari** hujjatlardagi javob shakli bo‘yicha yozilgan va sun’iy fixture’lar bilan sinalgan. Real javoblar bilan hali sinalmagan, shuning uchun birinchi ulanishda natijani tekshiring.
- **Patternlar** algoritmik aniqlanadi (pivotlar asosida). Ular inson ko‘zi bilan ko‘rilgan tahlil o‘rnini bosmaydi.
- **Backtest** natijasi tarixiy va kelajak kafolati emas. Tanlanma kichik bo‘lsa, ilova buni alohida aytadi.
- **Makro** ma’lumot faqat AQSh uchun (FRED). Boshqa bozorlar uchun qo‘lda kiritish kerak.
- **Server** autentifikatsiyasiz va faqat `127.0.0.1` uchun mo‘ljallangan. Uni tarmoqqa ochishdan oldin [docs/xavfsizlik.md](docs/xavfsizlik.md) ni o‘qing.

## Hujjatlar

- [docs/arxitektura.md](docs/arxitektura.md): modullar, agentlar tartibi, natija shakli va hisobot tuzilishi.
- [docs/malumot-ulash.md](docs/malumot-ulash.md): real narx, yangilik, fundamental va makro ma’lumotlarni ulash, CSV formati, yangi provayder qo‘shish.
- [docs/xavfsizlik.md](docs/xavfsizlik.md): kalitlar, cheklovlar va tahdid modeli.

## Tuzilma

```
public/            brauzer ilovasi (build talab qilinmaydi)
  index.html
  css/app.css
  js/core/         indikatorlar, patternlar, kvant, risk, yordamchilar
  js/data/         simulyatsiya, CSV, provayderlar (simulyatsiya, CSV, IBKR, server)
  js/agents/       10 agent, orkestrator, hisobot
  js/ai/           Claude bilan ishlash (izoh, savol, rasm)
  js/data/account.js  IBKR hisobi (faqat o‘qish): balans, pozitsiyalar, taqsimot
  js/ui/           DOM, grafiklar, sahifalar; office.js — piksel ofis
  assets/office/   piksel personaj va xona rasmlari (BeeKeeper, MIT — LICENSE.txt)
  js/app.js        holat, marshrutlar, hodisalar
server/            Node server: statik fayllar + faqat o‘qiladigan API proksi
  providers/       Twelve Data, Alpha Vantage, Finnhub, FRED normalizatorlari
  ai.js            Claude proksi (kalit faqat .env’da)
tests/             node:test testlari va sun’iy fixture’lar
```
