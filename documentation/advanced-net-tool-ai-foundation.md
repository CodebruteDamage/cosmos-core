# Advanced Net Tool AI — Foundation Increment

## Scope
This increment adds a typed diagnostic contract and an explicit operation registry to COSMOS Core. It reuses the existing lifecycle engine and does not create a second lifecycle or governance engine.

## Safety boundary
- Only explicitly registered diagnostic IDs can execute.
- Arbitrary shell or PowerShell command strings are not accepted.
- READ_ONLY operations may execute through a trusted handler.
- CONTROLLED_CHANGE and HIGH_IMPACT operations return APPROVAL_REQUIRED and are not executed.
- Evidence records include source, observation time, status, confidence, evidence, and limitations.
- Confidence must be a finite value between 0 and 1.

## Current limitation
This package does not yet contain a Windows local agent or a live PowerShell adapter. A handler must be connected to a trusted local implementation before the system can report real workstation telemetry. Test fixtures are explicitly marked as fixtures and must not be presented as live network observations.

## Next Holy Cross increment
1. Implement the Windows agent transport and authenticated local session.
2. Add allowlisted PowerShell read-only adapters.
3. Connect authorization decisions to the existing WARP GATE authority.
4. Add integration tests against real Windows telemetry.
5. Add the dashboard only after the telemetry contract is stable.
