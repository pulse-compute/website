import assert from 'node:assert/strict';

// Static landing previews always use the report's own dark theme, even if a
// reused browser context carries a light preference. Do not recolor the image.
export async function selectDarkReportTheme(page) {
  await page.locator('.route-table tbody tr').first().waitFor();
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') {
    await page.getByRole('button', { name: 'Switch to dark theme', exact: true }).click();
  }
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('body').evaluate(node => getComputedStyle(node).backgroundColor),
    'rgb(17, 21, 27)', 'Report preview must render the dark surface before capture');
  assert.equal(await page.locator('html').evaluate(node => getComputedStyle(node).colorScheme), 'dark');
}
