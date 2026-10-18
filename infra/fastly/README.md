# Supplied service snippets — draft proposal for issue #19

**Not activation-ready for current main.** The delivery CSP now uses Nathan's
previously supplied JSON, not invented hashes or placeholders. The remaining
known gap is the landing controller introduced by PR22; passing repository CI
is not activation approval.

Nathan supplied the four lifecycle snippets on 2026-10-18. The `.vcl` files
preserve `F_bucket`, `/pulse`, `Pulse-Documentation` markers, redirects,
restart/404 handling, cache behavior and other response headers. Only delivery
CSP selection changes. No credentials were present and no redaction was needed.
`vcl_miss` is intentionally omitted as the owner's bucket-fetch pass-through;
origin signing is not replaced.

HTML paths under `/demos/`, including nested paths, select the demo policy using
`Pulse-Documentation-Public-Path ~ {"^/demos/[^?#]+\.html\z"}` inside the
existing `Pulse-Documentation == "1"` guard. The header is captured from
`req.url.path` before origin rewriting, so query strings do not affect selection.
The match is case-sensitive and anchored: other directories, non-HTML assets,
and suffixes such as `.html.js` do not match. This wildcard changes policy
selection only; script/style hash allowlists remain unchanged. A marked 404 or response other than
200/304 uses the root policy. Conditional 304 retains the demo policy so
revalidation cannot replace cached iframe permissions with root
`frame-ancestors 'none'`. See [issue #19](https://github.com/pulse-compute/website/issues/19)
for the request trace and reproduction.

`routing.vcl` and `response-policy.vcl` are older generic review templates,
not this supplied lifecycle. Do not combine their different markers with these
four service-specific snippets.

## Recovered policy and exact coverage gap

`response-policy.owner-2026-10-18.json` preserves the complete JSON Nathan pasted
at 15:39 UTC on 2026-10-18, recovered from the conversation. It contains 15 script
hashes and two style hashes. The delivery assignments use those exact values.
The JSON itself has no artifact identity metadata; do not assign it a guessed
production digest.

The policy covers the historical report scripts/styles and the earlier landing
controller hash `OT9C0F92uncTbJ6lsi1na+W2/Wj4Nn5G1Bsb+TgJ8QE=`. It matches the
locally retained policy for the source tree merged as
`020511a0c7795c998f0cb10fae211777aeed26dd`. Owner delivery run `39152615926`
selected that commit's artifact `12145772044` from checks `39152346173`; no
newer landing delivery was visible when this proposal was prepared.

PR22 added the tab-enhancement marker to the inline controller. Its local
artifact has hash `gh0kswforrwGLTpvae+WRB2Z+DFONEK0OonMF8aoqLQ=`, absent from
the supplied JSON. PR22 is now main commit
`39ba7ae4f1c238262e139710183bd0baaa09f90f`, with successful checks run
`39154830788`. The new hash is **diagnostic local evidence only**: it has not
been added to the owner-supplied policy or represented as production evidence.
There is no need to resend the old JSON. PR25 also changes the report script
bytes; its retained artifact policy must cover that new viewer hash. The
directory wildcard does not resolve either allowlist gap.

To finish, supply/access the retained `response-policy.json` from that newer
main build (or the exact subsequent landing candidate being selected), with its
run/attempt, artifact ID and digest. Retain the already supplied older policy
when checking rollback coverage; do not replace it with a local rebuild. Confirm
the approved rollback selection and CSP header-size budget. The existing
`scripts/cdn-plan.mjs` verifies retained artifacts and combines their root/demo
policies with one `--artifact <directory>` per candidate,
`--header-budget <bytes>` and `--output <review-plan.json>`.

## Validation before readiness

Run `node --test tests/fastly-snippets.test.mjs` and `npm test`. These check
source preservation, exact supplied policy use and immutable demo hash coverage;
they do not compile or execute VCL. After reviewing the retained policy union,
update the two delivery assignments and their policy source together. Preserve
hash allowlists and the root/demo frame-ancestors split; do not add script
unsafe-inline or unsafe-eval.

Validate the filled VCL in the complete service without activation and exercise
root/demo/404/304 policy selection, standalone filtering, iframe loading,
landing controls and highlighting under the reviewed policy. Merge and activation
remain human-owned. Public GET/HEAD/browser checks after an independently
authorized activation/cache refresh must establish actual freshness and CSP.
The fetch cache regex's prerelease/hashed-asset mismatch remains a separate,
unchanged finding.

Canonical operational guidance remains in Pulse:
[WEB-05](https://github.com/pulse-compute/pulse/blob/ec17993433762b70ce1eee847533cc13d1539064/docs/internal/web05/README.md)
and [WEB-06](https://github.com/pulse-compute/pulse/blob/98dfe6234d426620669e0259c94bda49efb3b400/docs/internal/web06/README.md).
