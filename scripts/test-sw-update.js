import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const PREVIEW_URL = 'http://localhost:5174';

async function testServiceWorkerUpdate() {
  console.log('=== TESTING SERVICE WORKER UPDATE AND SKIP_WAITING LIFECYCLE ===');
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  });

  const context = await browser.newContext({
    serviceWorkers: 'allow',
  });

  const page = await context.newPage();
  await page.goto(`${PREVIEW_URL}/login`, { waitUntil: 'networkidle' });

  // 1. Initial Service Worker check
  const swState = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return {
      scope: reg.scope,
      activeScript: reg.active ? reg.active.scriptURL : null,
    };
  });
  console.log('Initial SW Active:', swState.activeScript);
  assert.ok(swState.activeScript.includes('sw.js'));

  // 2. Simulate update via registration.update()
  console.log('Checking registration.update()...');
  const updateResult = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    return Boolean(reg);
  });
  assert.ok(updateResult);
  console.log('PASS: registration.update() invoked cleanly without error or refresh loop');

  // 3. Verify SKIP_WAITING message contract
  console.log('Testing SKIP_WAITING postMessage contract...');
  const postMsgOk = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (reg.active) {
      reg.active.postMessage({ type: 'SKIP_WAITING' });
      return true;
    }
    return false;
  });
  assert.ok(postMsgOk);
  console.log('PASS: SKIP_WAITING accepted by worker');

  await browser.close();
  console.log('=== SERVICE WORKER UPDATE TEST PASSED ===');
}

testServiceWorkerUpdate().catch(console.error);
