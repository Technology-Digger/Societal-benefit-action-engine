import { describe, expect, it } from 'vitest';
import {
  EVIDENCE_STATUSES,
  isIndependentlyVerified,
} from '@/domain/evidence';
import { parseEvidenceClaim } from '@/shared/schemas/evidence';

describe('Evidence domain & Zod schema smoke tests', () => {
  it('accepts a valid evidence claim', () => {
    const result = parseEvidenceClaim({
      id: 'claim-1',
      statement: 'Water main break reported on 5th Street.',
      status: 'USER_REPORTED',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe('USER_REPORTED');
    }
  });

  it('rejects unknown evidence statuses', () => {
    const result = parseEvidenceClaim({
      id: 'claim-2',
      statement: 'Unrecognized status test.',
      status: 'HALLUCINATED',
    });

    expect(result.success).toBe(false);
  });

  it('treats only VERIFIED as independently verified', () => {
    for (const status of EVIDENCE_STATUSES) {
      expect(isIndependentlyVerified(status)).toBe(status === 'VERIFIED');
    }
  });
});
