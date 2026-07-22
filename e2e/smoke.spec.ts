import { expect, test } from '@playwright/test';

const routes = ['/', '/products', '/estimates/pricing-library', '/estimates'] as const;

const fatalErrorPatterns = [
  /fatal error/i,
  /could not load/i,
  /column does not exist/i,
  /relation does not exist/i,
  /function does not exist/i,
  /invalid api key/i,
  /internal server error/i,
  /application error/i,
  /unhandled runtime error/i,
  /permission denied/i,
  /not authorized/i,
];

function isLikelyAuthRoute(pathname: string): boolean {
  return /(login|sign-in|signin|auth)/i.test(pathname);
}

test('smoke: dashboard, products, pricing library, and estimates load', async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  expect(baseURL, 'Playwright baseURL must be configured for smoke tests').toBeTruthy();

  page.on('console', message => {
    console.log(`[browser console] ${message.type()}: ${message.text()}`);
  });

  page.on('pageerror', error => {
    console.log(`[browser error] ${error.message}`);
  });

  page.on('requestfailed', request => {
    console.log(`[request failed] ${request.method()} ${request.url()} - ${request.failure()?.errorText}`);
  });

  for (const route of routes) {
    const response = await page.goto(route, {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });

    expect(response, `No response received for ${route}`).not.toBeNull();
    expect(response!.status(), `Bad HTTP status for ${route}`).toBeLessThan(400);

    const currentUrl = new URL(page.url());
    const currentPath = currentUrl.pathname;
    if (isLikelyAuthRoute(currentPath) && currentPath !== route) {
      throw new Error(
        `Route "${route}" redirected to auth path "${currentPath}". Smoke tests require authenticated access.`
      );
    }

    const body = page.locator('body');
    await expect(body).toBeAttached();
    const bodyText = (await body.innerText()).replace(/\s+/g, ' ').trim();
    expect(bodyText.length, `Expected meaningful content on "${route}"`).toBeGreaterThan(40);

    for (const pattern of fatalErrorPatterns) {
      expect(bodyText, `Fatal error text matching ${pattern} found on route "${route}"`).not.toMatch(pattern);
    }

    if (route === '/') {
      await expect(page.getByRole('heading', { name: /good morning/i })).toBeVisible();
    }

    if (route === '/estimates/pricing-library') {
      await expect(page.getByRole('heading', { name: 'Pricing Library' })).toBeVisible();
    }

    if (route === '/estimates') {
      await expect(page.getByRole('heading', { name: 'Estimates', exact: true })).toBeVisible();
    }
  }
});
