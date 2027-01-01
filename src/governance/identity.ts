/**
 * Trusted identity verification boundary.
 *
 * Implementations must validate signature, issuer, audience, allowed algorithm,
 * key ID, expiry/not-before, and required subject claims using a maintained
 * JOSE implementation and trusted issuer configuration. No verifier is shipped
 * here; an unverified credential must never be converted into a principal.
 */
export interface VerifiedIdentity {
  subjectId: string;
  roles: readonly string[];
  issuer: string;
  audience: readonly string[];
  issuedAt: number;
  expiresAt: number;
  verificationId: string;
}

export interface IdentityVerifier {
  /** Rejects invalid, expired, malformed, or unverifiable credentials. */
  verify(credential: string): Promise<VerifiedIdentity | null>;
}

export function assertVerifiedIdentity(identity: VerifiedIdentity | null, nowSeconds = Date.now() / 1000): VerifiedIdentity {
  if (!identity || !identity.subjectId.trim() || !identity.issuer.trim() ||
      !identity.verificationId.trim() || identity.audience.length === 0 ||
      !Number.isFinite(identity.issuedAt) || !Number.isFinite(identity.expiresAt) ||
      identity.issuedAt > nowSeconds || identity.expiresAt <= nowSeconds ||
      identity.expiresAt <= identity.issuedAt) {
    throw new Error("Identity verification failed; authorization denied");
  }
  return identity;
}
