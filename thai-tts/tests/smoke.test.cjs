// Smoke test ของ thai-tts/index.html
// รัน: node thai-tts/tests/smoke.test.cjs
// ใช้ speechSynthesis จำลอง (mock) เพราะ Chromium แบบ headless ไม่มีเสียงจริง
// สิ่งที่ทดสอบ: การแบ่งข้อความ, รายการเสียงไทย, การส่งคิวพูด, หยุด, ข้อความว่าง,
// กรณีไม่มีเสียงไทย, กรณีเบราว์เซอร์ไม่รองรับ และต้องไม่มี error ใน console
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

const VOICES = [
  { name: 'Kanya', lang: 'th-TH', voiceURI: 'kanya', localService: true, default: false },
  { name: 'Google US English', lang: 'en-US', voiceURI: 'g-en', localService: false, default: true },
  { name: 'Microsoft Premwadee Online (Natural) - Thai (Thailand)', lang: 'th-TH', voiceURI: 'premwadee', localService: false, default: false },
];

// สร้าง speechSynthesis ปลอมก่อนหน้าเว็บโหลด
const mockScript = voices => `(() => {
  const voices = ${JSON.stringify(voices)};
  const log = window.__tts = { spoken: [], cancels: 0, queue: [] };
  class U { constructor(t) { this.text = t; this.lang = ''; this.voice = null; this.rate = 1; } }
  const synth = {
    speaking: false, pending: false,
    getVoices() { return voices; },
    speak(u) {
      log.spoken.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice && u.voice.name });
      log.queue.push(u); this.speaking = true;
    },
    cancel() { log.cancels++; log.queue = []; this.speaking = false; },
    addEventListener() {},
  };
  // จำลองการพูดจนจบทุกชิ้น
  log.finishAll = () => { const q = log.queue.slice(); for (const u of q) { u.onstart && u.onstart(); u.onend && u.onend(); } log.queue = []; synth.speaking = false; };
  log.failFirst = err => { const u = log.queue[0]; u.onstart && u.onstart(); u.onerror && u.onerror({ error: err }); };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = U;
})()`;

const removeTTS = `(() => {
  Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
  window.SpeechSynthesisUtterance = undefined;
})()`;

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + (e && e.message)); process.exitCode = 1; }
}

