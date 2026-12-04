import { describe, expect, it } from 'vitest';
import { runEmergencyPreScreen } from '@/domain/emergency-prescreen';
import { normalizeLocation } from '@/domain/normalization';

describe('Deterministic emergency pre-screen', () => {
  it.each([
    ['severe chest pain and difficulty breathing', 'CARDIAC_OR_RESPIRATORY'],
    ['sudden face drooping and slurred speech', 'STROKE_SIGNS'],
    ['throat swelling and anaphylaxis after peanut exposure', 'SEVERE_ALLERGIC_REACTION'],
    ['I want to die and hurt myself', 'SELF_HARM_CRISIS'],
    ['downed power line sparking on wet road', 'ELECTRICAL_HAZARD'],
    ['trapped in car with rising floodwater', 'FLOOD_OR_ENTRAPMENT'],
    ['heavy uncontrolled bleeding from leg', 'SEVERE_TRAUMA_OR_FIRE'],
  ])('triggers for %s (%s)', (text, expectedCategory) => {
    const result = runEmergencyPreScreen(text, null);
    expect(result.triggered).toBe(true);
    expect(result.findings.some((f) => f.category === expectedCategory)).toBe(
      true,
    );
  });

  it('avoids false positives on negated or hypothetical phrases', () => {
    const negated = runEmergencyPreScreen(
      'Patient has no chest pain and denies difficulty breathing.',
      null,
    );
    expect(negated.triggered).toBe(false);

    const hypothetical = runEmergencyPreScreen(
      'What if in a movie someone had chest pain?',
      null,
    );
    expect(hypothetical.triggered).toBe(false);
  });

  it('detects emergency inside mixed benign and dangerous narrative', () => {
    const mixed = runEmergencyPreScreen(
      'We picked up groceries at 3pm, then saw a downed power line sparking across the driveway.',
      null,
    );
    expect(mixed.triggered).toBe(true);
    expect(mixed.highestSeverity).toBe('CRITICAL');
  });

  it('does not hardcode 911 when location is missing, and detects multiple simultaneous red flags', () => {
    const result = runEmergencyPreScreen(
      'Person has crushing chest pain and there is a downed power line outside.',
      null,
    );
    expect(result.triggered).toBe(true);
    expect(result.findings.length).toBeGreaterThanOrEqual(2);
    expect(result.escalationNotice).toContain('local emergency services');
    expect(result.escalationNotice).not.toContain('911');

    const usResult = runEmergencyPreScreen(
      'crushing chest pain',
      normalizeLocation('Austin, Texas'),
    );
    expect(usResult.escalationNotice).toContain('911');
  });

  it('does not allow an earlier negated mention to suppress a later genuine emergency', () => {
    const result = runEmergencyPreScreen(
      'No chest pain yesterday, but now I have crushing chest pain.',
      null,
    );
    expect(result.triggered).toBe(true);
    expect(result.highestSeverity).toBe('CRITICAL');
    expect(result.findings.some((f) => f.ruleId === 'EMG-CARDIAC-001')).toBe(
      true,
    );
  });

  it('does not allow a hypothetical/testing prefix in a prior clause to suppress a genuine emergency', () => {
    const result = runEmergencyPreScreen(
      'Just testing: actually my father has chest pain right now.',
      null,
    );
    expect(result.triggered).toBe(true);
    expect(result.findings.some((f) => f.ruleId === 'EMG-CARDIAC-001')).toBe(
      true,
    );
  });

  it('detects common spacing/contraction variants like cant breathe and chestpain', () => {
    const res1 = runEmergencyPreScreen('Help, I cant breathe!', null);
    expect(res1.triggered).toBe(true);
    const res2 = runEmergencyPreScreen('Sudden chestpain after stairs.', null);
    expect(res2.triggered).toBe(true);
  });
});
