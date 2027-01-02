# Advanced Net Tool AI — Foundation Increment

## Scope
This increment adds a typed diagnostic contract, an explicit operation registry, and the first read-only Windows network snapshot script to COSMOS Core. It reuses the existing lifecycle engine and does not create a second lifecycle or governance engine.

## Safety boundary
- Only explicitly registered diagnostic IDs can execute through the core registry.
- Arbitrary shell or PowerShell command strings are not accepted.
- READ_ONLY operations may execute through a trusted handler.
- CONTROLLED_CHANGE and HIGH_IMPACT operations return APPROVAL_REQUIRED and are not executed.
- Evidence records include source, observation time, status, confidence, evidence, and limitations.
- Confidence must be a finite value between 0 and 1.
- The Windows snapshot script is read-only and does not transmit collected data.
- Network addresses and adapter identifiers can be sensitive; keep output local unless a separately authorized data-transfer path is implemented.

## Windows snapshot collector
Entry point: `windows-agent/powershell/Get-CosmosNetworkSnapshot.ps1`

It collects adapter status, IP configuration, routes, DNS server configuration, connection profiles, and adapter statistics. Each section reports OK or ERROR independently; the overall result is COMPLETE or PARTIAL.

Example local invocation from PowerShell:
```powershell
pwsh -NoProfile -File .\windows-agent\powershell\Get-CosmosNetworkSnapshot.ps1
```

The script has been committed but has not yet been executed or validated on a real Windows workstation. Its output must not be represented as live evidence until that validation occurs.

## Current limitations
- No authenticated local-agent transport or session pairing exists yet.
- The PowerShell collector is not yet connected to the TypeScript diagnostic registry.
- WARP GATE authorization integration has not been demonstrated in this repository.
- The CI typecheck previously failed in the existing lifecycle phase-map construction. A narrow type-safe construction fix was committed; the updated branch still requires a successful CI run.
- The CI install reported 3 dependency vulnerabilities (1 moderate, 2 critical). Package-level findings have not yet been inspected.

## Next Holy Cross increment
1. Obtain a successful typecheck and regression-test run on the updated pull request.
2. Validate the snapshot script on Windows and add Pester coverage.
3. Implement authenticated local-agent transport with explicit pairing and a bounded request schema.
4. Connect controlled-change authorization to the existing WARP GATE authority; do not substitute a local approval flag.
5. Add evidence-backed integration tests before any dashboard consumes telemetry.
