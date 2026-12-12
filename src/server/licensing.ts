import crypto from 'node:crypto';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env['LICENSE_SIGNING_SECRET']?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_FALLBACK_SECRET;
}

export interface LicensePayload {
  organizationId: string;
  licenseKey: string;
  edition: 'perpetual_core' | 'multi_branch_pro';
  maxBranches: number;
  maxDevices: number;
  issuedAt: string;
  perpetual: true;
}

export function generateLicenseKey(orgSlug: string): string {
  const prefix = orgSlug.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase().padEnd(4, 'R');
  const seg1 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seg2 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const seg3 = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ROS-${prefix}-${seg1}-${seg2}-${seg3}`;
}

export function signOfflineLicenseToken(payload: LicensePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyOfflineLicenseToken(token: string): { valid: boolean; payload?: LicensePayload } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [encoded, signature] = parts;
  if (!encoded || !signature) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as LicensePayload;
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false };
  }
}