(async () => {
  const browser = await chromium.launch();
  const open = async (init) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    if (init) await page.addInitScript(init);
    await page.goto(URL);
    return { page, errors, ctx };
  };

  console.log('thai-tts smoke test');

  await test('แบ่งข้อความ: ทุกชิ้นยาวไม่เกิน MAX และไม่ทำข้อความหาย', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    const r = await page.evaluate(() => {
      const { chunk, MAX } = window.ThaiTTS;
      const longRun = 'ภาษาไทยเป็นภาษาที่ไม่เว้นวรรคระหว่างคำ'.repeat(12); // ไม่มีช่องว่างเลย
      const text = ('สวัสดีครับ ยินดีต้อนรับ ' .repeat(20)) + '\n' + longRun + '\n\nบรรทัดสุดท้าย';
      const parts = chunk(text);
      return {
        MAX, n: parts.length,
        maxLen: Math.max(...parts.map(p => p.length)),
        same: parts.join('').replace(/\s+/g, '') === text.replace(/\s+/g, ''),
        badStart: parts.filter(p => /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(p)).length,
        empty: chunk('   \n  ').length,
        short: chunk('สวัสดี'),
      };
    });
    assert.ok(r.n > 3, 'ควรแบ่งเป็นหลายชิ้น');
    assert.ok(r.maxLen <= r.MAX, 'ชิ้นยาวเกิน ' + r.MAX + ': ' + r.maxLen);
    assert.ok(r.same, 'ข้อความหลังแบ่งต้องครบเหมือนเดิม');
    assert.equal(r.badStart, 0, 'ห้ามมีชิ้นที่ขึ้นต้นด้วยสระบน/ล่างหรือวรรณยุกต์');
    assert.equal(r.empty, 0);
    assert.deepEqual(r.short, ['สวัสดี']);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('แสดงเฉพาะเสียงไทย + ตัวเลือกอัตโนมัติ และซ่อนคำแนะนำ', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    const opts = await page.$$eval('#voice option', os => os.map(o => o.textContent));
    assert.equal(opts.length, 3);
    assert.match(opts[0], /อัตโนมัติ/);
    assert.match(opts[1], /Kanya · ในเครื่อง/);
    assert.match(opts[2], /Premwadee.*· ออนไลน์/);
    assert.equal(await page.$eval('#voice', s => s.value), 'kanya');
    await page.waitForTimeout(1400);
    assert.equal(await page.$eval('#note', n => n.hidden), true);
    assert.equal(await page.textContent('#ver'), 'v1.0.0');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('กดพูด: ส่งทุกชิ้นด้วย th-TH, เสียงและความเร็วที่เลือก แล้วแสดง "พูดจบแล้ว"', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    const text = 'สวัสดีครับ วันนี้อากาศดีมาก '.repeat(15).trim();
    await page.fill('#txt', text);
    await page.selectOption('#voice', 'premwadee');
    await page.$eval('#rate', r => { r.value = '1.5'; r.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.equal(await page.textContent('#rateOut'), '1.5×');
    await page.click('#speak');
    const spoken = await page.evaluate(() => window.__tts.spoken);
    assert.ok(spoken.length > 1, 'ควรแบ่งพูดหลายชิ้น');
    for (const s of spoken) {
      assert.equal(s.lang, 'th-TH');
      assert.equal(s.rate, 1.5);
      assert.match(s.voice, /Premwadee/);
    }
    assert.equal(spoken.map(s => s.text).join(' '), text);
    assert.equal(await page.$eval('#stop', b => b.disabled), false);
    await page.evaluate(() => window.__tts.finishAll());
    assert.equal(await page.textContent('#msg'), 'พูดจบแล้ว');
    assert.equal(await page.$eval('#prog', p => p.style.width), '100%');
    assert.equal(await page.$eval('#stop', b => b.disabled), true);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Ctrl+Enter พูด และ Esc / ปุ่มหยุด ยกเลิกการพูด', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    await page.focus('#txt');
    await page.keyboard.press('Control+Enter');
    assert.equal(await page.evaluate(() => window.__tts.spoken.length), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.textContent('#msg'), 'หยุดแล้ว');
    assert.ok(await page.evaluate(() => window.__tts.cancels) >= 1);
    await page.click('#speak');
    await page.click('#stop');
    assert.equal(await page.textContent('#msg'), 'หยุดแล้ว');
    assert.equal(await page.$eval('#stop', b => b.disabled), true);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('ข้อความว่าง: แจ้งเตือนและไม่พูด', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    await page.click('#clear');
    assert.equal(await page.inputValue('#txt'), '');
    await page.click('#speak');
    assert.equal(await page.textContent('#msg'), 'กรุณาพิมพ์ข้อความก่อน');
    assert.equal(await page.evaluate(() => window.__tts.spoken.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('เกิดข้อผิดพลาดระหว่างพูด: หยุดคิวและแสดงข้อความภาษาไทย', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    await page.click('#speak');
    await page.evaluate(() => window.__tts.failFirst('language-unavailable'));
    assert.equal(await page.textContent('#msg'), 'อุปกรณ์นี้ไม่มีเสียงภาษาไทย');
    assert.ok(await page.$eval('#status', s => s.classList.contains('err')));
    assert.equal(await page.$eval('#stop', b => b.disabled), true);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('ไม่มีเสียงไทย: แสดงคำแนะนำ แต่ยังพูดด้วย lang th-TH ได้', async () => {
    const { page, errors, ctx } = await open(mockScript([VOICES[1]]));
    assert.equal(await page.$$eval('#voice option', os => os.length), 1);
    await page.waitForTimeout(1400);
    assert.equal(await page.$eval('#note', n => n.hidden), false);
    await page.click('#speak');
    const spoken = await page.evaluate(() => window.__tts.spoken);
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].lang, 'th-TH');
    assert.equal(spoken[0].voice, null);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('เบราว์เซอร์ไม่รองรับ: ปิดปุ่มพูดและแจ้งเหตุผล', async () => {
    const { page, errors, ctx } = await open(removeTTS);
    assert.equal(await page.$eval('#speak', b => b.disabled), true);
    assert.match(await page.textContent('#msg'), /ไม่รองรับ/);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('จำข้อความ เสียง และความเร็วไว้หลังโหลดหน้าใหม่', async () => {
    const { page, errors, ctx } = await open(mockScript(VOICES));
    await page.fill('#txt', 'ทดสอบการจำข้อความ');
    await page.selectOption('#voice', 'premwadee');
    await page.$eval('#rate', r => { r.value = '0.8'; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(400);
    await page.reload();
    assert.equal(await page.inputValue('#txt'), 'ทดสอบการจำข้อความ');
    assert.equal(await page.$eval('#voice', s => s.value), 'premwadee');
    assert.equal(await page.$eval('#rate', r => r.value), '0.8');
    assert.equal(await page.textContent('#rateOut'), '0.8×');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await browser.close();
  console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
})().catch(e => { console.error(e); process.exit(1); });
