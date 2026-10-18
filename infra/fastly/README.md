# Stable website response policy — human-reviewed activation

New website pages load executable JavaScript and stylesheet blocks from
same-origin, content-addressed assets. `scripts/response-policy.mjs` emits a
stable policy: new code or report data changes do not add hashes to VCL.
`legacy-inline-hashes.json` is a fixed compatibility allowance for previously
reviewed website pages, reports and Pulse archives. It records its source
identities; it is not a claim about the currently deployed policy. The original
owner-supplied JSON remains unchanged as historical evidence.

## One-time operator change

After reviewing the PR and retained artifact, replace the two CSP assignments
in the service's `vcl_deliver` with the corresponding assignments in
`vcl_deliver.vcl`. They match the artifact's exported `response-policy.json`.
Validate the complete service without activation, then use the existing human
activation procedure. This repository does not activate or dispatch anything.

Keep the existing outer `Pulse-Documentation == "1"` guard, original-path
header, 200/304 checks, 404 exclusion and all other headers. The anchored
`Pulse-Documentation-Public-Path ~ {"^/demos/[^?#]+\.html\z"}` selects the demo
policy for HTML paths under `/demos/`, including nested paths; the header is
captured from `req.url.path`, so query strings do not affect selection.
Root pages retain `frame-ancestors 'none'`; demos retain `'self'`.

The policy allows scripts from `'self'`, never script `'unsafe-inline'` or
`'unsafe-eval'`. `'wasm-unsafe-eval'` remains for Pagefind search. The existing
`style-src-attr 'unsafe-inline'` remains for Starlight styling and report charts;
it does not authorize inline script execution. The web report also has a
compatible restrictive meta CSP with same-origin scripts/styles and no network
connections. Its sandbox remains `allow-scripts allow-downloads`.

## Build and compatibility contract

- Astro auto-inlining is disabled. The build extracts explicit Starlight scripts
  and styles with source-range edits, preserving classic script order, module
  semantics and inert JSON bytes. Unexpected executable inline content fails
  validation. New pages are browser-tested without any legacy hash allowance.
- Report assets are extracted before naming the report HTML. Changing its bytes
  yields a new `/demos/arc-report-<hash>.html`; existing published names are never
  overwritten. Removing an old local fixture does not delete origin objects.
- Published exact-version trees, including beta.9, keep their receipt-bound bytes
  and dependencies. The existing delivery path verifies and preserves those
  objects rather than substituting the newly built candidate snapshot. New
  first-publication snapshots keep all dependencies version-local.
- The fixed compatibility hashes retain the prior supplied policy plus the
  previously reviewed controller and Chat App viewer hashes, excluding the inert
  report JSON hash (recorded separately, never needed for execution). The retained Pulse
  archive scan introduced no additional tokens. Do not regenerate this file
  from routine website builds or remove old allowances during a presentation
  update. Any future compatibility change is a separate reviewed decision.
- Ordinary changes continue exporting `response-policy.json` and its delivery
  provenance. No changes to the upload/public-readiness separation: storage can
  verify while public freshness/CSP readiness remains pending or failed.

`vcl_recv`, `vcl_fetch` and `vcl_error` remain byte-identical to the supplied
snippets. They preserve `F_bucket`, `/pulse`, redirects, restarts and cache
behavior. `vcl_miss` remains the owner's bucket-fetch pass-through. The older
`routing.vcl` and `response-policy.vcl` templates use different markers and
must not be combined with the supplied service snippets.

Tests cover source preservation, policy identity, path boundaries, current-page
CSP, report downloads, navigation/theme/search, exact snapshots and published
receipt preservation. Repository tests do not compile Fastly VCL or establish
live freshness. Merge, activation, deployment and purge remain human-owned.
