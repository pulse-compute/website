import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareExampleReports } from './example-reports.mjs';
import { landingData } from './landing-data.mjs';
import { readImport, writeImport, fetchSource } from './source-import.mjs';
import { validatePreviewRetirementPolicy } from './retired-anchors.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const lockBytes = readFileSync(new URL('../source-lock.json', import.meta.url));
const lock = JSON.parse(lockBytes);
if (process.argv.includes('--fetch')) fetchSource(root, lock);
else {
  const source = resolve(process.env.PULSE_SOURCE_DIR || resolve(root, '.pulse-source'));
  const imported = readImport({ source, lock, lockBytes, previewCommit: process.env.PULSE_PREVIEW_COMMIT });
  validatePreviewRetirementPolicy(imported.receipt);
  prepareExampleReports(root, process.env.PULSE_EXAMPLE_REPORTS, imported);
  imported.landing = landingData({ ...imported, lock });
  writeImport(root, imported, readFileSync(new URL('../tests/fixtures/markdown.md', import.meta.url), 'utf8'));
  console.log(`Imported ${imported.pages.length} pages, ${imported.assets.length} assets from ${imported.receipt.commit} (${imported.receipt.mode}).`);
}
