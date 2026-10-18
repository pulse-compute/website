import { readFileSync } from 'node:fs';
const legacy = JSON.parse(readFileSync(new URL('../infra/fastly/legacy-inline-hashes.json', import.meta.url)));
// Fixed compatibility allowances, never expanded by scanning the current build.
// Pagefind uses WebAssembly. Dynamic report widths and Starlight icon/code styles
// still need style attributes; this does not permit inline executable scripts.
export function responsePolicy({ compatibility = true } = {}) {
  const tokens = name => compatibility && legacy[name].length ? ' ' + legacy[name].join(' ') : '';
  const csp = `default-src 'self'; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval'${tokens('scripts')}; style-src 'self'${tokens('styles')}; style-src-attr 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`;
  return { schemaVersion: 'pulse.website-response-policy.v1', contentSecurityPolicy: csp, demoContentSecurityPolicy: csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") };
}
