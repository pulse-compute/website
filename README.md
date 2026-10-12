# Pulse website

For the initial migration, use the approved [maintenance-window checklist](https://github.com/pulse-compute/pulse/blob/ca069d411a5e13af056a3e9f99ae2353cf7ba7a0/docs/internal/web06/maintenance-window.md).
It uses the existing bucket/CDN and a verified downloaded snapshot. Downtime is
accepted; no staging service, second region or backup bucket is required.
`scripts/maintenance.mjs` provides local capture, verification, activation-config
preparation, additive receipt registration and snapshot rollback. Normal delivery
still uses the protected Website delivery workflow. The original staged recovery
workflows remain optional. Production stays disabled until the operator merges
the configuration generated from the real backup.

Website presentation and deployment for [Pulse](https://github.com/pulse-compute/pulse).
Product READMEs, documentation, generated references and operational procedures
remain authoritative in the Pulse monorepo.

## Migration contract

The [WEB-00 contract](https://github.com/pulse-compute/pulse/blob/8d43f1679529772c4387924f7bfc2e85958a00be/docs/internal/web00/README.md)
owns the source import boundary, existing routes/anchors, archive preservation,
beta.8 release-workflow reconciliation and WEB-01–07 implementation handoffs.
That link pins the WEB-00 implementation packet; its [PR is #248](https://github.com/pulse-compute/pulse/pull/248).

## Selected source

`source-lock.json` pins published `v1.0.0-beta.7` at
`be650c7a98ce7f0602c737d9ea6c08e2a8fcc0eb`. Website builds use a separate,
ignored checkout and derived content. There is no editable documentation mirror.
The lock contract and production versus preview requirements are defined in
WEB-00; the WEB-02 procedure below defines importer validation.

## Source import and renderer

Astro 7.3.8 and Starlight 0.42.6 render the approved source map without an editable
Markdown mirror. WEB-02 imports all 83 published beta.7 pages and seven assets,
records Git/blob/hash provenance, resolves source-relative links, retains legacy
anchors and supports explicitly labeled unreleased previews at `/preview/`.
The released source lock remains beta.7. Generated content and source caches stay
ignored; no published exact-version tree is rebuilt.

The [WEB-02 source import procedure and evidence](https://github.com/pulse-compute/pulse/blob/12b6f70dc6dbbbdb1dfd2b7503716d7d98b1c66c/docs/internal/web02/README.md)
remain authoritative in Pulse ([companion PR #255](https://github.com/pulse-compute/pulse/pull/255)).
The [WEB-01 framework decision](https://github.com/pulse-compute/pulse/blob/10cac79d397110b86d5dbc8edd4feed0554fd284/docs/internal/web01/README.md)
records the initial rendering proof. To start with a separate pinned source cache:

```bash
npm ci
npm run source:fetch
npm run dev
```

Alternatively set `PULSE_SOURCE_DIR` to a clean checkout at the locked full SHA.
Run `npm run build`, `npm run check`, `npm test`, `npm run verify:import`,
`npm run verify:proof` and `npm run test:browser`; see the canonical procedure
for baseline comparison, browser prerequisites and native-contract preview mode.
## Full landing

WEB-03 implements the v5 landing with responsive report screenshots, an on-demand
sandboxed ARC report, a labeled Compare concept, explicit profile choices and a
release-bound CLI command. The handler comes from the selected Hello JSON source;
ARC/Compare figures remain illustrative. Screenshots and report assets have
content-derived filenames and provenance metadata; the page embeds no large
base64 payload.

The [WEB-03 landing procedure](https://github.com/pulse-compute/pulse/blob/1238a32f5141cf9c3632d13e68047837e4750f49/docs/internal/web03/README.md)
remains authoritative in Pulse ([companion PR #256](https://github.com/pulse-compute/pulse/pull/256)).
Use `npm run verify:landing` and `npm run test:landing` for its artifact and
mobile/keyboard/modal/no-JS checks, alongside the source/docs checks above.

## Documentation UX

WEB-04 classifies every public page into seven navigation sections, enables static
Pagefind search, retains native mobile navigation and light/dark/automatic themes,
and adds source/version labels with exact-release links. Maintainer pages stay
directly readable but outside navigation/search. Current-source previews explain
all 39 retired beta.7 anchors through explicit historical links.

The [WEB-04 documentation UX procedure](https://github.com/pulse-compute/pulse/blob/08612cecdfecf37f075edaa29646aeb46c4497cf/docs/internal/web04/README.md)
owns baseline selection, version-catalog maintenance, retirement decisions and
validation ([companion PR #257](https://github.com/pulse-compute/pulse/pull/257)).
Run `npm run verify:docs` with its canonical baseline inputs and
`npm run test:docs` for full search-corpus and responsive/keyboard/theme/no-JS checks.
`npm run build` clears disposable output before rendering; it never copies
historical version trees into the new artifact.

## Checks and retained delivery artifacts

WEB-05 adds credential-free frontend checks, complete artifact sealing and a
manual protected delivery workflow with independent landing/docs phases. PR
artifacts remain previews; main-push candidates bind the website commit, selected
released Pulse source, build attempt, file hashes and storage metadata. Delivery
uses retained bytes, scoped head/get/put, immutable collision checks, npm/exact
docs gates, CDN purge and public verification. No historical tree is rebuilt.

The [WEB-05 operating procedure](https://github.com/pulse-compute/pulse/blob/ec17993433762b70ce1eee847533cc13d1539064/docs/internal/web05/README.md)
owns environment handoff, CSP review, retry, rollback and WEB-06 preservation
requirements ([companion PR #259](https://github.com/pulse-compute/pulse/pull/259)).
Run `npm run artifact:seal` from a clean committed checkout after the full checks,
then `npm run artifact:verify`. The canonical procedure covers filesystem
simulation and the distinction between preview and production candidates.

## Preservation and staging

WEB-06 adds scoped published-storage capture, independent durable backups,
externally authenticated restore, isolated staging/rollback rehearsal, additive
exact preservation receipts and a fail-closed reviewed writer handoff. Retained
website candidates can be recovered after GitHub artifact expiry; initial
migration rollback replays original mutable bytes while preserving exact trees.

The [WEB-06 operating procedure](https://github.com/pulse-compute/pulse/blob/98dfe6234d426620669e0259c94bda49efb3b400/docs/internal/web06/README.md)
owns provider setup, public staging/browser checks, CSP/cache/routing review,
consumer compatibility, evidence records and single-writer activation
([companion PR #261](https://github.com/pulse-compute/pulse/pull/261)).
`cutover-template.json` is an unapproved record shape. The executable tools and
review-only Fastly templates live here; operational documentation stays in Pulse.

`deployment.json` keeps production disabled and approvals empty. `staging.json`
is also disabled with a placeholder origin. Actual provider capture, public
restore/staging, credential/service configuration and writer activation require
the infrastructure owner's separately reviewed rollout evidence.

