# Xavfsizlik va mas’uliyatli foydalanish

## Asosiy tamoyillar

1. **Savdo yo‘q.**
   - Ilovada buyurtma yuborish, savdo yoki hisobni boshqarish funksiyasi yo‘q.
   - Serverda bunday endpoint ataylab yaratilmagan: `/api/order*`, `/api/trade` kabi so‘rovlar 404 qaytaradi, testlar buni tekshiradi.
   - IBKR connector manifestida faqat 4 ta o‘qish vositasi e’lon qilingan.
2. **Kalitlar faqat serverda.**
   - API kalitlari `.env` faylida turadi. Bu fayl `.gitignore` da, shuning uchun repoga tushmaydi.
   - Brauzer kodida, `localStorage` da va server javoblarida kalit yo‘q; testlar javoblarda kalit yo‘qligini tekshiradi.
3. **O‘ylab topilgan ma’lumot yo‘q.**
   - Yetishmayotgan qiymat `null` bo‘lib qoladi va agent “Ma’lumot kerak” holatiga o‘tadi.
   - Simulyatsiya hech qachon real ma’lumot bilan aralashtirilmaydi va har doim **SIMULYATSIYA** deb belgilanadi.
4. **Kafolat yo‘q.**
   - Xulosalar ishonch darajasi, noaniqliklar va xulosani o‘zgartirishi mumkin bo‘lgan shartlar bilan beriladi.
   - Testlar hisobot matnini “100% aniq”, “kafolat” va “sotib oling/soting” kabi iboralarga tekshiradi.

## Brauzer tomoni

- **Saqlash:** sozlamalar, kiritilgan ma’lumotlar, portfel, tarix va audit faqat shu brauzerning `localStorage` xotirasida saqlanadi. Ular hech qayerga yuborilmaydi.
- **Matnni xavfsiz ko‘rsatish:** tashqi manbadan kelgan barcha matn (yangilik sarlavhalari, CSV qiymatlari, connector javoblari) HTML’ga qo‘yishdan oldin escape qilinadi. Testlar hisobotda `<script` yo‘qligini tekshiradi.
- **Havolalar:**
  - Yangilik havolalari faqat `http(s)` bo‘lsa saqlanadi; `javascript:` kabi havolalar olib tashlanadi.
  - Hozirgi interfeys tashqi havolalarni bosiladigan qilib ko‘rsatmaydi.
- **Claude funksiyalari** (izoh, savol, rasm tahlili) faqat foydalanuvchi tugmani bosganda ishga tushadi. Claude ichida birinchi marta ruxsat so‘raladi.

## Server tomoni (`server/server.js`)

