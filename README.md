# Pulse website

The initial handoff uses one maintenance window, the existing bucket/CDN and
Nathan's existing backup. Downtime is accepted. Do not create another backup,
staging service, second region or preview-safety exercise for this handoff.
The [canonical maintenance-window procedure](https://github.com/pulse-compute/pulse/blob/ca069d411a5e13af056a3e9f99ae2353cf7ba7a0/docs/internal/web06/maintenance-window.md)
remains in Pulse; the current tooling differences and remaining blockers are below.

## Handoff status and remaining review

`deployment.json` deliberately remains disabled: `productionEnabled: false`,
`activeWriter: pulse-compute/pulse`, no cutover approval and no invented receipts.
`activeWriter` records the last reviewed owner; it does not assert that the old
workflow is running. Nathan reports that workflow disabled. Disabling it does
not drain an already running or queued job; confirm it is idle before activation.
Nathan has authorized enabling the website writer, but the mandatory saved-backup
identity and exact-release receipts are not available in this checkout. Keep the
configuration disabled until those real inputs can populate the maintenance-window
approval; setting the flag alone would fail the production gate. Merging the
manual-purge default below does not activate a writer or deploy anything.

To complete that authorized configuration change, provide the location of the
**existing** backup containing its object bytes, response metadata, `plan.json`
and `recovery.json`, plus the reviewed SHA-256 of `recovery.json`. If it uses a
different format, supply that existing inventory and metadata for reconciliation.
The verification must establish preservation of beta.9 and historical exact trees.
Confirm no old Pulse deployment is running or queued; the reported disabled
workflow alone does not establish this. No new backup or preview exercise is needed.

The reviewed production target is **Pulse beta.9**, tag `v1.0.0-beta.9`, commit
`fda16de1b3520c65cc62574878727e753ade850c`, recorded as `productionSource`.
Both landing and docs delivery reject other artifact source identities before
storage writes, including the old beta.7 artifact. An older retained website
commit can be replayed only if it has the same reviewed Pulse source; moving
back to a different product release requires explicit source review. The initial
saved-snapshot rollback remains separately bound to its reviewed snapshot.

The renderer's `source-lock.json` now selects this exact beta.9 release.
A bounded adapter covers beta.9's missing `release/documentation-sources.json`;
it accepts only the audited immutable SHA. The source/route baseline records
82 pages, 1,082 original content anchors, seven assets and two aliases. The
rendered moving alias also retains 41 beta.7 historical-anchor links. Eight
version links come from beta.9's released catalog; beta.5 stays absent.

The recovery plan still describes the original beta.7 snapshot. Reconcile
Nathan's existing backup's actual inventory and release receipts separately;
never relabel that snapshot or rebuild historical bytes to claim beta.9 proof.
`maintenance prepare` still rejects a backup without the reviewed production
source. Source alignment does not supply storage preservation or cutover evidence.

The remaining owner sequence is:

1. Keep the Pulse writer disabled and confirm its old runs have drained. Verify
   the existing saved snapshot with `maintenance.mjs verify`; no new capture is
   requested. If it is not the supported snapshot format, reconcile its actual
   bytes/metadata with that format before generating any approval.
2. Complete the existing-backup receipt alignment above. Use
   `maintenance.mjs prepare` with that verified existing snapshot to produce a
   proposal. Review the exact receipt hashes and single-writer record, then merge
   the separate activation configuration. Never fill these fields with examples.
3. Register the reviewed preservation receipts using `maintenance.mjs register`,
   then select a successful main-push Website checks artifact at the beta.9 source.
   Use the existing CDN routing/CSP requirements in the canonical procedure.
4. Manually dispatch Website delivery for landing and docs from that same
   artifact. With no purge token, select `purge_mode: manual`. Flush the existing
   CDN yourself, then verify each phase as described below.

The deployment workflow reads origin `https://pulsecompute.io`, public base `/`
and storage prefix `pulse` from committed configuration. Extra
`PULSE_DOCUMENTATION_ORIGIN` / `PULSE_DOCUMENTATION_BASE_PATH` environment variables
do not override these values. Normal delivery needs the existing storage bucket,
region, endpoint and two named storage secrets in `website-production`.
`FASTLY_DOCUMENTATION_SERVICE_ID` and `FASTLY_DOCUMENTATION_PURGE_TOKEN` are needed
only for automatic purge; no backup-bucket credentials are needed for the normal
retained-artifact/local-snapshot path. Do not paste credential values into issues
or PRs. The manual protected workflow remains the only production delivery entry.

## Manual purge and truthful completion

Website delivery defaults to the explicit `purge_mode: manual` choice because
this handoff has no purge token. Selecting `automatic` still requires credentials;
missing credentials, purge API errors and public verification failures remain errors. Storage
bytes and metadata are still read back and verified; all source, artifact,
immutable-collision, npm, exact-release and active-response-policy gates remain.
The report and Actions summary then say `storage: verified` and
`freshness: pending-owner-flush`, with no public verification success claimed.
A green manual-upload job alone is **not** evidence of fresh public content.

After your manual flush (or cache expiry), dispatch Website delivery again with
the **same artifact and phase**, set `verify_only: true`, and leave the recovery
digest inputs empty for the normal path. This verifies the stored objects/receipt
and public bytes, headers and routes without uploading or purging. A stale cache
or genuine error fails the check. Only successful checks report freshness verified.
Automatic failures after upload retain separate verified-storage and failed-purge
or failed-freshness evidence in the delivery report.

For an approved initial rollback using the existing saved snapshot:

```bash
node scripts/maintenance.mjs rollback --snapshot "$PULSE_SNAPSHOT_DIR" --confirm-writers-stopped true --purge-mode manual
```

Stop/drain website writes first and keep the old Pulse writer disabled. This
restores only the approved original mutable bytes and reports freshness pending.
After manually flushing, check those restored public bytes without any writes:

```bash
node scripts/maintenance.mjs verify-rollback --snapshot "$PULSE_SNAPSHOT_DIR"
```

`verify-rollback` checks the original mutable pages as well as historical routes;
`maintenance.mjs public` remains the separate historical-preservation check.
Neither verification action creates a backup or supplies deployment authority.

Website presentation and deployment for [Pulse](https://github.com/pulse-compute/pulse).
Product READMEs, documentation, generated references and operational procedures
remain authoritative in the Pulse monorepo.

## Migration contract

The [WEB-00 contract](https://github.com/pulse-compute/pulse/blob/8d43f1679529772c4387924f7bfc2e85958a00be/docs/internal/web00/README.md)
owns the source import boundary, existing routes/anchors, archive preservation,
beta.8 release-workflow reconciliation and WEB-01–07 implementation handoffs.
That link pins the WEB-00 implementation packet; its [PR is #248](https://github.com/pulse-compute/pulse/pull/248).

## Selected source

`source-lock.json` pins published `v1.0.0-beta.9` at
`fda16de1b3520c65cc62574878727e753ade850c`. Website builds use a separate,
ignored checkout and derived content. There is no editable documentation mirror.
The lock contract and production versus preview requirements are defined in
WEB-00; the WEB-02 procedure below defines importer validation.

## Source import and renderer

Astro 7.3.8 and Starlight 0.42.6 render the approved source map without an editable
Markdown mirror. The importer selects all 82 beta.9 pages and seven assets,
records Git/blob/hash provenance, resolves source-relative links, retains legacy
anchors and supports explicitly labeled unreleased previews at `/preview/`.
The released source lock is beta.9. Generated content and source caches stay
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

### Reproducing the source baseline

`tests/fixtures/beta9-baseline.json` is a canonical-source/renderer capture, not
an importer-generated expectation or a production storage receipt. The historical
`beta7-anchors.json` projects the original WEB-00 inventory for retirement checks.
Import and frontend validation read these as data and never execute Pulse code.
To audit the current baseline against a clean, trusted checkout of the exact
beta.9 SHA, without changing that checkout or installing its dependencies:

```bash
node scripts/capture-source-baseline.cjs --source /path/to/trusted/pulse-beta9 --out tests/fixtures/beta9-baseline.json --check
```

This developer-only audit executes that trusted checkout's canonical renderer
and validates its seven retained archive trees locally. It does not verify
production storage. Routine `verify:import`, `verify:proof` and `verify:docs`
default to the checked-in beta.9 baseline; `PULSE_BASELINE` can explicitly select
another audited baseline and must match the selected source. The source cache is
disposable: on an existing beta.7 setup, fetch/check out the exact beta.9 tag in
that separate cache, or supply `PULSE_SOURCE_DIR` at the locked SHA.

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
directly readable but outside navigation/search. The selected beta.9 pages and retired-page alias explain
all 41 retired beta.7 anchors through explicit historical links.

The [WEB-04 documentation UX procedure](https://github.com/pulse-compute/pulse/blob/08612cecdfecf37f075edaa29646aeb46c4497cf/docs/internal/web04/README.md)
owns baseline selection, version-catalog maintenance, retirement decisions and
validation ([companion PR #257](https://github.com/pulse-compute/pulse/pull/257)).
Run `npm run verify:docs` with the retained beta.9 baseline and
`npm run test:docs` for full search-corpus and responsive/keyboard/theme/no-JS checks.
`npm run build` clears disposable output before rendering; it never copies
historical version trees into the new artifact.

## Checks and retained delivery artifacts

WEB-05 adds credential-free frontend checks, complete artifact sealing and a
manual protected delivery workflow with independent landing/docs phases. PR
artifacts remain previews; main-push candidates bind the website commit, selected
released Pulse source, build attempt, file hashes and storage metadata. Delivery
uses retained bytes, scoped head/get/put, immutable collision checks, npm/exact
docs gates, and automatic purge/verification or explicit manual flush with
separate read-only verification. No historical tree is rebuilt.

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

