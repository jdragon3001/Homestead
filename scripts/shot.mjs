// Headless screenshot harness for visual verification of the game.
// Usage: node scripts/shot.mjs <outPath> [url] [waitMs]
import { chromium } from 'playwright';

const out = process.argv[2] || '/tmp/homestead-shot.png';
const url = process.argv[3] || 'http://localhost:5173/?seed=voxeltest';
const waitMs = Number(process.argv[4] || 5000);

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

await page.goto(url, { waitUntil: 'load', timeout: 30000 }).catch((e) => errors.push('GOTO: ' + e.message));
await page.waitForTimeout(1500);
// dismiss the intro card if present (button text, role, then coord fallback)
await page.getByRole('button', { name: /skip/i }).click({ timeout: 2000 }).catch(() => {});
await page.getByText(/^\s*SKIP\s*$/).click({ timeout: 1500 }).catch(() => {});
await page.mouse.click(719, 601).catch(() => {});
await page.waitForTimeout(600);
// open the F8 debug panel if requested
if (process.argv.includes('f8')) { await page.keyboard.press('F8'); await page.waitForTimeout(400); }
// click debug buttons by label in sequence: "click=to night|skitter ×150|×16"
const clickArg = process.argv.find((a) => a.startsWith('click='));
if (clickArg) {
  for (const label of clickArg.slice(6).split('|')) {
    await page.getByRole('button', { name: label, exact: true }).click({ timeout: 3000 }).catch((e) => errors.push('CLICK ' + label + ': ' + e.message));
    await page.waitForTimeout(500);
  }
}
// optional mouse clicks (aim/fire): "mclick=950,620|950,620"
const mclickArg = process.argv.find((a) => a.startsWith('mclick='));
if (mclickArg) {
  for (const pt of mclickArg.slice(7).split('|')) {
    const [mx, my] = pt.split(',').map(Number);
    await page.mouse.click(mx, my); await page.waitForTimeout(120);
  }
}
// hold movement keys for a duration to walk: "walk=KeyW+KeyD:1800"
const walkArg = process.argv.find((a) => a.startsWith('walk='));
if (walkArg) {
  const [keys, ms] = walkArg.slice(5).split(':');
  const ks = keys.split('+');
  for (const k of ks) await page.keyboard.down(k);
  await page.waitForTimeout(Number(ms) || 1500);
  for (const k of ks) await page.keyboard.up(k);
  await page.waitForTimeout(300);
}
// pointer-lock then turn the camera by a mouse delta: "turn=180,-20" (dx,dy over several steps)
const turnArg = process.argv.find((a) => a.startsWith('turn='));
if (turnArg) {
  const [dx, dy] = turnArg.slice(5).split(',').map(Number);
  await page.mouse.click(500, 500); await page.waitForTimeout(250); // request pointer lock
  const steps = 20;
  for (let i = 1; i <= steps; i++) { await page.mouse.move(500 + (dx * i) / steps, 500 + ((dy || 0) * i) / steps); await page.waitForTimeout(16); }
  await page.waitForTimeout(150);
}
// hold LMB to fire (autocannon is a held button, not a click): "hold=720,560"
const holdArg = process.argv.find((a) => a.startsWith('hold='));
if (holdArg) {
  const [hx, hy] = holdArg.slice(5).split(',').map(Number);
  await page.mouse.move(hx, hy); await page.waitForTimeout(80);
  await page.mouse.down(); // stays held through the final screenshot
}
// optional scripted key input, comma-separated: "keys=Digit1,Space,KeyW*20"
const keysArg = process.argv.find((a) => a.startsWith('keys='));
if (keysArg) {
  for (const tok of keysArg.slice(5).split(',')) {
    const [k, n] = tok.split('*');
    for (let i = 0; i < (Number(n) || 1); i++) { await page.keyboard.press(k); await page.waitForTimeout(40); }
  }
}
await page.waitForTimeout(waitMs);
await page.screenshot({ path: out });
await browser.close();

if (errors.length) { console.log('CONSOLE ERRORS:\n' + errors.slice(0, 20).join('\n')); }
else { console.log('no console errors'); }
console.log('saved ' + out);
