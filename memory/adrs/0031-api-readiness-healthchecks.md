# 0031. API readiness healthchecks order the compose stack

- Status: Accepted
- Date: 2026-12-06
- Deciders: Christian Torrealba
- Supersedes: —

## Context

The three stores already have healthchecks, and each API waits for its store with
`condition: service_healthy`. The showcase only had a plain `depends_on` list, so compose started
it as soon as the API containers were created. On a first boot the API embeds 2,258 chunks for
about 26 seconds before it calls `app.listen`, so the first page load could reach an API that was
not listening yet and fall back to `RECORDED`.

`GET /health` is a genuine readiness signal: `index.ts` runs `store.init()` and the seed before
`app.listen`, so a 200 means the process has a store, an embedder, and a populated collection.

## Decision

- Give every API service a healthcheck that calls its own `GET /health` on `$PORT` with Node's
  built-in `fetch`. The `api` image is `node:26-slim`, so no `curl` or `wget` dependency is
  needed.
- Wait 90 seconds before counting failures, then probe every 5 seconds with a 3-second timeout and
  10 retries. The start period covers the first seed; later boots are healthy within seconds.
- Make `showcase` depend on the three APIs with `condition: service_healthy`.
- Keep `/health` as liveness plus configuration. It does not ping the store on every request.

Rejected alternatives:

- **A plain `depends_on` list.** Starts the showcase before the APIs can answer.
- **A shell `sleep` or a wait script.** Guesses at seed time and adds a script to maintain.
- **A store ping inside `/health`.** Changes the HTTP contract and the OpenAPI schema for a
  condition the boot order already guarantees; a store that fails after boot still shows up in
  the per-request errors.

## Consequences

- `pnpm stack:up` and `docker compose up --wait` now block until the three APIs can serve
  searches; the first boot takes as long as the seed, by design.
- A crashed or misconfigured API keeps the showcase from starting, which is the correct failure:
  the page would otherwise show three stale sample cards.
- A store that becomes unavailable after boot is not reflected in `/health`; search and answer
  requests surface the error and the showcase marks that card offline.
- `pnpm dev:postgres|mongo|qdrant` does not use the compose API services, so it is unchanged.
