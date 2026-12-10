# 0036. Use a warm, ink, lime, and hot-pink pixel palette

- Status: Accepted
- Date: 2026-12-11
- Deciders: Christian Torrealba
- Supersedes: ADR 0035 (palette only)

## Context

The charcoal and vermilion palette in ADR 0035 moved away from the rejected green, but it missed
the user's visual reference for a more memorable game-archive identity. The selected reference,
[PAWDEX — Pixel Pet Adoption App](https://dribbble.com/shots/27424855-PAWDEX-Pixel-Pet-Adoption-App),
describes warm white, ink black, acid lime, hot pink, pixel display type, and compact, structured
cards. Its mood fits the archive while leaving room for original diagrams about retrieval.

## Decision

Use warm white and ink black as the reading surfaces, acid lime and hot pink as high-contrast
accents, and blue as the third store identifier. Apply square card geometry, pixel-like markers,
and bold mono display labels to the original game-archive diagrams. Borrow the broad colour and
layout language; do not reuse the reference's logo, illustrations, or pet graphics.

Map PostgreSQL to blue, MongoDB to hot pink, and Qdrant to acid lime. This replaces only the
palette and its store-colour mapping from ADR 0035; ADR 0034's archive and search-lab identity
remains in force.

## Consequences

- The showcase gets its retro energy from contrast, square forms, and original archive diagrams.
- Store colours remain distinct and are shared by cards, diagrams, status marks, and the favicon.
- The acid-lime accent also marks the primary action, so text stays ink-coloured on lime surfaces.
- Hand-authored SVG art continues to avoid external image assets and dependencies.
