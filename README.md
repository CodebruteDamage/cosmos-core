# COSMOS Core — Unified Lifecycle and Governance Foundation

## Mission
Provide one governed orchestration lifecycle for COSMOS SaaS. The lifecycle coordinates discovery, architecture, build, load, validation, release, operations, and lifecycle maintenance as phases of one campaign—not as separate engines or projects.

## Governance
- WARP GATE remains the sole authorization authority. This repository contains a fail-closed integration boundary only; it does not create a competing policy authority.
- PRIMA coordinates the build and preserves governance; it does not replace WARP GATE.
- AXIOM 6 — NEVER DUPLICATE: prescan before adding capabilities; reuse exact matches, adapt close matches, add only when no fit exists.
- Evidence before advancement. A phase cannot pass without evidence mapped to each required exit criterion.
- Scope is frozen per campaign. Out-of-scope requests are deferred, not branched into parallel work.
- Blockers stop dependent work. Remediation must be minimal, in-scope, regression-tested, and evidenced.
- Built, loaded, verified, approved, and active are distinct states.
- No production deployment or protected operation without explicit WARP GATE authorization.
- Missing, expired, mismatched, or unavailable WARP GATE decisions deny authorization.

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

## WARP GATE integration status
The repository prescan did not locate an authoritative WARP GATE service or implementation. The code therefore defines a typed integration boundary and fail-closed decision checks only. It does not generate authorization grants, authenticate authority responses, or replace the external WARP GATE. A production adapter must be connected and independently verified before protected operations can be enabled.

## Universal conditional blueprint qualification
All blueprints use the same canonical Green Card evaluator through a blueprint policy adapter. Each blueprint declares its own qualification mode and acceptance criteria: `REQUIRED` always evaluates, `CONDITIONAL` evaluates only when its explicit condition is met, and `NOT_REQUIRED` returns `NOT_APPLICABLE`. Unknown or missing conditions do not activate conditional qualification. Once active, missing evidence returns `AMBER`, a mandatory failure or critical governance failure returns `RED`, and `GREEN` requires every mandatory criterion to pass with verified implementation evidence. This policy adapter does not create a second evaluator, task registry, or lifecycle.

## Autonomous lifecycle loop
The lifecycle loop controller executes the current phase through an injected executor, retries within a configured finite bound, records verified criterion-mapped evidence, checkpoints state, and advances only through the existing lifecycle gate. It stops when a blocker is raised or retry attempts are exhausted. It does not auto-resolve blockers, approve protected actions, or deploy; those remain under external authorization and evidence controls.

## Governance decision pipeline
The current code includes a deterministic policy evaluator, an identity-verification contract, a decision orchestrator, and an audit-store/digest contract. The orchestrator obtains the subject only from the verifier and records policy outcomes before returning them; audit failure prevents a decision from being returned. Runtime policy and claim shapes are checked and malformed policy is denied.

These are contracts and orchestration logic, not a completed trust infrastructure. No production JOSE/JWT verifier, trusted issuer/JWKS configuration, persistent audit adapter, cryptographic digest adapter, authenticated WARP GATE transport, or protected-operation enforcement middleware is connected. Test doubles verify control flow only; they do not prove cryptographic identity or durable tamper resistance.

## Initial delivery boundary
This repository is the target for the unified lifecycle core. Existing COSMOS repositories remain authoritative for their current capabilities and must be inspected and reused where applicable; this repository must not clone or replace them. UI boards, Loadline expansion, and commercialization features remain deferred until the lifecycle and governance foundation is implemented and verified.

## Qualification
A successful typecheck or test run is not a Green Card, deployment approval, or production readiness. Qualification requires passing CI, verified evidence, and an actual WARP GATE authority integration.


## Canonical engine registry

- `src/registry/engines.json` is the single metadata inventory; it does not create engine implementations.
- `src/registry/engine-registry.ts` validates identity, maturity and dependency integrity.
- Campaign registration attaches metadata only. It does not execute engines or grant permissions.
- WARP GATE remains the sole authorization authority.

## Stage 4 — WARP GATE integration

- Registered engines may request authorization only through the existing WARP GATE boundary.
- Campaign scope is checked before an authorization request is sent.
- Authorization is fail-closed: denied, missing, expired, mismatched or unavailable decisions stop the request.
- Checkpoint recovery validates registered-engine metadata and dependency order; legacy snapshots without registration metadata fail closed pending explicit review.
- This integration does not execute an engine, authenticate an authority response by itself, or replace the external WARP GATE service.
- The autonomous lifecycle loop now requires a WARP GATE `ALLOW` decision for each phase attempt before invoking the phase executor. Denied, missing, expired, mismatched, or unavailable decisions stop execution before executor side effects. Test authorities validate control flow only; they are not production trust infrastructure.
