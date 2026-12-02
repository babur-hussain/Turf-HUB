const PROFANITY_LIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'mc',
  'bc',
  'madarchod',
  'bhenchod',
  'chutiya',
  'gaandu',
  'harami',
];

const PROFANITY_REGEX = new RegExp(`\\b(${PROFANITY_LIST.join('|')})\\b`, 'i');

export function containsProfanity(text?: string | null): boolean {
  if (!text) return false;
  return PROFANITY_REGEX.test(text);
}

export function scanMatchNamesForProfanity(params: {
  title?: string;
  teams: Array<{ name: string; shortName: string }>;
  participants: Array<{ displayName: string }>;
}): { flagged: boolean; reasons: string[]; participantFlags: boolean[] } {
  const reasons: string[] = [];
  if (containsProfanity(params.title)) {
    reasons.push('PROFANITY_TITLE');
  }
  for (const t of params.teams) {
    if (containsProfanity(t.name) || containsProfanity(t.shortName)) {
      reasons.push(`PROFANITY_TEAM:${t.shortName}`);
    }
  }
  const participantFlags = params.participants.map(p => {
    const bad = containsProfanity(p.displayName);
    if (bad) reasons.push('PROFANITY_PARTICIPANT');
    return bad;
  });

  return {
    flagged: reasons.length > 0,
    reasons: Array.from(new Set(reasons)),
    participantFlags,
  };
}
