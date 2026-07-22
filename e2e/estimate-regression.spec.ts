import { expect, test } from '@playwright/test';

test('estimate editor does not surface database column mismatch errors', async ({ page }) => {
  await page.goto('/estimates/new');
  await expect(page.getByRole('heading', { name: 'New Estimate' })).toBeVisible();

  const alertDiagnostics = await page.getByRole('alert').evaluateAll((elements) =>
    elements.map((element) => {
      const htmlElement = element as HTMLElement;
      const computed = window.getComputedStyle(htmlElement);
      const text = (htmlElement.innerText || htmlElement.textContent || '').trim();
      const hiddenByAria = htmlElement.getAttribute('aria-hidden') === 'true';
      const hiddenByAttr = htmlElement.hasAttribute('hidden');
      const hiddenByStyle = computed.display === 'none' || computed.visibility === 'hidden' || Number(computed.opacity) === 0;
      const hasBox = htmlElement.getBoundingClientRect().width > 0 && htmlElement.getBoundingClientRect().height > 0;
      return {
        role: htmlElement.getAttribute('role'),
        text,
        visible: hasBox && !hiddenByAria && !hiddenByAttr && !hiddenByStyle,
      };
    })
  );

  console.log(`[regression alert diagnostics] ${JSON.stringify(alertDiagnostics)}`);

  const blockingAlert = alertDiagnostics.find((entry) =>
    entry.visible && /column does not exist|function does not exist|relation does not exist|Could not load this estimate/i.test(entry.text)
  );

  expect(blockingAlert).toBeUndefined();

  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(/column does not exist|function does not exist|relation does not exist|Could not load this estimate/i);
});
