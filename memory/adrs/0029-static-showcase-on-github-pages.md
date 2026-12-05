# 0029. Static showcase on GitHub Pages, live comparison locally

- Status: Accepted
- Date: 2026-12-05
- Deciders: Christian Torrealba
- Supersedes: —

## Context

The showcase is the entry point of the portfolio, but until now it only ran locally. A visitor
had to install Node, pnpm, Docker, and download the ONNX model before seeing anything. The page
already ships committed sample results for every store, so a useful preview does not need a
backend at all.

GitHub Pages serves over HTTPS. A page there cannot call the local APIs at
`http://localhost:3001-3003`: the browser blocks it as mixed content, and Local Network Access
adds a permission prompt on top. Pointing the hosted page at a hosted backend would change the
project's shape and cost, and it would no longer be the same local comparison.

The live 3/3 comparison needs the three stores, the three API processes, the 87 MB ONNX model,
and the corpus seed. None of that fits in a static site.

## Decision

- **Pages hosts the same static build, in sample-only mode.** The committed `RECORDED` results
  are the content; the page does not attempt to call any API.
- **Live mode is gated to local HTTP.** `canUseLiveApis` returns true only for `http:` pages on
  `localhost`, `127.0.0.1`, or `[::1]`. Everywhere else the query form and presets are hidden, a
  "Hosted preview" note points at `http://localhost:8080`, and the cards keep the recorded data.
- **The live comparison stays the local Docker stack.** `pnpm stack:up` runs the seven services;
  `pnpm dev:postgres|mongo|qdrant` runs one store, one API, and the showcase for development.
- **Assets use relative paths** (`./styles.css`, `./main.js`) so the build works under the
  `/rag-three-ways/` project subpath.
- **A dedicated Pages workflow** builds `@rag/showcase` on every push to `main` and deploys
  `apps/showcase/dist` with `configure-pages`, `upload-pages-artifact`, and `deploy-pages`.
  Enabling Pages once with Source: GitHub Actions is a manual repository setting.

Rejected alternatives:

- **ONNX/WASM embedder in the browser.** The 87 MB model plus the transformers runtime would be
  downloaded and run on every visit, and the page would still have no stores to compare.
- **Hosted backend.** Adds hosting cost, CORS, secrets, and an always-on database for a local
  portfolio demo; the three-engine comparison is the point, not the hosting.
- **HTTPS tunnel or local certificate.** Exposes the local stack, needs certificate management,
  and still depends on the visitor running Docker.

## Consequences

- The portfolio link works with no install, and the same code serves both modes; there is no
  second implementation to maintain.
- The hosted copy cannot demonstrate live retrieval, latency, or store failures. The note and the
  requirements card make that limit explicit and route the visitor to the local stack.
- `RECORDED` must be refreshed when the corpus or the sample query changes, or the hosted preview
  will show stale results.
- Two modes need manual QA: a local `http:` build and the HTTPS Pages build. The asset-path and
  `canUseLiveApis` rules are covered by unit tests.
- The Pages workflow is only verified after a push to `main`; a repository admin must select
  GitHub Actions as the Pages source once.
