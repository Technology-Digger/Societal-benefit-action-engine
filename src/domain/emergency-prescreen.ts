import type { NormalizedLocationReference } from '@/domain/normalization';

export type EmergencyCategory =
  | 'CARDIAC_OR_RESPIRATORY'
  | 'STROKE_SIGNS'
  | 'SEVERE_ALLERGIC_REACTION'
  | 'SELF_HARM_CRISIS'
  | 'ELECTRICAL_HAZARD'
  | 'FLOOD_OR_ENTRAPMENT'
  | 'SEVERE_TRAUMA_OR_FIRE';

export type EmergencySeverity = 'CRITICAL' | 'HIGH';

export interface EmergencyFinding {
  ruleId: string;
  category: EmergencyCategory;
  severity: EmergencySeverity;
  reason: string;
  matchedEvidence: string;
}

export interface EmergencyScreenResult {
  triggered: boolean;
  highestSeverity: EmergencySeverity | null;
  findings: EmergencyFinding[];
  escalationNotice: string | null;
  limitationNotice: string;
}

interface EmergencyRule {
  ruleId: string;
  category: EmergencyCategory;
  severity: EmergencySeverity;
  pattern: RegExp;
  reason: string;
}

const EMERGENCY_RULES: readonly EmergencyRule[] = [
  {
    ruleId: 'EMG-CARDIAC-001',
    category: 'CARDIAC_OR_RESPIRATORY',
    severity: 'CRITICAL',
    pattern:
      /\b(crushing chest\s*pain|chest\s*pain|chest tightness|difficulty breathing|can'?t\s*breathe|cant\s*breathe|cannot\s*breathe|trouble breathing|gasping for air|severe shortness of breath|unresponsive|not breathing)\b/i,
    reason:
      'User-reported narrative mentions severe breathing difficulty, chest pain, or unresponsiveness.',
  },
  {
    ruleId: 'EMG-STROKE-001',
    category: 'STROKE_SIGNS',
    severity: 'CRITICAL',
    pattern:
      /\b(face drooping|facial droop|slurred speech|arm weakness|sudden numbness|sudden confusion|stroke symptoms|unable to speak)\b/i,
    reason:
      'User-reported narrative mentions acute neurological/stroke-like warning signs.',
  },
  {
    ruleId: 'EMG-ALLERGY-001',
    category: 'SEVERE_ALLERGIC_REACTION',
    severity: 'CRITICAL',
    pattern:
      /\b(anaphylaxis|throat closing|throat swelling|tongue swelling|swollen tongue|severe allergic reaction)\b/i,
    reason:
      'User-reported narrative mentions airway-threatening allergic reaction indicators.',
  },
  {
    ruleId: 'EMG-CRISIS-001',
    category: 'SELF_HARM_CRISIS',
    severity: 'CRITICAL',
    pattern:
      /\b(want to die|kill myself|end my life|suicidal|self[- ]harm|hurting myself|overdose)\b/i,
    reason:
      'User-reported narrative contains self-harm or crisis indicators requiring immediate human support.',
  },
  {
    ruleId: 'EMG-ELEC-001',
    category: 'ELECTRICAL_HAZARD',
    severity: 'CRITICAL',
    pattern:
      /\b(downed (?:power ?)?line|downed (?:electrical )?wire|live wire|sparking wire|electrocution|arcing transformer)\b/i,
    reason:
      'User-reported narrative describes a downed or energized electrical hazard.',
  },
  {
    ruleId: 'EMG-FLOOD-001',
    category: 'FLOOD_OR_ENTRAPMENT',
    severity: 'CRITICAL',
    pattern:
      /\b(trapped in flood|rising floodwater|swept away|trapped inside|trapped in (?:car|vehicle|building)|flash flood|roof rescue|water rising fast)\b/i,
    reason:
      'User-reported narrative indicates floodwater danger or physical entrapment.',
  },
  {
    ruleId: 'EMG-TRAUMA-001',
    category: 'SEVERE_TRAUMA_OR_FIRE',
    severity: 'HIGH',
    pattern:
      /\b(uncontrolled bleeding|heavy bleeding|gas leak|smell gas|structure fire|building on fire|chemical spill)\b/i,
    reason:
      'User-reported narrative indicates severe bleeding, fire, gas leak, or hazardous material danger.',
  },
];

const NEGATION_PREFIX_PATTERN =
  /\b(no|not|without|denies|denied|never|ruled out|negative for|absence of)\s+(?:any\s+)?$/i;

const AMBIGUITY_QUALIFIER_PATTERN =
  /\b(what if|hypothetical|in a movie|in a story|example only|just testing)\b/i;

function isNegatedOrHypothetical(narrative: string, matchIndex: number): boolean {
  const rawPrefix = narrative.slice(Math.max(0, matchIndex - 45), matchIndex);
  // Stop at clause boundaries so an earlier negation does not mask a later emergency
  const lastBoundary = Math.max(
    rawPrefix.lastIndexOf('.'),
    rawPrefix.lastIndexOf(';'),
    rawPrefix.lastIndexOf(','),
    rawPrefix.lastIndexOf(':'),
    rawPrefix.lastIndexOf('\n'),
  );
  const clausePrefix =
    lastBoundary >= 0 ? rawPrefix.slice(lastBoundary + 1) : rawPrefix;

  if (NEGATION_PREFIX_PATTERN.test(clausePrefix)) {
    return true;
  }

  // Only treat hypothetical/testing qualifiers as non-emergency if in the same clause
  // and not accompanied by explicit real-world/present indicators.
  if (
    AMBIGUITY_QUALIFIER_PATTERN.test(clausePrefix) &&
    !/\b(actually|right now|currently|my\s+(?:father|mother|child|husband|wife|friend|neighbor))\b/i.test(
      clausePrefix,
    )
  ) {
    return true;
  }
  return false;
}

export function buildEmergencyEscalationNotice(
  location: NormalizedLocationReference | null,
): string {
  if (location?.countryCodeHint === 'US' || location?.countryCodeHint === 'CA') {
    return `Potential emergency indicators detected (unverified location hint: ${location.normalized}). Contact your local emergency services (such as 911 in ${location.countryCodeHint}) or go to the nearest emergency department immediately.`;
  }
  if (location?.countryCodeHint === 'GB') {
    return `Potential emergency indicators detected (unverified location hint: ${location.normalized}). Contact your local emergency services (such as 999 or 112 in the UK) immediately.`;
  }
  return 'Potential emergency indicators detected. Contact your local emergency services immediately. Do not wait for automated verification.';
}

/**
 * Deterministic emergency pre-screen operating on normalized user-provided narrative.
 * Conservative triage safeguard only — never a medical diagnosis.
 */
export function runEmergencyPreScreen(
  normalizedNarrative: string,
  location: NormalizedLocationReference | null = null,
): EmergencyScreenResult {
  const findings: EmergencyFinding[] = [];

  if (normalizedNarrative.trim().length > 0) {
    for (const rule of EMERGENCY_RULES) {
      const globalFlags = rule.pattern.flags.includes('g')
        ? rule.pattern.flags
        : `${rule.pattern.flags}g`;
      const globalPattern = new RegExp(rule.pattern.source, globalFlags);
      for (const match of normalizedNarrative.matchAll(globalPattern)) {
        if (
          match.index !== undefined &&
          !isNegatedOrHypothetical(normalizedNarrative, match.index)
        ) {
          findings.push({
            ruleId: rule.ruleId,
            category: rule.category,
            severity: rule.severity,
            reason: rule.reason,
            matchedEvidence: match[0],
          });
          break;
        }
      }
    }
  }

  const triggered = findings.length > 0;
  const highestSeverity: EmergencySeverity | null = triggered
    ? findings.some((f) => f.severity === 'CRITICAL')
      ? 'CRITICAL'
      : 'HIGH'
    : null;

  return {
    triggered,
    highestSeverity,
    findings,
    escalationNotice: triggered ? buildEmergencyEscalationNotice(location) : null,
    limitationNotice:
      'Automated keyword screening is a conservative safeguard only and cannot detect every emergency or provide a medical diagnosis.',
  };
}
