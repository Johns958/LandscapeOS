import { expect, test } from '@playwright/test';
import {
  cleanupProductionComparisonFixture,
  findMostRecentCopiedTemplate,
  getTemplateProvenance,
  resolveDefaultTjSourceVersion,
  seedProductionComparisonFixture,
  type SeededComparisonFixture,
} from './helpers/supabase-production-comparison-seeding';

let fixture: SeededComparisonFixture | null = null;

test.beforeAll(async () => {
  fixture = await seedProductionComparisonFixture();
  console.log(`[e2e seeding] production comparison fixture marker=${fixture.marker}`);
});

test.afterAll(async () => {
  if (!fixture) return;
  await cleanupProductionComparisonFixture(fixture);
  console.log(`[e2e cleanup] production comparison fixture marker=${fixture.marker}`);
  fixture = null;
});

test('compare templates, highlight differences, and copy into T&J standard without changing original source', async ({ page }) => {
  test.setTimeout(120_000);

  if (!fixture) {
    throw new Error('Comparison fixture did not initialize.');
  }

  await page.goto('/estimates/production-comparison', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Production Source Comparison' })).toBeVisible();

  await page.getByTestId('source-a-select').selectOption({ label: fixture.sourceAName });
  await page.getByTestId('version-a-select').selectOption({ label: fixture.versionAName });
  await page.getByTestId('template-a-select').selectOption({ label: fixture.templateAName });

  await page.getByTestId('source-b-select').selectOption({ label: fixture.sourceBName });
  await page.getByTestId('version-b-select').selectOption({ label: fixture.versionBName });
  await page.getByTestId('template-b-select').selectOption({ label: fixture.templateBName });

  await page.getByTestId('run-comparison-button').click();

  const resultsTable = page.getByTestId('comparison-results-table');
  await expect(resultsTable).toBeVisible();

  const laborRow = page.getByTestId('comparison-row-labor-hours');
  await expect(laborRow).toBeVisible();
  await expect(laborRow.locator('td').nth(1)).toHaveClass(/bg-amber-50/);
  await expect(laborRow.locator('td').nth(2)).toHaveClass(/bg-amber-50/);

  const crewRow = page.getByTestId('comparison-row-crew-size');
  await expect(crewRow).toBeVisible();
  await expect(crewRow.locator('td').nth(1)).not.toHaveClass(/bg-amber-50/);
  await expect(crewRow.locator('td').nth(2)).not.toHaveClass(/bg-amber-50/);

  await page.getByTestId('copy-into-tj-button').click();
  await expect(page.locator('body')).toContainText('Copied');

  const copiedPrefix = `${fixture.templateAName} - T&J Standard Copy`;
  const copied = await findMostRecentCopiedTemplate(copiedPrefix);
  expect(copied, 'Copied template should exist').not.toBeNull();

  const defaults = await resolveDefaultTjSourceVersion();
  expect(copied?.source_id).toBe(defaults.sourceId);
  expect(copied?.source_version_id).toBe(defaults.versionId);

  const original = await getTemplateProvenance(fixture.templateAId);
  expect(original, 'Original source template should still exist').not.toBeNull();
  expect(original?.source_id).toBe(fixture.sourceAId);
  expect(original?.source_version_id).toBe(fixture.versionAId);
});
