// Website presentation facts from the already validated immutable Pulse inputs.
// No compiler, package install, source execution or invented product API.
export function landingData({ receipt, manifest, pages, lock }) {
  const packageNamed = (name) => {
    const pkg = manifest.packages?.find((entry) => entry.name === name);
    if (!pkg || pkg.version !== manifest.releaseVersion) throw new Error(`Missing released landing package: ${name}`);
    return pkg;
  };
  const cli = packageNamed('@pulse-compute/cli');
  const app = packageNamed('@pulse-compute/pulse');
  if (cli.role !== 'public-cli' || !cli.entryPoints.includes('pulse binary') || !app.entryPoints.includes(app.name)) throw new Error('Landing requires the canonical application and CLI entry points');
  const targets = ['fastly', 'node'].map((id) => {
    const target = manifest.runtimeTargets?.find((entry) => entry.id === id);
    if (!target || !target.mode.startsWith('execute')) throw new Error(`Missing executable landing target: ${id}`);
    return { id, label: target.label, summary: target.summary };
  });
  const example = pages.find((page) => page.source === 'examples/01-hello-json/README.md');
  const marker = '<!-- pulse-doc-source: examples/01-hello-json/src/index.ts -->';
  const handler = example?.markdown.slice(example.markdown.indexOf(marker) + marker.length).match(/^\s*```ts\n([\s\S]*?)\n```/);
  if (!example || !example.markdown.includes(marker) || !handler) throw new Error('Missing canonical Hello JSON handler block');
  if (!pages.some((page) => page.source === 'examples/12-pulse-context-mcp/README.md')) throw new Error('Missing selected-release MCP example');
  return {
    publishedQuickstart: `https://pulsecompute.io/${lock.tag}/getting-started/`,
    sourceCommit: receipt.commit, mode: receipt.mode, prefix: receipt.prefix, license: manifest.license,
    versionLabel: receipt.mode === 'published' ? manifest.releaseVersion : 'Unreleased preview',
    installCommand: receipt.mode === 'published' ? `npm install -g ${cli.name}@${cli.version}` : null,
    targets, example: { source: example.source, sha256: example.sha256, code: handler[1] },
  };
}
