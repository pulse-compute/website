# Pulse website maintainer instructions

This repository owns website presentation, rendering, previews and deployment
tooling. Product documentation, READMEs, canonical references and operational
runbooks remain in `pulse-compute/pulse`; link to their owners from this README.
Read the WEB-00 contract linked in README before migration implementation.

- Honor the human-requested WEB ticket scope and prepare reviewable PRs.
- Read `source-lock.json` as the selected product source. Validate commit, tag
  and manifest identity before describing content as a released version.
- Keep imported content disposable and ignored; edit canonical docs in Pulse.
- Preserve exact-version routes and archived bytes/assets. Do not overwrite
  published same-version content with a new theme or silently redirect it.
- Derive package/target/version claims from the selected release. Keep concepts
  and synthetic fixtures labeled until replaced with measured evidence.
- Keep deploy credentials out of frontend builds and PR previews.
- Production merge, deployment, credential/environment/CDN changes and channel
  promotion require explicit human direction; implementation is not deployment.
- Do not introduce a CMS, runtime backend, product API change or cross-repo
  automation as part of these migration tickets.

WEB-00 has no frontend dependencies or build pipeline. Validate its JSON locks
and links. WEB-01 introduces the smallest rendering proof; later tickets own
content import, frontend checks and protected deployment separately.
