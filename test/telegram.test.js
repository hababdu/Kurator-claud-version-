const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { verifyInitData } = require('../src/lib/telegram');

const TOKEN = '123:TEST';
function sign(extra = {}, token = TOKEN, authDate = Math.floor(Date.now() / 1000)) {
  const p = { auth_date: String(authDate), user: JSON.stringify({ id: 42, first_name: 'Ali' }), ...extra };
  const dcs = Object.entries(p).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac('sha256', secret).update(dcs).digest('hex') }).toString();
}

test("to'g'ri imzo o'tadi", () => assert.strictEqual(verifyInitData(sign(), TOKEN).id, 42));
test("boshqa token bilan imzolangani o'tmaydi", () => assert.strictEqual(verifyInitData(sign({}, '999:OTHER'), TOKEN), null));
test("buzilgan ma'lumot o'tmaydi", () => assert.strictEqual(verifyInitData(sign().replace('Ali', 'Vali'), TOKEN), null));
test("eskirgan (25 soat) o'tmaydi", () => assert.strictEqual(verifyInitData(sign({}, TOKEN, Date.now() / 1000 - 25 * 3600), TOKEN), null));
test("bo'sh o'tmaydi", () => assert.strictEqual(verifyInitData('', TOKEN), null));
