# COSMOS Core — Unified Lifecycle

## Mission
Provide one governed orchestration lifecycle for COSMOS SaaS. The lifecycle coordinates discovery, architecture, build, load, validation, release, operations, and lifecycle maintenance as phases of one campaign—not as separate engines or projects.

## Governance
- WARP GATE remains the sole authorization authority for consequential actions.
- PRIMA coordinates the build and preserves governance; it does not replace WARP GATE.
- AXIOM 6 — NEVER DUPLICATE: prescan before adding capabilities; reuse exact matches, adapt close matches, add only when no fit exists.
- Evidence before advancement. A phase cannot pass without evidence mapped to each required exit criterion.
- Scope is frozen per campaign. Out-of-scope requests are deferred, not branched into parallel work.
- Blockers stop dependent work. Remediation must be minimal, in-scope, regression-tested, and evidenced.
- Built, loaded, verified, approved, and active are distinct states.
- No production deployment or protected operation without explicit WARP GATE authorization.

## Unified lifecycle
1. Discovery — requirements, repository prescan, scope snapshot.
2. Architecture — ownership, dependencies, AXIOM inheritance.
3. Build — implementation within the approved scope.
4. Load — registration, configuration, dependency resolution, initialization.
5. Validation — integration, regression, security and acceptance checks.
6. Release — release package and authorization-gated deployment.
7. Operations — runtime health, monitoring and recovery.
8. Lifecycle — upgrades, rollback, maintenance and retirement.

A single campaign record owns the scope snapshot, phase state, dependencies, evidence, blockers, checkpoints, regression results, authorization references, and final qualification decision.

## Initial delivery boundary
This repository is the target for the unified lifecycle core. Existing COSMOS repositories remain authoritative for their current capabilities and must be inspected and reused where applicable; this repository must not clone or replace them. UI boards and commercialization features are deferred until the lifecycle foundation is implemented and verified.

## Engine registry integration

- `src/registry/engines.json` is the canonical metadata inventory.
- `src/registry/engine-registry.ts` validates registry structure, unique identities, maturity values and dependency graphs.
- Campaigns record registered engine metadata through `registerCampaignEngine`.
- Registration is metadata-only. It does not execute engines, mark capabilities as implemented, or authorize consequential actions.
- Dependencies must be registered before dependent engines.
- WARP GATE remains the authorization authority; registry membership cannot grant permission.

## Current status
The canonical registry and campaign-level metadata registration are implemented on the feature branch. Automated typecheck and regression results remain pending. The implementation is not qualified. Do not interpret this README, registry membership, or a successful commit as a Green Card, deployment approval, or production readiness.
