import { lstatSync, readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const allowed = ['delivery-report.json', 'response-policy.json', 'response-policy-provenance.json'];
// Never archive the working directory: it may contain bindings, recovered
// artifacts or other hidden files. Copy only these explicitly named outputs.
export function stageDeliveryOutput({ source, output, succeeded, legacy = false, onStaged = () => {} }) {
  source = resolve(source); output = resolve(output);
  if (basename(output).startsWith('.') || output === source) throw new Error('Use a separate nonhidden output directory');
  if (existsSync(output)) throw new Error('Delivery output directory must be fresh');
  if (existsSync(source) && (!lstatSync(source).isDirectory() || lstatSync(source).isSymbolicLink())) throw new Error('Delivery source must be a regular directory');
  const names = legacy ? allowed.slice(0, 1) : allowed;
  const entries = [];
  for (const name of names) {
    const path = join(source, name);
    let stat;
    try { stat = lstatSync(path); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Delivery output must be a regular file: ${name}`);
    entries.push([name, readFileSync(path)]);
  }
  mkdirSync(output);
  for (const [name, bytes] of entries) writeFileSync(join(output, name), bytes, { flag: 'wx' });
  // Keep available diagnostics uploadable on failure, but never report a
  // successful delivery export when one of its expected files is absent.
  onStaged(entries.length > 0);
  const missing = names.filter(name => !entries.some(([found]) => found === name));
  if (succeeded && missing.length) throw new Error(`Missing expected delivery output: ${missing.join(', ')}`);
  return entries.map(([name]) => name);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of ['DELIVERY_SUCCEEDED', 'LEGACY_DELIVERY']) {
    if (!['true', 'false'].includes(process.env[name])) throw new Error(`Expected boolean ${name}`);
  }
  console.log(JSON.stringify(stageDeliveryOutput({ source: '.pulse-site-preview', output: 'website-delivery-output',
    succeeded: process.env.DELIVERY_SUCCEEDED === 'true', legacy: process.env.LEGACY_DELIVERY === 'true',
    onStaged: staged => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `staged=${staged}\n`); } })));
}
