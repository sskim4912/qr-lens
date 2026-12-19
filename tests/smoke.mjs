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
await browser.close();
console.log('PASS: URL/text QR, unsafe links, HTML escaping, reset, invalid files, no QR, camera denial, mobile layout, console errors');
