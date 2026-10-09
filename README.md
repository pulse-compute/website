# Pulse website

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
WEB-00; importer validation is WEB-02.

## Renderer proof

WEB-01 uses Astro 7.3.8, Starlight 0.42.6 and Astro's Unified Markdown processor.
The preview contains the v5 hero, five pinned beta.7 pages at their `/latest/`
URLs, and a labeled Markdown rendering fixture. The bounded preparation script
reads a separate checkout; generated Markdown, caches and output stay ignored.

The [WEB-01 decision and reproduction procedure](https://github.com/pulse-compute/pulse/blob/10cac79d397110b86d5dbc8edd4feed0554fd284/docs/internal/web01/README.md)
remain authoritative in Pulse. To work locally with an already prepared checkout:

```bash
npm ci
PULSE_SOURCE_DIR=../pulse-beta7 npm run dev
```

Use `npm run build`, `npm run check`, `npm test`, `npm run verify:proof` and
`npm run test:browser` for the bounded proof (see the procedure for prerequisites).
This is a preview artifact: full import, landing demos, search/version UX and
deployment follow WEB-02–06. It does not contain published exact-version trees.
