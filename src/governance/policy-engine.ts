/**
 * WARP GATE policy model and deterministic evaluator.
 * This is not an authentication service. Only trusted verification output
 * may be used to construct an authenticated subject.
 */
export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type PolicyEffect = "ALLOW" | "DENY" | "REQUIRE_APPROVAL";

export interface PolicySubject {
  id: string;
  authenticated: boolean;
  roles: readonly string[];
}
export interface PolicyResource {
  id: string;
  classification: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED";
}
export interface PolicyRule {
  id: string;
  version: string;
  effect: PolicyEffect;
  subjects: readonly string[];
  actions: readonly string[];
  resources: readonly string[];
  maximumRisk: RiskLevel;
  requireApproval?: boolean;
}
export interface PolicyEvaluationInput {
  subject: PolicySubject;
  action: string;
  resource: PolicyResource;
  risk: RiskLevel;
  rules: readonly PolicyRule[];
}
export interface PolicyEvaluation {
  effect: PolicyEffect;
  reason: string;
  matchedRuleId?: string;
  policyVersion?: string;
}

const riskRank: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
const classifications = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;

function isRiskLevel(value: unknown): value is RiskLevel {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(riskRank, value);
}
function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string" && item.trim().length > 0);
}
function isValidRule(rule: unknown): rule is PolicyRule {
  if (!rule || typeof rule !== "object") return false;
  const candidate = rule as Record<string, unknown>;
  return typeof candidate.id === "string" && candidate.id.trim().length > 0 &&
    typeof candidate.version === "string" && candidate.version.trim().length > 0 &&
    (candidate.effect === "ALLOW" || candidate.effect === "DENY" || candidate.effect === "REQUIRE_APPROVAL") &&
    isStringArray(candidate.subjects) && isStringArray(candidate.actions) &&
    isStringArray(candidate.resources) && isRiskLevel(candidate.maximumRisk) &&
    (candidate.requireApproval === undefined || typeof candidate.requireApproval === "boolean");
}

/** Exact matching, deny precedence, explicit approval, and default deny. */
export function evaluatePolicy(input: PolicyEvaluationInput): PolicyEvaluation {
  if (!input || typeof input !== "object") {
    return { effect: "DENY", reason: "Policy request is malformed" };
  }
  const { subject, action, resource, risk, rules } = input;
  if (!subject || typeof subject.id !== "string" || !subject.id.trim() ||
      typeof subject.authenticated !== "boolean" || !subject.authenticated ||
      !Array.isArray(subject.roles) || !isStringArray(subject.roles)) {
    return { effect: "DENY", reason: "Requester identity claims are malformed or unauthenticated" };
  }
  if (typeof action !== "string" || !action.trim() ||
      !resource || typeof resource.id !== "string" || !resource.id.trim() ||
      !classifications.includes(resource.classification)) {
    return { effect: "DENY", reason: "Action or resource is invalid" };
  }
  if (!isRiskLevel(risk)) return { effect: "DENY", reason: "Risk classification is invalid" };
  if (!Array.isArray(rules) || !rules.every(isValidRule)) {
    return { effect: "DENY", reason: "Policy configuration is malformed" };
  }

  const matches = rules.filter(rule =>
    rule.subjects.includes(subject.id) &&
    rule.actions.includes(action) &&
    rule.resources.includes(resource.id) &&
    riskRank[risk] <= riskRank[rule.maximumRisk]
  );
  const deny = matches.find(rule => rule.effect === "DENY");
  if (deny) return {
    effect: "DENY", reason: `Explicitly denied by policy ${deny.id}`,
    matchedRuleId: deny.id, policyVersion: deny.version
  };
  const approval = matches.find(rule => rule.effect === "REQUIRE_APPROVAL" || rule.requireApproval === true);
  if (approval) return {
    effect: "REQUIRE_APPROVAL", reason: `Additional approval required by policy ${approval.id}`,
    matchedRuleId: approval.id, policyVersion: approval.version
  };
  const allow = matches.find(rule => rule.effect === "ALLOW");
  if (!allow) return { effect: "DENY", reason: "No matching allow policy; default deny" };
  return {
    effect: "ALLOW", reason: `Allowed by policy ${allow.id}`,
    matchedRuleId: allow.id, policyVersion: allow.version
  };
}
