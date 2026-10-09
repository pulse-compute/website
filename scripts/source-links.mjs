import path from 'node:path';
export function createLinkResolver(receipt) {
  const prefix = `/${receipt.prefix}/`;
  const sources = new Map([...receipt.pages, ...receipt.assets].map((entry) => [entry.source, prefix + entry.route]));
  for (const [from, to] of Object.entries(receipt.sourceAliases)) sources.set(from, sources.get(to));
  const routes = new Set([...receipt.pages, ...receipt.assets].map((entry) => entry.route).concat(Object.keys(receipt.routeAliases)));
  const repository = `https://github.com/${receipt.repository}/blob/${receipt.commit}/`;
  return (url, source) => {
    if (/^(?:javascript|vbscript):/i.test(url)) throw new Error('Executable documentation URL rejected');
    if (!source || url.startsWith('#') || /^(?:mailto:|tel:|data:)/i.test(url)) return url;
    if (/^https?:\/\//i.test(url) || url.startsWith('/latest/')) {
      const target = new URL(url, 'https://pulsecompute.io');
      if (target.origin !== 'https://pulsecompute.io') return url;
      // Exact-version URLs retain their archive identity; WEB-06 owns archives.
      if (!target.pathname.startsWith('/latest/')) return url;
      const route = target.pathname.slice('/latest/'.length);
      return routes.has(route) ? prefix + route + target.search + target.hash : url;
    }
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/)/i.test(url)) return url;
    const [, rawPath, suffix] = /^([^?#]*)(.*)$/.exec(url);
    const decoded = decodeURIComponent(rawPath);
    if (decoded.includes('\\') || decoded.includes('\0')) throw new Error(`Unsafe source link: ${url}`);
    const target = decoded ? path.posix.normalize(path.posix.join(path.posix.dirname(source), decoded)) : source;
    if (target === '..' || target.startsWith('../') || target.startsWith('/')) throw new Error(`Link escapes source checkout: ${url}`);
    return (sources.get(target) || repository + target.split('/').map(encodeURIComponent).join('/')) + suffix;
  };
}
