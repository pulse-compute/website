# Supplied service snippets — blocked proposal for issue #19

**Not activation-ready.** `vcl_deliver.vcl` contains unresolved
`REVIEWED_ROOT_CSP` and `REVIEWED_DEMO_CSP` substitutions. Keep the PR draft
until retained response policies are supplied and the validation below is complete.
Passing repository CI does not make these snippets safe to activate.

Nathan supplied `vcl_recv`, `vcl_fetch`, `vcl_deliver` and `vcl_error` on
2026-10-18. These four `.vcl` files preserve that service's `F_bucket` backend,
`/pulse` storage prefix, `Pulse-Documentation` markers, redirects, restart/404
handling, cache behavior and other response headers. Only the delivery CSP
assignment changes. No credentials were present in the supplied snippets;
no redaction was needed. `vcl_miss` is intentionally omitted: the owner described
it as the existing bucket-fetch pass-through. Origin signing is not replaced.

The successful demo response uses the existing original-path header
`Pulse-Documentation-Public-Path`; a marked 404 or response other than 200/304 uses the
root policy. A conditional 304 retains the demo policy so revalidation cannot
replace the cached iframe policy with root frame-ancestors none. Other paths retain root-policy treatment. This repairs the
incompatible one-policy-for-everything assignment without changing routing.
See [issue #19](https://github.com/pulse-compute/website/issues/19) for the
request trace and browser reproduction.

`routing.vcl` and `response-policy.vcl` are older generic review templates,
not the supplied active lifecycle. Do not combine their different marker names
or paste them over these four service-specific snippets.

## Inputs still required

- `response-policy.json` from the actual retained landing and docs artifacts,
  plus any explicitly approved rollback candidates. Identify each by website
  commit, workflow run/attempt, artifact ID and candidate digest. Use retained
  bytes, not local rebuilds or PR preview policies.
- The owner's reviewed CSP header-size budget and rollback selection.

With the retained artifacts available, `scripts/cdn-plan.mjs` verifies them
and produces a bounded union of their root/demo policies. Supply one
`--artifact <directory>` per approved candidate, `--header-budget <bytes>` and
`--output <review-plan.json>`. Review the plan's source identities and directives,
then replace the two quoted placeholders with its `contentSecurityPolicy` and
`demoContentSecurityPolicy` values. Preserve script/style hashes, root
`frame-ancestors 'none'` and demo `frame-ancestors 'self'`; do not substitute
script `unsafe-inline` or `unsafe-eval`. Keep the current source-path/404/status
guards. Policy hashes must cover the version actually delivered, including a
new landing controller if the landing artifact changes.

## Validation before readiness

Run `node --test tests/fastly-snippets.test.mjs` and `npm test`. These verify
the preserved source boundary; they are not a Fastly compiler or lifecycle test.
Confirm no policy placeholders remain, validate the filled VCL in the complete
service configuration without activation, and run browser checks using the
reviewed root/demo policies. Check standalone report rendering/filtering,
iframe loading, landing controls, highlighting, conditional 304 revalidation, and the root/404 policy cases.

Merge and activation remain human-owned. After an independently authorized
activation/cache refresh, public GET/HEAD and browser evidence must establish
bytes, MIME, CSP, status and freshness. The supplied fetch cache regex's
prerelease/hashed-asset mismatch is a separate finding, deliberately preserved.

Canonical operational guidance remains in Pulse:
[WEB-05](https://github.com/pulse-compute/pulse/blob/ec17993433762b70ce1eee847533cc13d1539064/docs/internal/web05/README.md)
and [WEB-06](https://github.com/pulse-compute/pulse/blob/98dfe6234d426620669e0259c94bda49efb3b400/docs/internal/web06/README.md).
