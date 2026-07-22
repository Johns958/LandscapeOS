import { expect, test } from '@playwright/test';

const runId = Date.now().toString();
const sourceName = `E2E Source ${runId}`;
const sourceNameEdited = `${sourceName} Edited`;
const versionOne = `Version A ${runId}`;
const versionTwo = `Version B ${runId}`;

test('production source/version management foundation flow', async ({ page }) => {
  test.setTimeout(120_000);

  page.on('console', message => {
    console.log(`[browser console] ${message.type()}: ${message.text()}`);
  });

  page.on('pageerror', error => {
    console.log(`[browser error] ${error.message}`);
  });

  await page.goto('/estimates/production-sources', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Production Sources' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Loading production sources...');

  await expect(page.locator('body')).toContainText('T&J Internal');
  await expect(page.locator('body')).toContainText('New Source');

  await page.getByTestId('source-name-input').fill(sourceName);
  await page.getByTestId('source-organization-select').selectOption('vendor');
  await page.getByTestId('source-description-input').fill('E2E managed source');
  await page.getByTestId('save-source-button').click();
  await expect(page.locator('body')).toContainText(`Created source "${sourceName}".`);

  const createdRow = page.locator('tr', { hasText: sourceName }).first();
  await expect(createdRow).toBeVisible();
  await createdRow.getByRole('button', { name: 'Edit' }).click();

  await page.getByTestId('source-name-input').fill(sourceNameEdited);
  await page.getByTestId('source-description-input').fill('E2E managed source (edited)');
  await page.getByTestId('save-source-button').click();
  await expect(page.locator('body')).toContainText(`Updated source "${sourceNameEdited}".`);

  await page.goto('/estimates/production-versions', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Production Versions' })).toBeVisible();

  await page.getByTestId('version-source-select').selectOption({ label: sourceNameEdited });
  await page.getByTestId('version-name-input').fill(versionOne);
  await page.getByTestId('version-status-select').selectOption('Active');
  await page.getByTestId('version-notes-input').fill('Initial active version');
  await page.getByTestId('save-version-button').click();
  await expect(page.locator('body')).toContainText(`Created version "${versionOne}".`);

  await page.getByTestId('version-source-select').selectOption({ label: sourceNameEdited });
  await page.getByTestId('version-name-input').fill(versionTwo);
  await page.getByTestId('version-status-select').selectOption('Draft');
  await page.getByTestId('version-notes-input').fill('Second version draft');
  await page.getByTestId('save-version-button').click();
  await expect(page.locator('body')).toContainText(`Created version "${versionTwo}".`);

  const versionTwoRow = page.locator('tr', { hasText: versionTwo }).first();
  await expect(versionTwoRow).toBeVisible();
  await versionTwoRow.getByRole('button', { name: 'Edit' }).click();
  await page.getByTestId('version-status-select').selectOption('Active');
  await page.getByTestId('save-version-button').click();

  await expect(page.locator('div.bg-red-50[role="alert"]').first()).toContainText('Only one Active version is allowed per source.');
  await expect(page.locator('tr', { hasText: versionOne }).first()).toContainText('Active');

  const versionOneRow = page.locator('tr', { hasText: versionOne }).first();
  await versionOneRow.getByRole('button', { name: 'Edit' }).click();
  await page.getByTestId('version-status-select').selectOption('Archived');
  await page.getByTestId('save-version-button').click();
  await expect(page.locator('body')).toContainText(`Updated version "${versionOne}".`);

  await versionTwoRow.getByRole('button', { name: 'Edit' }).click();
  await page.getByTestId('version-status-select').selectOption('Active');
  await page.getByTestId('save-version-button').click();
  await expect(page.locator('body')).toContainText(`Updated version "${versionTwo}".`);
  await expect(page.locator('tr', { hasText: versionTwo }).first()).toContainText('Active');
});