| Himoya | Qanday |
|---|---|
| Faqat lokal | Standart holatda `127.0.0.1` da tinglaydi |
| HTTP sarlavhalari | Qat’iy CSP (`default-src 'self'`, `script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`, `Permissions-Policy` |
| CSRF | `POST` so‘rovlarda `Origin` serverning o‘z manzili bilan solishtiriladi (aks holda 403). `Content-Type: application/json` talab qilinadi (aks holda 415) |
| Hajm | So‘rov tanasi 8 MB gacha. Claude xabarlari: 20 tagacha xabar, jami 60 000 belgigacha; rasm faqat PNG, JPEG, WebP yoki GIF, taxminan 5 MB gacha |
| Chegara | Ma’lumot API: daqiqasiga `RATE_LIMIT_PER_MIN` (standart 60). Claude: daqiqasiga `AI_RATE_LIMIT_PER_MIN` (10) va kuniga `AI_DAILY_LIMIT` (200) |
| Tashqi so‘rovlar | 10 soniyalik timeout. Javoblar TTL bilan keshlanadi; bir vaqtdagi bir xil so‘rovlar bitta tashqi so‘rovga birlashtiriladi |
| Kiritish tekshiruvi | Ticker qat’iy shablon bo‘yicha tekshiriladi; `range` va `days` qiymatlari ruxsat etilgan ro‘yxat yoki oraliqdan bo‘lishi kerak |
| Statik fayllar | Faqat `GET`/`HEAD`. `..`, NUL belgisi va `public/` dan tashqariga chiqadigan yo‘llar rad etiladi; `.env` va server kodi berilmaydi |
| Loglar | Faqat metod, yo‘l (query satrisiz), status va davomiylik yoziladi; kalit va so‘rov tanasi yozilmaydi |
| Kalitlarni uzatish | Finnhub kaliti HTTP sarlavhasida yuboriladi. Twelve Data, Alpha Vantage va FRED o‘z hujjatlariga ko‘ra kalitni URL’da qabul qiladi; bu URL’lar faqat server ichida ishlatiladi va loglarga yozilmaydi |

## Claude proksi (`server/ai.js`)

- **Qoidalar:** brauzer yuborgan matndan qat’i nazar, server har bir so‘rovga o‘zining qoidalarini qo‘shadi:
  - ma’lumot o‘ylab topilmaydi;
  - savdo buyrug‘i berilmaydi;
  - buyurtma yuborilmaydi;
  - SIMULYATSIYA birinchi gapda aytiladi;
  - rasm tahlili cheklovlari aytiladi va OHLCV so‘raladi.
- **Model va sozlamalar:** model faqat `.env` dagi `CLAUDE_MODEL` dan olinadi; kodda model identifikatori yo‘q.
- **Rad etish:**
  - Model so‘rovni rad etsa (`stop_reason: refusal`), foydalanuvchiga tushunarli xabar qaytariladi (422).
  - `CLAUDE_FALLBACKS=default` bo‘lsa, xavfsizlik klassifikatori rad etgan so‘rov server tomonida Anthropic tavsiya qilgan model bilan qayta urinib ko‘riladi.
- **Xatolar:**
  - SDK xatolari (kalit noto‘g‘ri, chegara, model topilmadi) o‘zbekcha xabarga aylantiriladi.
  - Kalit va ichki stack ma’lumoti brauzerga chiqmaydi. Noto‘g‘ri so‘rov xatosida faqat API xabarining qisqa (200 belgigacha) qismi ko‘rsatiladi.

## Nima qamrab olinmagan (ochiq aytamiz)

Server bitta foydalanuvchi uchun, o‘z kompyuteringizda ishlatishga mo‘ljallangan. Uni internetga ochishdan oldin kamida quyidagilarni qo‘shing:

1. **Autentifikatsiya:** foydalanuvchi hisobi yoki sessiya. Hozir har kim so‘rov yubora oladi va Claude kvotangizni ishlatishi mumkin.
2. **HTTPS:** masalan, teskari proksi (reverse proxy) orqali.
3. **Maxfiy ma’lumotlar menejeri:** `.env` o‘rniga.
4. **Chegaralar:** foydalanuvchi bo‘yicha chegaralar va xarajat monitoringi. Hozirgi chegaralar xotirada saqlanadi va server qayta ishga tushganda nolga qaytadi.
5. **Loglar:** markazlashgan loglar va ogohlantirishlar.
6. **Ma’lumot litsenziyasi:** ko‘p provayderlarning bepul tariflari ma’lumotni boshqalarga ko‘rsatish yoki tarqatishni cheklaydi. Foydalanish shartlarini tekshiring.
7. **Bog‘liqliklar auditi:** muntazam `npm audit`. Hozir yagona bog‘liqlik ixtiyoriy `@anthropic-ai/sdk`.

## Mas’uliyatli foydalanish

Ilova natijalari ta’lim va tadqiqot uchun. Ular moliyaviy maslahat emas. Investitsiya qarorini qabul qilishdan oldin:

- ma’lumotni birlamchi manbalarda (kompaniya hisobotlari, birja ma’lumotlari) tekshiring;
- o‘z risk chegaralaringizni hisobga oling;
- kerak bo‘lsa, litsenziyaga ega mutaxassis bilan maslahatlashing.
