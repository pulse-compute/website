import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { verifyArtifact, json } from './artifact.mjs';
import { validateConfig, awsAdapter, filesystemAdapter, cdn, verifyPublic, responsePolicyGate, deliver } from './delivery.mjs';
import { verifyBinding } from './github-artifact.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2), options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!['--artifact', '--phase', '--driver', '--storage', '--binding', '--report'].includes(args[i]) || !args[i + 1] || options[args[i]]) throw new Error('Invalid delivery arguments');
  options[args[i]] = args[i + 1];
}
const artifact = resolve(options['--artifact'] || '.pulse-site-artifact'), phase = options['--phase'], config = validateConfig(JSON.parse(readFileSync(resolve(root, 'deployment.json'))));
const candidate = verifyArtifact(artifact); let adapter, purge, publicCheck;
if (options['--driver'] === 'aws') {
  if (!options['--binding']) throw new Error('Authenticated artifact binding required');
  const binding = JSON.parse(readFileSync(resolve(options['--binding'])));
  await verifyBinding(binding, candidate, process.env.GITHUB_TOKEN);
  if (!candidate.manifest.production) throw new Error('Preview artifact cannot deploy to production');
  // Validate purge credentials before adapter construction or storage mutations.
  purge = cdn(config); adapter = awsAdapter(config);
  await responsePolicyGate(candidate, config);
  publicCheck = async (checked, exact) => {
    await responsePolicyGate(checked, config);
    return verifyPublic(checked, config, phase, fetch, undefined, exact);
  };
} else if (options['--driver'] === 'filesystem' && options['--storage']) {
  adapter = filesystemAdapter(resolve(options['--storage']));
} else throw new Error('Explicit aws or filesystem --storage driver required');
const report = await deliver({ artifact, config, adapter, phase, purge, publicCheck });
if (options['--report']) writeFileSync(resolve(options['--report']), json(report));
console.log(JSON.stringify({ phase, artifactSha256: report.artifactSha256, objectCount: report.objectCount, driver: options['--driver'] }));
