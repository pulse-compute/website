import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const output = process.env.PULSE_BROWSER_OUTPUT ? resolve(process.env.PULSE_BROWSER_OUTPUT) + '/' : fileURLToPath(new URL('../dist/', import.meta.url));
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
export async function createBrowserContext(options, responsePolicy = null) {
  const browser = await chromium.launch({
    executablePath: process.env.PULSE_BROWSER_EXECUTABLE || undefined,
    args: process.env.PULSE_BROWSER_SINGLE_PROCESS === '1' ? ['--single-process', '--no-zygote'] : [],
  });
  const context = await browser.newContext(options);
  const policy = responsePolicy ?? (process.env.PULSE_RESPONSE_POLICY ? JSON.parse(await readFile(resolve(process.env.PULSE_RESPONSE_POLICY), 'utf8')) : null);

  // Credential-free artifact serving. No web server or external access needed.
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://proof.invalid') return route.abort();
    const headers = policy ? { 'Content-Security-Policy': url.pathname.startsWith('/demos/') ? policy.demoContentSecurityPolicy : policy.contentSecurityPolicy } : {};
    const file = resolve(output, '.' + url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
    if (!file.startsWith(output)) return route.abort();
    try { await route.fulfill({ body: await readFile(file), headers, contentType: mime[extname(file)] || 'application/octet-stream' }); }
    catch { await route.fulfill({ status: 404, body: process.env.PULSE_EXACT_SNAPSHOT === '1' ? 'Not found' : await readFile(resolve(output, '404.html')), contentType: 'text/html' }); }
  });
  return { browser, context };
}
