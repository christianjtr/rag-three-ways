# 0034. Give the showcase a game archive and search lab identity

- Status: Accepted
- Date: 2026-12-11
- Deciders: Christian Torrealba
- Supersedes: ADR 0028 (visual direction only)

## Context

The showcase already has original illustrations, but its first screen still reads like a generic
technical landing page: an oversized monospace slogan, a familiar beige gradient, and the main
diagram below the fold at common tablet widths. The project has a more specific story to draw on:
one fixed collection of video game articles, explored as an archive while three retrieval engines
are compared as a small search lab. The existing lesson order, local live comparison, recorded
fallback, reduced-motion behaviour, English copy, and static vanilla stack remain useful.

## Decision

Present the showcase as a **game archive crossed with a search lab**. Use an editorial catalog
language with strong ink, warm archive paper, a vivid signal colour, accession-style labels, and
original diagrams that make the shared corpus and the three engine-specific retrieval paths visible
immediately. Keep the existing six-chapter tour and its behavior; supersede ADR 0028 only for its
visual direction.

Rejected alternatives:

- **Keep the current illustrated-paper treatment and only tune spacing.** This would leave the
  generic first-screen composition and would not connect the interface to the game's archive.
- **Return to a full arcade/pixel interface.** This would restore atmosphere at the cost of the
  clear reading surface established by ADR 0028.

## Consequences

- The opening screen can identify the project through its corpus and comparison instead of generic
  RAG language.
- Hand-authored HTML, CSS, and SVG remain the visual system; no asset service, framework, or
  dependency is added.
- Store colours continue to identify each engine, while catalog labels and diagram annotations
  need to stay consistent with the documented retrieval flow.
- The visual language needs manual review at desktop, tablet, and phone widths alongside the
  existing reduced-motion and hosted sample-only modes.
