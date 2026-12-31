export type EngineMaturity =
  | "implemented"
  | "partial_implementation"
  | "prototype"
  | "architecture"
  | "concept"
  | "unverified";

export interface EngineDefinition {
  id: string;
  name: string;
  icon: string;
  kind: string;
  status: EngineMaturity;
  responsibility: string;
  features: string[];
  evidence: string[];
  repository?: string;
  owner?: string;
  dependencies?: string[];
}

export interface EngineRegistry {
  registry_version: string;
  registry_id: string;
  engines: EngineDefinition[];
}

export interface RegisteredEngine {
  id: string;
  name: string;
  kind: string;
  sourceStatus: EngineMaturity;
  owner?: string;
  dependencies: readonly string[];
  registrationStatus: "REGISTERED";
}

const MATURITY = new Set<EngineMaturity>([
  "implemented",
  "partial_implementation",
  "prototype",
  "architecture",
  "concept",
  "unverified"
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(record: Record<string, unknown>, key: string, path: string): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${path}.${key} must be a non-empty string`);
  }
  return value;
}

function stringArray(value: unknown, path: string): string[] {
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item.trim())) {
    throw new Error(`${path} must be an array of non-empty strings`);
  }
  return [...value];
}

/** Parse and validate registry data without executing or trusting its contents. */
export function loadEngineRegistry(source: string | unknown): EngineRegistry {
  let input: unknown = source;
  if (typeof source === "string") {
    try {
      input = JSON.parse(source) as unknown;
    } catch {
      throw new Error("Engine registry is not valid JSON");
    }
  }

  if (!isRecord(input)) throw new Error("Engine registry must be an object");
  const registryVersion = requiredString(input, "registry_version", "registry");
  const registryId = requiredString(input, "registry_id", "registry");
  if (!Array.isArray(input.engines)) throw new Error("registry.engines must be an array");

  const seen = new Set<string>();
  const engines = input.engines.map((raw, index): EngineDefinition => {
    const path = `registry.engines[${index}]`;
    if (!isRecord(raw)) throw new Error(`${path} must be an object`);
    const id = requiredString(raw, "id", path);
    if (seen.has(id)) throw new Error(`Duplicate engine ID: ${id}`);
    seen.add(id);

    const status = requiredString(raw, "status", path) as EngineMaturity;
    if (!MATURITY.has(status)) throw new Error(`${path}.status is not a supported maturity state`);

    const owner = raw.owner === undefined ? undefined : requiredString(raw, "owner", path);
    const dependencies = raw.dependencies === undefined
      ? []
      : stringArray(raw.dependencies, `${path}.dependencies`);

    return {
      id,
      name: requiredString(raw, "name", path),
      icon: requiredString(raw, "icon", path),
      kind: requiredString(raw, "kind", path),
      status,
      responsibility: requiredString(raw, "responsibility", path),
      features: stringArray(raw.features, `${path}.features`),
      evidence: stringArray(raw.evidence, `${path}.evidence`),
      ...(raw.repository === undefined ? {} : { repository: requiredString(raw, "repository", path) }),
      ...(owner === undefined ? {} : { owner }),
      dependencies
    };
  });

  const known = new Set(engines.map(engine => engine.id));
  for (const engine of engines) {
    const dependencySet = new Set<string>();
    for (const dependency of engine.dependencies ?? []) {
      if (!known.has(dependency)) {
        throw new Error(`Unknown dependency ${dependency} declared by ${engine.id}`);
      }
      if (dependency === engine.id) {
        throw new Error(`Engine ${engine.id} cannot depend on itself`);
      }
      if (dependencySet.has(dependency)) {
        throw new Error(`Duplicate dependency ${dependency} declared by ${engine.id}`);
      }
      dependencySet.add(dependency);
    }
  }

  const byId = new Map(engines.map(engine => [engine.id, engine]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) throw new Error(`Dependency cycle detected at engine: ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id)?.dependencies ?? []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const engine of engines) visit(engine.id);

  return { registry_version: registryVersion, registry_id: registryId, engines };
}

/** Register metadata only; this does not execute an engine or grant authorization. */
export function registerEngine(
  registry: EngineRegistry,
  engineId: string,
  alreadyRegistered: readonly string[] = []
): RegisteredEngine {
  const engine = registry.engines.find(candidate => candidate.id === engineId);
  if (!engine) throw new Error(`Unknown engine ID: ${engineId}`);
  if (alreadyRegistered.includes(engineId)) throw new Error(`Engine already registered: ${engineId}`);

  const registered = new Set(alreadyRegistered);
  const missing = (engine.dependencies ?? []).filter(id => !registered.has(id));
  if (missing.length) {
    throw new Error(`Engine ${engineId} has unregistered dependencies: ${missing.join(", ")}`);
  }

  return Object.freeze({
    id: engine.id,
    name: engine.name,
    kind: engine.kind,
    sourceStatus: engine.status,
    ...(engine.owner ? { owner: engine.owner } : {}),
    dependencies: Object.freeze([...(engine.dependencies ?? [])]),
    registrationStatus: "REGISTERED" as const
  });
}
