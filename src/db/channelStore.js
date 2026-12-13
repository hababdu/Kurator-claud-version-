// Baza nusxasini yopiq Telegram kanalda saqlaydi.
// Bot API kanal tarixini o'qiy olmaydi, shuning uchun eng so'nggi nusxa kanalda PIN qilingan fayl bo'ladi:
// ishga tushganda pin qilingan faylni yuklab olamiz, o'zgarish bo'lsa yangisini yuborib, pin qilamiz, eskisini o'chiramiz.
const NAME = /^kurator-(\d+)\.pgdata\.gz$/;
const WARN_BYTES = 15 * 1024 * 1024;  // bot faylni 20 MB gacha yuklab ola oladi
const MAX_BYTES = 19 * 1024 * 1024;
const KEEP_OLD = 2;

// Haqiqiy Telegram bilan ishlovchi qatlam. Testda uning o'rniga xotiradagi soxta api beriladi.
function telegramApi(token, channelId) {
  const { Api, InputFile } = require('grammy');
  const api = new Api(token);
  return {
    async getPinned() {
      const chat = await api.getChat(channelId);
      const doc = chat.pinned_message && chat.pinned_message.document;
      const m = doc && NAME.exec(doc.file_name || '');
      return m ? { fileId: doc.file_id, messageId: chat.pinned_message.message_id, seq: Number(m[1]), caption: chat.pinned_message.caption || '' } : null;
    },
    async download(fileId) {
      const f = await api.getFile(fileId);
      const r = await fetch(`https://api.telegram.org/file/bot${token}/${f.file_path}`);
      if (!r.ok) throw new Error(`Nusxani yuklab bo'lmadi (${r.status})`);
      return Buffer.from(await r.arrayBuffer());
    },
    async upload(buf, filename, caption) {
      return (await api.sendDocument(channelId, new InputFile(buf, filename), { caption, disable_notification: true })).message_id;
    },
    pin: id => api.pinChatMessage(channelId, id, { disable_notification: true }),
    remove: id => api.deleteMessage(channelId, id)
  };
}

class ChannelStore {
  constructor(api, { debounceMs = 5000, minGapMs = 30000, log = console } = {}) {
    Object.assign(this, { api, debounceMs, minGapMs, log });
    this.seq = 0;
    this.dirty = false;
    this.fenced = false;     // boshqa (yangiroq) nusxa topilsa, eski nusxa ustidan yozmaymiz
    this.timer = null;
    this.lastUpload = 0;
    this.running = null;
    this.old = [];           // o'chirilishi kerak bo'lgan eski nusxalar xabar ID'lari
    this.snapshot = null;    // () => Promise<Buffer>
  }

  // Ishga tushganda: oxirgi nusxani qaytaradi (yo'q bo'lsa null)
  async load() {
    const p = await this.api.getPinned();
    if (!p) { this.log.warn('Kanalda baza nusxasi topilmadi: yangi baza boshlanadi'); return null; }
    this.seq = p.seq;
    // Eski nusxalar ID'lari izohda yoziladi: qayta ishga tushgandan keyin ham ularni tozalay olamiz
    const prev = /prev=([\d,]+)/.exec(p.caption || '');
    this.old = [...(prev ? prev[1].split(',').map(Number) : []), p.messageId];
    const buf = await this.api.download(p.fileId);
    this.log.log(`Baza kanaldan yuklandi: nusxa №${p.seq}, ${(buf.length / 1048576).toFixed(1)} MB`);
    return buf;
  }

  markDirty() {
    this.dirty = true;
    if (this.timer || this.fenced) return;
    const wait = Math.max(this.debounceMs, this.lastUpload + this.minGapMs - Date.now());
    this.timer = setTimeout(() => { this.timer = null; this.flush().catch(() => {}); }, wait);
    if (this.timer.unref) this.timer.unref();
  }

  // O'zgarishlarni kanalga yuboradi. Bir vaqtda faqat bitta yuborish ishlaydi.
  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const run = (this.running || Promise.resolve()).then(() => this._flush());
    this.running = run.catch(() => {});
    return run;
  }

  async _flush() {
    if (!this.dirty || this.fenced) return false;
    this.dirty = false;
    try {
      const remote = await this.api.getPinned();
      if (remote && remote.seq > this.seq) {
        this.fenced = true;
        this.log.error(`Kanalda yangiroq nusxa (№${remote.seq}) bor: bu nusxa eskirgan, saqlash to'xtatildi`);
        return false;
      }
      const buf = await this.snapshot();
      if (buf.length > MAX_BYTES) throw new Error(`Baza nusxasi juda katta (${(buf.length / 1048576).toFixed(1)} MB, chegara 19 MB)`);
      if (buf.length > WARN_BYTES) this.log.warn(`Baza nusxasi katta: ${(buf.length / 1048576).toFixed(1)} MB (chegara 19 MB)`);
      const seq = this.seq + 1;
      const id = await this.api.upload(buf, `kurator-${seq}.pgdata.gz`, `Baza nusxasi №${seq} · ${new Date().toISOString()} · ${(buf.length / 1024) | 0} KB\nprev=${this.old.join(',')}`);
      await this.api.pin(id);
      this.seq = seq;
      this.lastUpload = Date.now();
      this.old.push(id);
      while (this.old.length > KEEP_OLD + 1) {
        await this.api.remove(this.old.shift()).catch(() => {}); // eski nusxani o'chirib bo'lmasa, xalaqit bermaydi
      }
      return true;
    } catch (e) {
      this.dirty = true;
      this.log.error('Baza nusxasini kanalga yuborib bo\'lmadi:', e.message);
      this.markDirty();
      throw e;
    }
  }
}

module.exports = { ChannelStore, telegramApi };
