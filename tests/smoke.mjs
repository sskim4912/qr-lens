import { chromium } from '@playwright/test';
import QRCode from 'qrcode';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173');
await page.getByRole('tab', { name: '이미지 업로드' }).click();
async function upload(text) {
  const buffer = await QRCode.toBuffer(text, { width: 600, margin: 4 });
  await page.locator('#file-input').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer });
  await page.waitForFunction((value) => document.getElementById('result-text').textContent === value, text);
}
await upload('https://example.com/qr?test=1');
assert.equal(await page.locator('#open-link').getAttribute('href'), 'https://example.com/qr?test=1');
await upload('안녕하세요! QR Lens 테스트입니다.');
assert.equal(await page.locator('#open-link').isVisible(), false);
await upload('javascript:alert(1)');
assert.equal(await page.locator('#open-link').isVisible(), false);
assert.equal(await page.locator('#open-link').getAttribute('href'), null);
await upload('<img src=x onerror=alert(1)>');
assert.equal(await page.locator('#result-text img').count(), 0);
await page.getByRole('button', { name: '결과 지우기' }).click();
assert.equal(await page.locator('#empty-result').isVisible(), true);
await page.locator('#file-input').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
await page.getByRole('status').filter({ hasText: '이미지를 읽을 수 없어요' }).waitFor();
await page.locator('#file-input').setInputFiles({ name: 'text.txt', mimeType: 'text/plain', buffer: Buffer.from('text') });
await page.getByRole('status').filter({ hasText: '이미지 파일을 선택해주세요' }).waitFor();
// A valid image with no code exercises the no-result path.
await page.evaluate(async () => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 100;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 100, 100);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve));
  const data = new DataTransfer(); data.items.add(new File([blob], 'blank.png', { type: 'image/png' }));
  const input = document.getElementById('file-input'); input.files = data.files; input.dispatchEvent(new Event('change'));
});
await page.getByRole('status').filter({ hasText: 'QR 코드를 찾지 못했어요' }).waitFor();
await page.getByRole('tab', { name: '카메라 스캔' }).click();
await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); }; });
await page.getByRole('button', { name: '카메라 시작' }).click();
await page.getByRole('status').filter({ hasText: '카메라 권한이 필요합니다' }).waitFor();
await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
assert.deepEqual(errors, []);
// Feed real QR pixels through a synthetic camera stream; no physical camera needed.
await page.goto(process.env.TEST_URL || 'http://127.0.0.1:4173');
await page.evaluate(() => {
  const feed = document.createElement('canvas'); feed.width = feed.height = 600;
  const ctx = feed.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 600, 600);
  window.qrFeed = feed;
  setInterval(() => ctx.drawImage(feed, 0, 0), 70);
  window.cameraStarts = 0;
  navigator.mediaDevices.getUserMedia = async () => {
    window.cameraStarts++;
    window.qrStream = feed.captureStream(15);
    feed.getContext('2d').drawImage(feed, 0, 0);
    return window.qrStream;
  };
  window.resultUpdates = 0;
  new MutationObserver(() => window.resultUpdates++).observe(document.getElementById('result-text'), { childList: true });
});
async function feedCode(text) {
  const data = await QRCode.toDataURL(text, { width: 600, margin: 4 });
  await page.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    window.qrFeed.getContext('2d').drawImage(img, 0, 0);
  }, data);
  await page.waitForFunction((value) => document.getElementById('result-text').textContent === value, text);
}
await page.getByRole('button', { name: '카메라 시작' }).click();
await feedCode('https://example.com/first');
assert.equal(await page.getByRole('button', { name: '카메라 중지' }).isVisible(), true);
assert.equal(await page.evaluate(() => window.qrStream.getVideoTracks()[0].readyState), 'live');
await page.waitForTimeout(1400);
assert.equal(await page.evaluate(() => window.resultUpdates), 1, 'A steady QR must not repeatedly replace the result');
await feedCode('두 번째 QR 코드');
assert.equal(await page.evaluate(() => window.resultUpdates), 2);
assert.equal(await page.evaluate(() => window.cameraStarts), 1, 'Next QR must not require restarting camera');
await page.evaluate(() => { const ctx = window.qrFeed.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 600, 600); });
await page.waitForTimeout(1400);
await feedCode('두 번째 QR 코드');
await page.waitForFunction(() => window.resultUpdates === 3);
await page.getByRole('button', { name: '결과 지우기' }).click();
await page.waitForFunction(() => document.getElementById('result-text').textContent === '두 번째 QR 코드');
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
assert.equal(await page.evaluate(() => window.qrStream.getVideoTracks()[0].readyState), 'ended');
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new Event('visibilitychange'));
});
await page.getByRole('button', { name: '카메라 중지' }).waitFor();
assert.equal(await page.evaluate(() => window.cameraStarts), 2, 'Returning to the page must resume the camera');
await page.getByRole('button', { name: '카메라 중지' }).click();
assert.equal(await page.evaluate(() => window.qrStream.getVideoTracks()[0].readyState), 'ended');
const pausedUpdates = await page.evaluate(() => window.resultUpdates);
await page.waitForTimeout(500);
assert.equal(await page.evaluate(() => window.resultUpdates), pausedUpdates);
await page.evaluate(() => {
  for (const value of [true, false]) {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }
});
assert.equal(await page.evaluate(() => window.cameraStarts), 2, 'A manually stopped camera must stay stopped');
await page.getByRole('button', { name: '카메라 시작' }).click();
await page.getByRole('tab', { name: '이미지 업로드' }).click();
assert.equal(await page.evaluate(() => window.qrStream.getVideoTracks()[0].readyState), 'ended');
assert.deepEqual(errors, []);
await browser.close();
console.log('PASS: URL/text QR, unsafe links, HTML escaping, reset, invalid files, no QR, camera denial, mobile layout, continuous camera, duplicate suppression, re-detection, visibility pause/resume, stop and tab cleanup, console errors');
