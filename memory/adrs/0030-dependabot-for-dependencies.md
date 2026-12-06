# 0030. Dependabot keeps npm, Docker, and Actions current

- Status: Accepted
- Date: 2026-12-06
- Deciders: Christian Torrealba
- Supersedes: —

## Context

Versions are pinned on purpose: Node 26, pnpm 12.25.1, the three store images, and the GitHub
Actions used by CI. Pinned versions are reproducible, but they go stale silently. Security
advisories and new store releases are easy to miss, and auditing five ecosystems by hand is the
first task that gets postponed.

Dependabot is native to GitHub and needs no CI job of its own. Its pull requests run the existing
`checks`, `contract`, and `image` jobs, so the contract suite remains the gate for store updates.

## Decision

- Add `.github/dependabot.yml` with weekly checks for:
  - `npm` at `/`, covering the workspace manifests and `pnpm-lock.yaml`
  - `docker` at `/`, covering the Dockerfile and compose images
  - `github-actions` at `/`, covering the workflow action versions
- Cap npm at five open pull requests at once.
- Let the existing CI jobs gate every update; no auto-merge.
- Treat store image majors (PostgreSQL, MongoDB Atlas Local, Qdrant) as decisions that may need
  their own ADR, not as routine bumps.

Rejected alternatives:

- **Renovate.** More configurable, but another app and another permission for a
  single-maintainer repository.
- **No automation.** Leaves stale pins and missed security fixes.
- **Auto-merge.** The contract suite is the real gate, but runtime and image majors deserve a
  human read before they land.

## Consequences

- Dependency pull requests arrive weekly and compete with feature work; the cap and weekly cadence
  keep the noise bounded.
- A failing `contract` job on a store image bump is the signal the suite exists for: the new image
  changed behavior.
- Dependabot does not update the pnpm version in `packageManager` or the Node version in
  `.nvmrc`; those stay manual.
- Security updates are separate from version updates and are not limited by the weekly schedule.
