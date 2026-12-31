# COSMOS Job OS — Client Portfolio and 3D Flow Experience

## Purpose

COSMOS Force 3D is both the visual operations environment for COSMOS Job OS and the public-facing portfolio experience used to explain the product to prospective clients. It must make the job workflow understandable before it attempts to impress visually.

The experience has two presentation modes:

- **Portfolio mode:** a polished, read-only explanation of the product, architecture, workflow, governance, and demonstrated capabilities.
- **Operations mode:** an authenticated workspace for real Job OS records, workflow status, evidence, blockers, approvals, and activity.

These modes must be clearly separated. Public portfolio visitors must never see private candidate records, CVs, contact details, credentials, or internal audit data.

## Client story: explain the job flow

Present the workflow as one connected path with visible entry, decisions, evidence, outcomes, and ownership:

1. **Candidate intake** — capture candidate profile, CV versions, preferences, and consent.
2. **Opportunity discovery** — collect vacancies and preserve their source and retrieval time.
3. **Eligibility review** — compare role, skills, location or remote scope, compensation, and requirements against the candidate profile.
4. **Evidence gate** — show which requirements are supported, missing, or uncertain. Do not convert estimates into facts.
5. **Approval** — require the appropriate human/WARP GATE authorization before consequential external actions.
6. **Application execution** — track preparation and actual submission as separate states. Only provider confirmation can produce CONFIRMED_SUBMITTED.
7. **Follow-up and interview** — track communications, replies, interview scheduling, and outcomes only when supported by evidence.
8. **Career development loop** — turn verified gaps and outcomes into skills, learning tasks, and progress that can improve later opportunity matching.

Show JOB_OPS and CAREER_DEVELOPMENT_OPS as two connected workflows sharing one candidate profile, one canonical registry, and one evidence history. Do not present them as duplicate products.

## 3D environment layout

Use a restrained, professional 3D space with clear navigation and readable labels:

- **Central flow spine:** the eight workflow stages above, arranged left-to-right or as a clear forward path.
- **Stage nodes:** each node shows its purpose, current state, required evidence, and next allowed action.
- **Decision gates:** eligibility, evidence, and approval gates are visually distinct from ordinary processing stages.
- **Blocker indicators:** show the blocked stage, reason, owner, and required resolution; never hide a blocker behind decorative effects.
- **Evidence layer:** allow a user to inspect the source and status behind a claim.
- **Career loop:** show how a verified skill gap or application outcome feeds development and then future matching.
- **Overview and detail:** provide a simple 2D accessible view of the same flow so the process remains understandable without 3D interaction.

3D is an explanatory and monitoring interface, not a separate workflow engine or source of truth. All displayed state must come from the canonical registry and verified event flow.

## Portfolio presentation sequence

A client-facing walkthrough should follow this order:

1. **The problem:** job-search operations become fragmented across CVs, vacancies, applications, messages, and learning plans.
2. **The solution:** COSMOS Job OS connects those activities through one governed workflow.
3. **How it works:** walk through intake, opportunity qualification, evidence, approval, execution, follow-up, and development.
4. **What makes it controlled:** evidence-first decisions, duplicate prevention, visible blockers, audit trail, and WARP GATE authorization.
5. **What is demonstrated today:** distinguish implemented and tested capabilities from planned or unverified capabilities.
6. **What comes next:** show the staged roadmap without presenting future features as already live.

Use concise client language. Avoid internal engine names unless a technical audience opens the architecture detail.

## Visual and interaction requirements

- Premium, clean, enterprise-ready visual hierarchy; restrained motion and effects.
- Legible labels, strong contrast, consistent status language, and responsive layouts.
- GREEN, AMBER, RED, and BLOCKED states must have text labels and not rely on color alone.
- Every stage should answer: What happens here? What evidence is required? What is the current state? What happens next?
- Provide a guided demo path and a persistent overview/reset control.
- Support keyboard navigation and a non-3D view of the same workflow.
- Do not use fabricated performance metrics, client logos, testimonials, or production claims.

## Data and trust rules

- Demo mode may use synthetic records only when clearly labelled **DEMO DATA**.
- Live mode must use real persisted records and verified events; never mix demo data into live metrics.
- Public portfolio mode uses curated, non-sensitive examples and architecture diagrams only.
- Do not expose candidate personal data, CV contents, contact details, tokens, environment variables, or internal credentials.
- Display provenance and timestamps for material evidence.
- Distinguish PREPARED, AWAITING_APPROVAL, ATTEMPTED, REACHED_SUBMISSION_STEP, CONFIRMED_SUBMITTED, and SUBMISSION_FAILED. Do not imply an application was submitted merely because it was prepared or attempted.
- A successful UI render is not proof of backend integration, runtime health, or production readiness.

## Delivery gates

1. Approve the client narrative and flow model as part of Job OS scope.
2. Complete registry reconciliation and source parity review.
3. Verify persisted data and event flow before connecting a live 3D dashboard.
4. Build the read-only portfolio presentation against clearly labelled demo data.
5. Connect operations mode only after authentication, authorization, and data access are verified.
6. Validate the 2D fallback, accessibility, privacy boundaries, and end-to-end state accuracy.
7. Issue GREEN CARD only after implementation and tests provide evidence for the relevant acceptance criteria.

## Current status

This document defines the intended client experience. It is a design specification, not evidence that the 3D environment, portfolio site, live monitoring, authentication, or integrations have been implemented.
