export type DiagnosticRisk = "READ_ONLY" | "CONTROLLED_CHANGE" | "HIGH_IMPACT";

export type DiagnosticStatus = "PASS" | "WARN" | "FAIL" | "UNKNOWN";

export interface DiagnosticEvidence {
  id: string;
  source: string;
  observedAt: string;
  status: DiagnosticStatus;
  observedValue: unknown;
  expectedValue?: unknown;
  confidence: number;
  evidence: string[];
  limitations: string[];
}

export interface DiagnosticRequest<TInput = unknown> {
  operationId: string;
  input: TInput;
  requestedBy: string;
}

export interface DiagnosticDefinition<TInput = unknown> {
  id: string;
  description: string;
  risk: DiagnosticRisk;
  validateInput(input: unknown): input is TInput;
}

export type DiagnosticHandler<TInput = unknown> = (
  input: TInput,
) => Promise<Omit<DiagnosticEvidence, "id" | "source" | "observedAt">>;

export type DiagnosticOutcome =
  | { status: "COMPLETED"; evidence: DiagnosticEvidence }
  | { status: "APPROVAL_REQUIRED"; operationId: string; risk: DiagnosticRisk }
  | { status: "REJECTED"; reason: string };
