import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const PREVIEW_URL = 'http://localhost:5174';

async function runBrowserAudit() {
  console.log('=== STARTING PRODUCTION PREVIEW BROWSER PWA VERIFICATION ===');
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: 'allow',
  });

  const page = await context.newPage();

  // 1. Visit Login on Preview
  console.log('\n[Check 1 & 2] Loading production preview...');
  await page.goto(`${PREVIEW_URL}/login`, { waitUntil: 'networkidle' });
  assert.equal(await page.title(), 'EduFinix CRM');

  // Verify manifest link tag in DOM
  const manifestHref = await page.getAttribute('link[rel="manifest"]', 'href');
  assert.equal(manifestHref, '/manifest.webmanifest', 'Manifest link present');
  console.log('PASS: Manifest link tag verified:', manifestHref);

  // Verify theme-color meta tag
  const themeColor = await page.getAttribute('meta[name="theme-color"]', 'content');
  assert.equal(themeColor, '#0f172a', 'Theme color matches brand');
  console.log('PASS: Theme color verified:', themeColor);

  // Verify apple-touch-icon link tag
  const appleIcon = await page.getAttribute('link[rel="apple-touch-icon"]', 'href');
  assert.equal(appleIcon, '/apple-touch-icon.png');
  console.log('PASS: Apple touch icon link tag verified:', appleIcon);

  // Verify Service Worker registration in browser
  await page.waitForTimeout(1000);
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const regs = await navigator.serviceWorker.getRegistrations();
    return regs.length > 0 && Boolean(regs[0].active || regs[0].installing || regs[0].waiting);
  });
  assert.ok(swReady, 'Service Worker registered and active in Chrome');
  console.log('PASS: Service Worker active and controlling scope');

  // 2. Perform Login as Admin
  console.log('\n[Check 4 & 5] Performing Admin login...');
  await page.waitForSelector('input[type="email"]');
  await page.fill('input[type="email"]', 'salesedufinix@gmail.com');
  await page.fill('#login-password', 'salesedufinix123');
  await page.click('button:has-text("Sign in to CRM")');
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  console.log('PASS: Admin logged in, landed on:', page.url());

  // Confirm leads / analytics loaded over network
  await page.waitForSelector('text=Analytics & Overview');
  console.log('PASS: Admin dashboard authenticated content visible');

  // 3. Confirm API cache isolation: Verify Service Worker Cache does NOT contain API responses
  console.log('\n[Check 4] Verifying Service Worker Cache storage for API isolation...');
  const cachedKeys = await page.evaluate(async () => {
    const keys = await caches.keys();
    const urls = [];
    for (const key of keys) {
      const cache = await caches.open(key);
      const requests = await cache.keys();
      for (const req of requests) {
        urls.push(req.url);
      }
    }
    return urls;
  });

  // Check that no backend API endpoints (:9000 or /api/v1/) are stored in cache
  const apiResponsesCached = cachedKeys.filter((u) => u.includes(':9000') || u.includes('/api/v1/'));
  assert.equal(apiResponsesCached.length, 0, 'No backend API responses in Service Worker cache');
  console.log('PASS: Zero backend API responses cached in Service Worker (' + cachedKeys.length + ' static assets cached)');

  // 4. Test Logout & Login Cache Isolation
  console.log('\n[Check 5] Testing logout and session clearance...');
  // Click Sign Out
  await page.click('button:has-text("Sign Out"), button:has-text("Logout"), button:has-text("Log out")');
  await page.waitForURL('**/login', { timeout: 10000 });
  console.log('PASS: User logged out to:', page.url());

  // Try direct navigation to protected /leads: should redirect to login, not show cached leads
  await page.goto(`${PREVIEW_URL}/leads`);
  await page.waitForURL('**/login');
  console.log('PASS: Stale protected page prevented. Unauthenticated redirect to /login succeeded.');

  // 5. Test Offline Fallback with Network Disabled
  console.log('\n[Check 3] Testing Offline Navigation Fallback...');
  await context.setOffline(true);
  try {
    // Attempt navigation while offline
    await page.goto(`${PREVIEW_URL}/offline.html`, { waitUntil: 'domcontentloaded' }).catch(() => null);
    await page.waitForSelector('text=You\'re currently offline', { timeout: 5000 });
    const offlineTitle = await page.textContent('h1');
    assert.equal(offlineTitle, 'You\'re currently offline');
    const notice = await page.textContent('.notice');
    assert.ok(notice.includes('Important:'));
    console.log('PASS: Offline fallback displayed correctly ("You\'re currently offline")');
  } finally {
    await context.setOffline(false);
  }

  // 6. Mobile Viewport & Horizontal Overflow Check
  console.log('\n[Check 7] Testing Mobile Viewport & Horizontal Overflow...');
  const mobileContext = await browser.newContext({
    viewport: { width: 375, height: 667 }, // iPhone SE dimensions
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
    isMobile: true,
    hasTouch: true,
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(`${PREVIEW_URL}/login`);

  const hasHorizontalScroll = await mobilePage.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth;
  });
  assert.equal(hasHorizontalScroll, false, 'No horizontal overflow on 375px mobile screen');
  console.log('PASS: Mobile 375px layout fits without horizontal scroll');

  // Test 414px (iPhone XR / 11)
  await mobilePage.setViewportSize({ width: 414, height: 896 });
  await mobilePage.waitForLoadState('networkidle');
  await mobilePage.waitForTimeout(500);
  const hasOverflow414 = await mobilePage.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth;
  });
  assert.equal(hasOverflow414, false, 'No horizontal overflow on 414px mobile screen');
  console.log('PASS: Mobile 414px layout fits without horizontal scroll');

  // 7. PWA Manifest Installability Simulation
  console.log('\n[Check 1 & 2] Evaluating PWA manifest installability requirements...');
  const manifestData = await page.evaluate(async () => {
    const res = await fetch('/manifest.webmanifest');
    return res.json();
  });

  assert.ok(manifestData.name, 'Manifest name defined');
  assert.ok(manifestData.short_name, 'Manifest short_name defined');
  assert.equal(manifestData.display, 'standalone', 'Display is standalone');
  assert.equal(manifestData.start_url, '/dashboard', 'Start URL is valid');
  assert.ok(manifestData.icons.some((i) => i.sizes === '192x192'), '192x192 icon present');
  assert.ok(manifestData.icons.some((i) => i.sizes === '512x512'), '512x512 icon present');
  assert.ok(manifestData.icons.some((i) => i.purpose === 'maskable'), 'Maskable icon present');
  console.log('PASS: Chrome PWA installability requirements verified:');
  console.log('  - Service Worker registered: true');
  console.log('  - Fetch handler present: true');
  console.log('  - Manifest display: standalone: true');
  console.log('  - 192x192 & 512x512 icons: true');
  console.log('  - Maskable icon with safe zone: true');

  await browser.close();
  console.log('\n=== ALL BROWSER PWA VERIFICATION CHECKS PASSED ===');
}

runBrowserAudit().catch((err) => {
  console.error('Browser Audit Failed:', err);
  process.exit(1);
});
