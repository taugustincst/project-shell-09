// End-to-end checks in real browsers. File import goes through the real
// pdf.js and mammoth helpers, so the machine running this needs internet access
// to cdnjs.cloudflare.com. Speech is replaced by a fake engine, because headless
// browsers have no voices; how the voices actually sound is the manual check.
const { test, expect } = require('@playwright/test');
const path = require('node:path');

const fixtures = path.join(__dirname, 'fixtures');

// A stand-in speech engine that "speaks" each word on a short timer and records what it was given.
function installFakeSpeech() {
  const spoken = [];
  let cur = null;
  let timers = [];
  const synth = {
    speaking: false, pending: false, paused: false,
    getVoices: () => [{ name: 'Test Voice (Natural)', voiceURI: 'test', lang: 'en-US', localService: true, default: true }],
    addEventListener() {}, removeEventListener() {},
    speak(u) {
      spoken.push({ text: u.text, rate: u.rate });
      cur = u; this.speaking = true;
      const words = [...u.text.matchAll(/\S+/g)];
      words.forEach((m, k) => timers.push(setTimeout(() => u.onboundary && u.onboundary({ name: 'word', charIndex: m.index, charLength: m[0].length }), 15 * k)));
      timers.push(setTimeout(() => { if (cur === u) { this.speaking = false; cur = null; u.onend && u.onend({}); } }, 15 * words.length + 20));
    },
    cancel() {
      timers.forEach(clearTimeout); timers = [];
      const u = cur; cur = null; this.speaking = false;
      if (u && u.onerror) u.onerror({ error: 'interrupted' });
    },
    pause() {}, resume() {}
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  window.__spoken = spoken;
}

test.describe('Narra in a real browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installFakeSpeech);
  });

  test('reads the sample to the end with the sentence and word lit up', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await expect(page.locator('#docTitle')).toHaveText('Welcome to Narra');
    await page.locator('#playBtn').click();
    await expect(page.locator('#text .s.on')).toHaveCount(1);
    await expect(page.locator('mark.w')).toHaveCount(1, { timeout: 5000 });
    await expect(page.locator('#toast')).toContainText('Finished', { timeout: 30_000 });
    const count = await page.locator('#text .s').count();
    expect(await page.evaluate(() => window.__spoken.length)).toBe(count);
  });

  test('pause, skip, speed and tap-to-jump work', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await page.locator('#nextPara').click();
    await expect(page.locator('#text .s.on')).toHaveAttribute('data-i', '1');
    await page.locator('#speedBtn').click();
    await page.locator('#presets button', { hasText: '1.5×' }).click();
    await expect(page.locator('#speedBtn')).toHaveText('1.5×');
    await page.locator('#text .s[data-i="3"]').click();
    await expect.poll(() => page.evaluate(() => window.__spoken.at(-1))).toMatchObject({ rate: 1.5 });
    await page.locator('#playBtn').click(); // pause
    await expect(page.locator('#playBtn')).toHaveAttribute('aria-label', 'Play');
  });

  test('opens a PDF through the real pdf.js helper', async ({ page }) => {
    await page.goto('/');
    await page.locator('#fileInput').setInputFiles(path.join(fixtures, 'sample.pdf'));
    await expect(page.locator('#docTitle')).toHaveText('Narra PDF sample', { timeout: 30_000 });
    await expect(page.locator('#text p')).toHaveCount(2);
    await expect(page.locator('#text')).toContainText('The lighthouse keeper climbed the stairs at dusk.');
    await expect(page.locator('#text')).toContainText('By morning the harbour was full and quiet.');
  });

  test('opens a Word file through the real mammoth helper', async ({ page }) => {
    await page.goto('/');
    await page.locator('#fileInput').setInputFiles(path.join(fixtures, 'sample.docx'));
    await expect(page.locator('#docTitle')).toHaveText('sample', { timeout: 30_000 });
    await expect(page.locator('#text p')).toHaveCount(2);
    await expect(page.locator('#text')).toContainText('The orchard was heavy with apples in October.');
  });

  test('keeps the library and reopens offline', async ({ page, context, browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright WebKit on Linux does not run service workers reliably offline');
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#docTitle')).toHaveText('Welcome to Narra');
    await expect(page.locator('#items .item')).toHaveCount(1);
    await context.setOffline(false);
  });

  test('fits a phone screen', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout only');
    await page.goto('/');
    await expect(page.locator('#menuBtn')).toBeVisible();
    await expect(page.locator('#playBtn')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
