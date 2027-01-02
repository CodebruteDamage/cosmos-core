import type {
  DiagnosticDefinition,
  DiagnosticEvidence,
  DiagnosticHandler,
  DiagnosticOutcome,
  DiagnosticRequest,
} from "./contracts";

interface RegisteredDiagnostic<TInput = unknown> {
  definition: DiagnosticDefinition<TInput>;
  handler: DiagnosticHandler<TInput>;
}

let evidenceSequence = 0;

/**
 * Explicit allowlist for diagnostics. This registry never accepts arbitrary
 * shell commands or model-generated command strings.
 */
export class NetworkDiagnosticRegistry {
  private readonly operations = new Map<string, RegisteredDiagnostic>();

  register<TInput>(
    definition: DiagnosticDefinition<TInput>,
    handler: DiagnosticHandler<TInput>,
  ): void {
    if (!definition.id.trim()) throw new Error("Diagnostic id is required");
    if (this.operations.has(definition.id)) {
      throw new Error(`Duplicate diagnostic registration: ${definition.id}`);
    }
    this.operations.set(definition.id, { definition, handler } as RegisteredDiagnostic);
  }

  list(): Array<Pick<DiagnosticDefinition, "id" | "description" | "risk">> {
    return [...this.operations.values()].map(({ definition }) => ({
      id: definition.id,
      description: definition.description,
      risk: definition.risk,
    }));
  }

  async execute(request: DiagnosticRequest): Promise<DiagnosticOutcome> {
    const operation = this.operations.get(request.operationId);
    if (!operation) {
      return { status: "REJECTED", reason: "Operation is not registered in the diagnostic allowlist" };
    }

    const { definition, handler } = operation;
    if (!definition.validateInput(request.input)) {
      return { status: "REJECTED", reason: "Input validation failed" };
    }

    if (definition.risk !== "READ_ONLY") {
      return {
        status: "APPROVAL_REQUIRED",
        operationId: definition.id,
        risk: definition.risk,
      };
    }

    const result = await handler(request.input);
    if (!Number.isFinite(result.confidence) || result.confidence < 0 || result.confidence > 1) {
      return { status: "REJECTED", reason: "Diagnostic returned an invalid confidence score" };
    }

    const evidence: DiagnosticEvidence = {
      ...result,
      id: `${definition.id}:${Date.now()}:${++evidenceSequence}`,
      source: definition.id,
      observedAt: new Date().toISOString(),
    };
    return { status: "COMPLETED", evidence };
  }
}
