# Vendored third-party libraries

These are pinned, self-contained ESM builds committed to the repo on purpose,
**not** fetched from a CDN at runtime. Vendoring eliminates the supply-chain /
runtime code-injection risk of `import()`-ing executable JS from a third party
(a dynamic `import()` cannot carry an SRI `integrity` hash the way the p5.js
`<script>` tag in `index.html` does). Committing + reviewing the file is the
SRI-equivalent guarantee, and it also lets GIF/ZIP export work offline.

| File | Package | Version | Source | SHA-256 |
|------|---------|---------|--------|---------|
| `gifenc.js` | [gifenc](https://www.npmjs.com/package/gifenc) | 1.0.3 | `cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm` (orig `dist/gifenc.esm.js`) | `fd8fce0baaa3c69d1194b0bf07ecb3f196b1708e9ef5a429bfe6b51717460fd0` |
| `fflate.js` | [fflate](https://www.npmjs.com/package/fflate) | 0.8.2 | `cdn.jsdelivr.net/npm/fflate@0.8.2/+esm` (orig `esm/browser.js`) | `50daf01c8e6bbda6ffba145ef2a235ea2961a3195eeeec2291fcf2af8cd2f172` |

Both bundles are dependency-free and contain no further network imports
(verified: the only `https://`/`/npm/` strings are in the jsDelivr header
comment).

## Updating a library

1. Download the new pinned version, e.g.:
   `curl -sL "https://cdn.jsdelivr.net/npm/gifenc@<version>/+esm" -o vendor/gifenc.js`
2. Inspect the diff and confirm there are no external `import ... from` statements
   (`grep -nE "import[^;{]*from" vendor/gifenc.js` should show none).
3. Recompute and update the SHA-256 above (`sha256sum vendor/gifenc.js`).
4. Commit, noting the version bump in the message.
