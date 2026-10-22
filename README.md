# Pulse website

The initial handoff uses one maintenance window, the existing bucket/CDN and
Nathan's existing backup. Downtime is accepted. Do not create another backup,
staging service, second region or preview-safety exercise for this handoff.
The [canonical maintenance-window procedure](https://github.com/pulse-compute/pulse/blob/ca069d411a5e13af056a3e9f99ae2353cf7ba7a0/docs/internal/web06/maintenance-window.md)
remains in Pulse; the current tooling differences and remaining blockers are below.

## Handoff status and remaining review

`deployment.json` selects the website writer with `productionEnabled: true` and
an **owner-attested maintenance-window** approval. Nathan reports that his backup
is retained and the old Pulse deployment workflow is disabled; downtime is accepted.
The backup has not been inspected or restore-tested here. Recovery from that backup
is owner-managed, not the automated manifest-based rollback path.

The reviewed `pulse-writer-retirement.json` identifies old workflow ID `328773030`
from its historical run, not from a live disabled-state observation. Retirement
on Pulse `latest` removes source only; `main`, tags and historical refs may still
contain the writer. Each production dispatch uses that stable numeric identity
and verifies through GitHub that the old workflow remains
disabled or explicitly `deleted` and has no queued/running/waiting deployment
before any storage write. GitHub currently reports this workflow as `deleted`,
which has no usable workflow page or Disable button.
A missing workflow (including HTTP 404), identity mismatch, unknown state or
unavailable API fails closed. File deletion alone never authorizes delivery.
Keep it disabled or deleted throughout the handoff. The website workflow serializes its own
writes and never runs automatically on merge.

The reviewed source is **Pulse beta.10**, tag `v1.0.0-beta.10`, commit
`e69e4b6f1381a05bf0ee0b9b4c6385d2acefb20c`. Both phases reject other sources.
Docs delivery preserves an existing release through its original Pulse receipt or
website first-publication receipt, verifying every listed object's bytes and
immutable metadata before moving docs. When neither receipt exists, it requires
a newly checked artifact containing an exact-version snapshot, lists only that
version's storage prefix, and rejects extra keys or conflicting bytes/metadata
before any writes. Identical partial uploads can resume. It writes the exact
snapshot and a new `deployments/website-exact/v<version>.json` receipt before
moving docs, then verifies storage. It never invents a historical Pulse receipt.

The beta.10 source-pin change refreshes the native source-contract baseline,
version links and explicit retired-anchor policy. It follows successful Pulse
qualification 39734936526 and npm publication/verification 39745100958 (attempt 2).
Select the successful main-push Website checks artifact from this source-pin
change for both landing and docs delivery. Storage receipts select preservation
versus first publication; a scoped exact-prefix listing is required for the
latter. Existing legacy receipts and exact-version objects remain read-only.

The live site could not be inspected from this environment (proxy 403 and direct
DNS failure). CDN observations, even when available, cannot establish all origin
keys, response metadata or the owner's retained backup. The origin checks above
run with the existing read access during the protected dispatch.

The beta.10 importer covers 84 pages, 8 assets and 2 aliases, preserving
49 historical-anchor links and nine version links. The original beta.7 recovery
plan and empty machine-verified backup approvals remain unchanged; they are not
used by this owner-managed recovery path.

After human review and merge:

1. Keep the old Pulse workflow disabled and retain the existing owner backup.
2. Select a successful main-push Website checks artifact at the beta.10 source
   from this source-pin change, with its sealed exact snapshot.
3. Manually dispatch Website delivery for landing and docs with that same artifact
   and `purge_mode: manual`. Existing protected-environment, npm/tag, artifact,
   origin-receipt and immutable-collision checks remain. Live CSP is checked separately.
4. Flush the existing CDN yourself, then run each phase with `verify_only: true`.
   A manual upload reports freshness pending until this succeeds.

No new backup, preservation-registration step or preview-safety exercise is required
for this path. In a rollback, stop website writes and restore through Nathan's
existing backup procedure, then flush and verify; do not supply a fabricated
legacy snapshot digest to the automated rollback input.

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
missing credentials and purge API errors remain errors. Storage
bytes and metadata are still read back and verified; all source, artifact,
immutable-collision, npm and exact-release gates remain. Live CSP cannot block storage upload.
The report and Actions summary then say `storage: verified` and
`freshness: pending-owner-flush` and `readiness: pending`, with no public verification success claimed.
A green manual-upload job alone is **not** evidence of fresh public content.

After your manual flush (or cache expiry), dispatch Website delivery again with
the **same artifact and phase**, set `verify_only: true`, and leave the recovery
digest inputs empty for the normal path. This verifies the stored objects/receipt, then live CSP and public bytes, headers
and routes without uploading or purging. Landing checks `/` and its embedded
report; docs checks `/latest/` and `/latest/getting-started/`, without probing
the landing page or demo. CSP errors report the URL, directive and missing token. A stale cache
or genuine error fails the check. Only successful checks report freshness and readiness verified. A failed readiness
check retains `storage: verified` when storage read-back passed; it does not
reclassify the earlier upload as failed. Automatic-purge uploads also defer live
readiness to this separate verify-only step.
Automatic failures after upload retain separate verified-storage and failed-purge
evidence in the delivery report; verify-only failures carry separate readiness evidence.

Website presentation and deployment for [Pulse](https://github.com/pulse-compute/pulse).
Product READMEs, documentation, generated references and operational procedures
remain authoritative in the Pulse monorepo.

## Migration contract

The [WEB-00 contract](https://github.com/pulse-compute/pulse/blob/8d43f1679529772c4387924f7bfc2e85958a00be/docs/internal/web00/README.md)
owns the source import boundary, existing routes/anchors, archive preservation,
beta.8 release-workflow reconciliation and WEB-01–07 implementation handoffs.
That link pins the WEB-00 implementation packet; its [PR is #248](https://github.com/pulse-compute/pulse/pull/248).

## Selected source

`source-lock.json` pins published `v1.0.0-beta.10` at
`e69e4b6f1381a05bf0ee0b9b4c6385d2acefb20c`. Website builds use a separate,
ignored checkout and derived content. There is no editable documentation mirror.
The lock contract and production versus preview requirements are defined in
WEB-00; the WEB-02 procedure below defines importer validation.

## Source import and renderer

Astro 7.3.8 and Starlight 0.42.6 render the approved source map without an editable
Markdown mirror. The importer selects all 84 beta.10 pages and 8 assets,
records Git/blob/hash provenance, resolves source-relative links, retains legacy
anchors and supports explicitly labeled unreleased previews at `/preview/`.
The released source lock is beta.10. Generated content and source caches stay
ignored; new exact snapshots are sealed for first publication only; published trees are never replaced.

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
To audit that historical baseline against a clean, trusted checkout of the exact
beta.9 SHA, without changing that checkout or installing its dependencies:

```bash
node scripts/capture-source-baseline.cjs --source /path/to/trusted/pulse-beta9 --out tests/fixtures/beta9-baseline.json --check
```

This developer-only audit executes that trusted checkout's canonical renderer
and validates its seven retained archive trees locally. It does not verify
production storage. Routine `verify:import`, `verify:proof` and `verify:docs`
default to `tests/fixtures/beta10-release-baseline.json`, a source-only native
contract capture from the exact released beta.10 commit. `PULSE_BASELINE` can
explicitly select another audited baseline and must match the selected source.
The beta.9 fixture remains unchanged as historical evidence. Check the current
baseline without executing Pulse code:

```bash
node scripts/capture-contract-baseline.mjs --source /path/to/pulse-beta10 --lock source-lock.json --out tests/fixtures/beta10-release-baseline.json --check
```

The source cache is disposable: fetch/check out the locked beta.10 tag in a
separate cache, or supply `PULSE_SOURCE_DIR` at the locked SHA. Supply the exact
report bundle described below when building report-enabled examples.

## Full landing

WEB-03 implements the v5 landing with responsive report screenshots, an on-demand
sandboxed ARC report, a labeled Compare sample, explicit profile choices and a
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
directly readable but outside navigation/search. The selected beta.10 pages and retired-page alias explain
all 49 retired beta.7 anchors through explicit historical links.

The [WEB-04 documentation UX procedure](https://github.com/pulse-compute/pulse/blob/08612cecdfecf37f075edaa29646aeb46c4497cf/docs/internal/web04/README.md)
owns baseline selection, version-catalog maintenance, retirement decisions and
validation ([companion PR #257](https://github.com/pulse-compute/pulse/pull/257)).
Run `npm run verify:docs` with the retained beta.10 release baseline and
`npm run test:docs` for full search-corpus and responsive/keyboard/theme/no-JS checks.
`npm run build` clears disposable output before rendering. Artifact sealing creates
a version-local snapshot of the selected docs, assets and search for first publication;
it never rebuilds historical archives. Checks exercise its search and navigation under CSP.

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

Each normal landing/docs delivery or verification run exports the selected
artifact's exact `response-policy.json` beside `delivery-report.json` in the
`website-delivery-<run>-<attempt>` artifact. `response-policy-provenance.json`
records its file hash, script/style hashes, website/source commits, build,
candidate digest, phase and verify-only mode; the run summary links these facts.
Only these three files are staged into the nonhidden `website-delivery-output/`
directory for upload. Missing expected files fail a successful delivery export;
available diagnostics can still be retained after a failed delivery.
This is candidate evidence, not an applied CDN policy or a union with the other
deployed phase. Storage, public freshness and readiness remain separate results.
Legacy snapshot restoration omits this export because its restored bytes differ
from the reference website artifact. No build or policy regeneration is involved.

## Preservation and staging

The landing's Chat App demo is a display-copy revision of the supplied design
fixture. Regenerate it and its desktop/mobile previews with
`node scripts/prepare-chat-app-demo.mjs` (set `PULSE_BROWSER_EXECUTABLE` if using
a system Chromium). The original report is retained under `tests/fixtures/demo/`;
its raw capsule, metrics, identifiers, provenance and capsule hash are unchanged.
Raw JSON/provenance views intentionally retain original evidence wording. Changed
HTML/images get new content-derived URLs; delivery does not delete old published
objects. Internal `arc-report` roles remain stable.

The website build externalizes executable scripts and stylesheet blocks into
same-origin, content-addressed assets. New pages use a stable CSP without inline
hash updates; the report's inert JSON capsule remains byte-identical and its
JSON download and standalone web viewer remain available. The self-contained
source fixture stays under `tests/fixtures/demo/`; the hosted viewer now needs
its separately cached JS/CSS assets. No new HTML-download feature is introduced.

A one-time reviewed change to the two VCL policy assignments retains fixed
legacy hashes for older pages/rollback. See [the operator instructions](infra/fastly/README.md).
The `/demos/` HTML wildcard and frame-ancestor split remain unchanged. CI tests
new pages without legacy hashes, including Pagefind Wasm search. Published
exact-version objects are preserved through their existing receipts, never
rewritten to adopt this presentation. Delivery still exports the selected
policy/provenance and reports storage separately from public CSP readiness.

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

`deployment.json` enables production under the owner-attested maintenance-window
handoff described above (`productionEnabled: true`). This is distinct from the
optional machine-verified staged migration path: its approval records remain
separate, and `staging.json` remains disabled with a placeholder origin. Live
provider, credential, service and writer actions remain infrastructure-owner work.


### Source-contract baseline capture

For sources with `release/documentation-sources.json`, use the website-owned
capture. It reads immutable Git blobs through the same strict importer as the
website and processes Markdown with the website's anchor rules. It does not
load Pulse JavaScript, install Pulse dependencies, read archive trees or contact
storage. The v2 result records source commit/tree, native contract and manifest
hashes, source/asset/alias coverage, content anchors and website-tool input hashes.
It is website interpretation evidence, **not independent legacy-renderer parity**.
Retirement links are excluded from captured source anchors and checked separately.

```bash
node scripts/capture-contract-baseline.mjs --source /path/to/pulse --preview-commit <full-sha> --out /tmp/source-baseline.json
node scripts/capture-contract-baseline.mjs --source /path/to/pulse --preview-commit <full-sha> --out /tmp/source-baseline.json --check
PULSE_SOURCE_DIR=/path/to/pulse PULSE_PREVIEW_COMMIT=<full-sha> npm run build
PULSE_BASELINE=/tmp/source-baseline.json npm run verify:import
PULSE_BASELINE=/tmp/source-baseline.json npm run verify:proof
PULSE_CURRENT_BASELINE=/tmp/source-baseline.json npm run verify:docs
```

For a released source, omit `--preview-commit` and supply its reviewed
`--lock /path/to/source-lock.json`; the tag must resolve to the locked commit.
Never label `latest` released just because its manifest has a released version.
New output uses exclusive creation; `--check` compares without rewriting.
Commit reviewed baselines under a new fixture name when advancing the source pin.
`verify:docs` additionally requires the explicit `retired-anchors.json` comparison
commit and retirement decisions to be reviewed for that new source. Capture does
not approve those decisions or silently rewrite the policy.

The reviewed pre-release source `cbfb9a8bc61b8b2dd64745b416af393b46b63f47`
has a separate baseline and retirement policy. Adjacent explicit anchors retain
their legacy aliases; the last anchor names the following heading and its TOC
entry. The preview policy additionally preserves eight retired beta.7 links
from the website-maintainer and configuration references. Its original preview fixtures remain unchanged; the beta.10 source-pin change
separately adopts the same 49 retirement decisions against the released commit.

```bash
export PULSE_SOURCE_DIR=/path/to/pulse
export PULSE_PREVIEW_COMMIT=cbfb9a8bc61b8b2dd64745b416af393b46b63f47
export PULSE_BASELINE=tests/fixtures/beta10-preview-cbfb9a8-baseline.json
export PULSE_CURRENT_BASELINE="$PULSE_BASELINE"
export PULSE_RETIREMENT_POLICY=tests/fixtures/beta10-preview-cbfb9a8-retired-anchors.json
node scripts/capture-contract-baseline.mjs --source "$PULSE_SOURCE_DIR" --preview-commit "$PULSE_PREVIEW_COMMIT" --out "$PULSE_BASELINE" --check
npm run build
npm run verify:import
npm run verify:proof
npm run verify:docs
npm run test:docs
```

Set `PULSE_EXAMPLE_REPORTS` to retained reports from that exact source when
checking report tabs. The retirement-policy override must match the preview
commit and original archive identity; published builds reject it. Keep the
same policy selection for build and verification. A later source requires a
fresh baseline and reviewed retirement comparison, not a relabeled fixture.
Unset these preview variables when returning to the production source lock.

The historical capture remains pinned to clean beta.9 SHA
`fda16de1b3520c65cc62574878727e753ade850c` before executing its trusted renderer.
Its existing v1 fixture and archive evidence remain unchanged. Do not use v2
capture to overwrite v1 history or claim production preservation.

### Residual archive and signing dependencies

The audit after website #30 and Pulse #405 found these retained consumers at
[Pulse e7896b8](https://github.com/pulse-compute/pulse/tree/e7896b8217d6ea0953d2ee9d5a80a6e18706790e):

| Retained material | Exact consumer and reason |
| --- | --- |
| Seven Pulse archive trees (beta.1–4, .6–8) | `release/documentation-versions.json` binds their release manifests; `scripts/documentation-release.cjs` validates those bindings. `wasm/test/docs/assert-documentation-archives.cjs` exercises the read-only `scripts/documentation-archives.cjs` validator against their complete bytes and local links. |
| Legacy archive preparation | `scripts/release-prepare.cjs` calls `assertSnapshot` only for explicit `archive-current`; `scripts/release-pr-check.cjs` retains its legacy manifest binding. Future website-managed release history uses source metadata instead of new rendered archives. |
| Historical website baseline and recovery metadata | The pinned historical capture validates local archive trees. `recovery-plan.json` retains five original archive hashes and source identities; `scripts/recovery.mjs` authenticates captured object bytes against that plan. It does not read the current Pulse checkout's archive directories. Normal website import/build and v2 capture do not consume them. |
| Pulse origin-signing template and surrounding VCL | Human infrastructure-owned `infra/fastly/documentation/origin-signing.vcl` describes private-origin signing. Pulse routing examples reference it; Pulse source/publication checks require the retained templates. Website `infra/fastly/vcl_recv.vcl` references the existing signing stage. There is no website-owned replacement signing template; current service implementation was not inspected. |

These are compatibility and recovery dependencies, not grounds to manufacture a
new archive framework or require another backup. No archive, receipt, recovery
plan or VCL bytes are deleted in this follow-up. Retirement on Pulse `latest`
does not alter released `main`, historical runnable refs or live workflow state;
the numeric disabled-or-deleted-and-idle gate remains mandatory. This audit performs no
origin reads, deployment polling, dispatches, credential or service changes.

Sidebar visibility is website editorial policy in `scripts/docs-navigation.mjs`.
“Beta scope” and “Pulse Vision” are omitted from the menu only: their source,
direct routes, links and search eligibility remain intact. This applies to the
pinned beta.9 build and future imports without changing the Pulse source contract.
Published exact-version bytes remain governed by existing receipt preservation.

### Native optimization reference previews

Sources containing `docs/reference/native-build-optimization.md` import that
canonical page into Reference, immediately after the CLI reference. Example
links resolve within the selected source prefix. The website preserves the
canonical default-build tables; it does not own another set of byte baselines.

After capturing reports and building an explicitly pinned unreleased preview
with the example-report workflow, run:

```sh
npm run verify:optimization
PULSE_SCREENSHOTS=1 npm run test:optimization
npm run test:examples
```

These focused checks cover canonical table cells, source provenance, local
links, search, keyboard navigation, mobile layout and no-JavaScript reading.
They require a source with the reference and supplement the full import/docs
checks. Record unrelated full-site failures separately; passing these checks
does not approve a production source-lock advance or deployment.

### Example views and captured reports

Canonical example templates opt into shared Code, Qualify, Inspect, Doctor and
Report views, with Code selected first. Qualify contains the existing Request
and response section and preserves its heading, harness expectations and source
anchor. It presents those examples; it does not invoke a CLI qualification.
JavaScript enhances the views into keyboard tabs; without JavaScript every
section remains readable. Nested source anchors reveal their containing view.
Tabs scroll horizontally when space is tight. Templates without Request and
response omit Qualify; templates without captured report evidence omit Report.

Report-enabled templates require a complete, exact-source bundle. Capture is an
explicit execution of a **trusted** Pulse checkout and its installed dependencies;
it is never part of source import or an ordinary website build:

The report binding may select the README's own project or a contained child
project, such as the context MCP example's `application/`. Traversal and sibling
paths are rejected; source and bundle identity checks still bind the parent
README and selected project to the same commit.

```sh
node scripts/capture-example-reports.mjs --trusted-source \
  --source /path/to/clean/pulse --out /tmp/example-reports
PULSE_SOURCE_DIR=/path/to/clean/pulse \
PULSE_PREVIEW_COMMIT='FULL_40_CHARACTER_COMMIT' \
PULSE_EXAMPLE_REPORTS=/tmp/example-reports npm run build
```

The producer archives the exact tracked source into temporary storage, links
the trusted checkout's installed external dependencies, rebuilds workspace package
outputs, builds each documented Native profile, and verifies each HTML payload
against its JSON report. Heavy
outputs remain outside Pulse. Review this local capture before sharing: report
artifacts can contain build details. Manifest hashes establish integrity and
source identity, not authentication of an arbitrary uploaded HTML bundle.

The consumer rejects missing, mismatched or changed reports. It externalizes
viewer scripts/styles with the existing CSP transformer while preserving the
inert report data. A first-use generated package cache may invalidate the first
build snapshot; one retry is allowed only for that stale-input result, and both
attempts are recorded. Viewers load only on request and offer a full-page link plus
provenance. Content-addressed `/demos/examples/` HTML and `/_astro/` dependencies
use existing immutable artifact rules. Existing `/demos/` framing policy covers
these viewers; no VCL or live policy change is required.

The production source lock now selects released beta.10. Website checks run a
separate, explicit report-capture job bound to that reviewed full SHA and tag,
using its pinned pnpm toolchain with dependency lifecycle scripts disabled. The
rendering job consumes the same-run retained bundle; ordinary imports and builds
still never execute Pulse. A future source-pin change must separately update
that execution authorization. Old sources
without templates require no bundle. Exact published bytes are never restyled.
