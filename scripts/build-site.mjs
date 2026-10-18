import { externalizeBuild } from './external-assets.mjs';
import { rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
// Build output is disposable. A failed previous build must not supply stale
// pages to the next artifact or its search index. Published archives live elsewhere.
rmSync(new URL('../dist/', import.meta.url), { recursive: true, force: true });
execFileSync(process.execPath, [fileURLToPath(new URL('../node_modules/astro/bin/astro.mjs', import.meta.url)), 'build'], { cwd: root, stdio: 'inherit' });

externalizeBuild(fileURLToPath(new URL('../dist/', import.meta.url)));
