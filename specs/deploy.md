# Deploy contract

The site at `https://michael.wegener.engineering/projects/last-v8/poc/` embeds a
synced copy of this repo. This file is the canonical statement the sync may rely on.

| Fact | Value |
|---|---|
| Web entry | `public/index.html`; `scripts/serve.mjs` maps `/` to it with the repo root as web root |
| Modules | `src/**` ES modules, no build step, no bundler |
| Vendor | `three` (`^0.187.0`) is the only dependency, served by the import map in `public/index.html` from `/node_modules/three/build/three.module.js` |
| Provenance | the site sync pins a commit sha of this repo plus vendor hashes; the release anchor is the annotated `v8.0.0` tag cut on the protected `v8` head, and `v1.0.0` is the superseded first-release anchor |
| Site copy | the live poc page embeds `/projects/last-v8/app/index.html`, a synced copy of `public/index.html`, `src/**` and a vendored `three-0.187.0`, with provenance written to that copy's `SYNCINFO` file |

Rule: a change to the served layout (entry path, module roots, dependency list)
must update this file in the same PR. Breaking the layout without a note here
breaks the published demo.
