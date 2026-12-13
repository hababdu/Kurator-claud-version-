# Kurator Assistant

O'quv markaz kuratori uchun Telegram bot + Mini App. Har bir Telegram guruhi = bitta sinf.
Mini App Telegram mavzusiga to'liq moslashadi (ranglar `--tg-theme-*` dan, native Orqaga/Asosiy tugma, haptic).

## Rollar
- **Admin** (kurator): `ADMIN_IDS` ro'yxatida. Guruhni faollashtiradi, ustoz tayinlaydi, hamma narsani ko'radi.
- **Ustoz**: guruh ichida admin tayinlaydi. Dars qo'shadi/tahrirlaydi.
- **Talaba**: guruhga kirgan odam (avtomatik). O'z guruhlari va darslarini ko'radi.

## Hozirgi bosqich (1): rollar, guruhlar, darslar
- Bot guruhga qo'shilsa guruh `pending` bo'ladi, adminlarga xabar boradi
- A'zolar kirdi/chiqdi avtomatik yoziladi (`member_events`, statistika uchun)
- Admin guruhni faollashtiradi, a'zoni ustoz qiladi
- Ustoz/admin dars qo'shadi; guruhga xabar ketadi

## Keyingi bosqichlar
Vazifalar (matn/rasm/video/fayl, darsga bog'liq) -> baholash -> ball va reyting -> davomat -> konkurslar ->
statistika va past o'zlashtirganlar -> to'lov eslatmalari va doimiy eslatmalar.

## Tuzilma
```
src/
  server.js, app.js      ishga tushirish, Express
  config/                sozlamalar
  bot/                   grammY bot: guruhga ulanish, a'zolar kirdi/chiqdi, /start
  routes/                API yo'llari (ingichka)
  services/              biznes mantiq: users, groups, lessons
  middleware/            auth (Telegram initData), xatolar
  db/migrations/         001_rollar_guruhlar_darslar.sql ... (server ishga tushganda o'zi bajaradi)
  lib/                   telegram.js (imzo), errors.js, format.js, notify.js
client/src/              React (Vite): screens/, components/, tg.js, styles.css
test/                    node:test
```
Yangi jadval: `src/db/migrations/002_nom.sql`. Eski migratsiyalarni o'zgartirmang.

## Sozlash
1. @BotFather: bot yarating, tokenni oling.
2. Neon yoki Render Postgres: `DATABASE_URL`.
3. Render env: `DATABASE_URL`, `BOT_TOKEN`, `ADMIN_IDS` (Telegram ID, @userinfobot orqali).

### Baza yopiq Telegram kanalda (ixtiyoriy)

`DATABASE_URL` o'rniga: `STORAGE=channel` va `STORAGE_CHANNEL_ID=-100...` qo'ying. Botni yopiq kanalga **admin** qiling
(xabar yuborish, pin qilish va o'chirish huquqlari bilan). Baza jarayon ichida ishlaydi (PGlite), uning nusxasi
o'zgarganda (5 soniya kutib, kamida 30 soniyada bir marta) kanalga fayl qilib yuboriladi va pin qilinadi; ishga tushganda
pin qilingan nusxa yuklab olinadi. Kanalda oxirgi 3 ta nusxa turadi.

Cheklovlar: kamida ~1 GB RAM kerak (Render bepul 512 MB yetmaydi); faqat bitta nusxa ishlashi kerak; nusxa 19 MB dan oshmasligi
kerak; oxirgi saqlashdan keyingi bir necha soniyalik o'zgarish o'chib ketishi mumkin (server kutilmaganda to'xtasa).
4. Botni guruhga qo'shing va **guruh admini qiling** (a'zolarning kirish-chiqishini ko'rishi uchun).
5. Mini App: BotFather -> Bot Settings -> Menu Button, yoki bot o'zi menyu tugmasini o'rnatadi (PUBLIC_URL bor bo'lsa).

## Lokal ishga tushirish
```
npm install && npm run build
cp .env.example .env     # DATABASE_URL, DEV=1
node --env-file=.env src/server.js
```
`DEV=1` Telegramsiz admin sifatida kirish imkonini beradi (`X-Dev-User: <id>` header bilan boshqa rol).
Productionda o'chirilgan bo'lishi shart.

## Testlar
```
npm test                                   # imzo tekshiruvi
TEST_DATABASE_URL=postgresql://... npm test # + haqiqiy bazada API testi (bazani tozalaydi!)
```
