export interface OverBallChip {
  label: string;
  kind: 'dot' | 'run' | 'boundary' | 'extra' | 'wicket';
}

export interface CricketGateData {
  id: string;
  sport: 'CRICKET';
  variantLabel: { en: string; hi: string };
  depth: 'QUICK' | 'STANDARD' | 'DETAILED';
  venueName: string;
  groundName: string;
  battingTeam: { teamId: string; name: string; nameHi: string; shortName: string; colour: string };
  bowlingTeam: { teamId: string; name: string; nameHi: string; shortName: string; colour: string };
  runs: number;
  wickets: number;
  oversText: string;
  maxOvers: number;
  crr: string;
  target: number;
  runsNeeded: number;
  ballsLeft: number;
  rrr: string;
  freeHitActive: boolean;
  currentOverNumber: number;
  overBalls: OverBallChip[];
  striker: { name: string; runs: number; balls: number; fours: number; sixes: number };
  nonStriker: { name: string; runs: number; balls: number; fours: number; sixes: number };
  bowler: { name: string; figures: string; economy: string };
  timeline: Array<{
    seq: number;
    overBall: string;
    badge: string;
    kind: OverBallChip['kind'];
    textEn: string;
    textHi: string;
  }>;
}

export interface FootballGateData {
  id: string;
  sport: 'FOOTBALL';
  variantLabel: { en: string; hi: string };
  depth: 'QUICK' | 'STANDARD' | 'DETAILED';
  venueName: string;
  groundName: string;
  home: {
    teamId: string;
    name: string;
    nameHi: string;
    shortName: string;
    colour: string;
    score: number;
    fouls: number;
    yellows: number;
    reds: number;
  };
  away: {
    teamId: string;
    name: string;
    nameHi: string;
    shortName: string;
    colour: string;
    score: number;
    fouls: number;
    yellows: number;
    reds: number;
  };
  clockSeconds: number;
  periodDurationMinutes: number;
  stoppageMinutes: number;
  halfNumber: number;
  timeline: Array<{
    seq: number;
    minute: string;
    kind: 'goal' | 'yellow' | 'red' | 'foul';
    textEn: string;
    textHi: string;
  }>;
}

export const DESIGN_GATE_CRICKET: CricketGateData = {
  id: 'demo-cricket',
  sport: 'CRICKET',
  variantLabel: { en: 'Box Cricket · 8 overs', hi: 'बॉक्स क्रिकेट · 8 ओवर' },
  depth: 'STANDARD',
  venueName: 'Apex Sports Arena',
  groundName: 'Pitch 1 (Floodlit)',
  battingTeam: {
    teamId: 'ALP',
    name: 'Alpha XI',
    nameHi: 'अल्फा XI',
    shortName: 'ALP',
    colour: '#15803D',
  },
  bowlingTeam: {
    teamId: 'BET',
    name: 'Beta Warriors',
    nameHi: 'बीटा वॉरियर्स',
    shortName: 'BET',
    colour: '#B45309',
  },
  runs: 118,
  wickets: 3,
  oversText: '6.4',
  maxOvers: 8,
  crr: '17.70',
  target: 142,
  runsNeeded: 24,
  ballsLeft: 8,
  rrr: '18.00',
  freeHitActive: true,
  currentOverNumber: 7,
  overBalls: [
    { label: '1', kind: 'run' },
    { label: '4', kind: 'boundary' },
    { label: 'Wd', kind: 'extra' },
    { label: '0', kind: 'dot' },
    { label: 'W', kind: 'wicket' },
    { label: 'Nb+1', kind: 'extra' },
  ],
  striker: { name: 'Arjun K.', runs: 44, balls: 19, fours: 4, sixes: 3 },
  nonStriker: { name: 'Rohan S.', runs: 28, balls: 14, fours: 3, sixes: 1 },
  bowler: { name: 'Vikram P.', figures: '1.4-0-21-1', economy: '12.60' },
  timeline: [
    {
      seq: 42,
      overBall: '6.4',
      badge: 'Nb',
      kind: 'extra',
      textEn: 'Vikram P. to Arjun K., no-ball + 1 leg bye (Free hit active)',
      textHi: 'विक्रम ने अर्जुन को नो-बॉल फेंकी + 1 लेग बाई (फ्री हिट सक्रिय)',
    },
    {
      seq: 41,
      overBall: '6.4',
      badge: 'W',
      kind: 'wicket',
      textEn: 'Neha R. caught by Akash S. off Vikram P. (21 off 11)',
      textHi: 'नेहा को विक्रम ने आकाश के हाथों कैच कराया (21 रन, 11 गेंदें)',
    },
    {
      seq: 40,
      overBall: '6.3',
      badge: '0',
      kind: 'dot',
      textEn: 'Vikram P. to Neha R., dot ball',
      textHi: 'विक्रम की नेहा को डॉट गेंद',
    },
    {
      seq: 39,
      overBall: '6.2',
      badge: 'Wd',
      kind: 'extra',
      textEn: 'Wide down leg side (+1 extra)',
      textHi: 'लेग साइड पर वाइड गेंद (+1 अतिरिक्त)',
    },
    {
      seq: 38,
      overBall: '6.2',
      badge: '4',
      kind: 'boundary',
      textEn: 'Arjun K. drives over extra cover for FOUR runs',
      textHi: 'अर्जुन ने एक्स्ट्रा कवर के ऊपर चौका मारा',
    },
  ],
};

export const DESIGN_GATE_FOOTBALL: FootballGateData = {
  id: 'demo-football',
  sport: 'FOOTBALL',
  variantLabel: { en: 'Football 5-a-Side', hi: 'फ़ुटबॉल 5-ए-साइड' },
  depth: 'DETAILED',
  venueName: 'Apex Sports Arena',
  groundName: 'FIFA Turf Court B',
  home: {
    teamId: 'KRM',
    name: 'Koramangala Strikers',
    nameHi: 'कोरमंगला स्ट्राइकर्स',
    shortName: 'KRM',
    colour: '#1D4ED8',
    score: 3,
    fouls: 2,
    yellows: 1,
    reds: 0,
  },
  away: {
    teamId: 'IND',
    name: 'Indiranagar FC',
    nameHi: 'इंदिरानगर एफसी',
    shortName: 'IND',
    colour: '#DC2626',
    score: 2,
    fouls: 1,
    yellows: 1,
    reds: 0,
  },
  clockSeconds: 14 * 60 + 22,
  periodDurationMinutes: 20,
  stoppageMinutes: 2,
  halfNumber: 1,
  timeline: [
    {
      seq: 18,
      minute: "14'",
      kind: 'goal',
      textEn: 'Goal — Kabir Verma (assist Rohan Das) · Koramangala Strikers',
      textHi: 'गोल — कबीर वर्मा (असिस्ट रोहन दास) · कोरमंगला स्ट्राइकर्स',
    },
    {
      seq: 17,
      minute: "11'",
      kind: 'yellow',
      textEn: 'Yellow card — Karan Gill (Indiranagar FC)',
      textHi: 'येलो कार्ड — करण गिल (इंदिरानगर एफसी)',
    },
    {
      seq: 16,
      minute: "09'",
      kind: 'goal',
      textEn: 'Penalty goal — Ishan Kapoor · Indiranagar FC',
      textHi: 'पेनल्टी गोल — ईशान कपूर · इंदिरानगर एफसी',
    },
    {
      seq: 15,
      minute: "06'",
      kind: 'foul',
      textEn: 'Foul committed by Koramangala Strikers (Team foul #2)',
      textHi: 'कोरमंगला स्ट्राइकर्स द्वारा फ़ाउल (टीम फ़ाउल #2)',
    },
  ],
};

export interface GateMatchSummary {
  id: string;
  sport: string;
  status: 'LIVE' | 'SCHEDULED' | 'COMPLETED';
  venueName: string;
  groundName: string;
  depth: 'QUICK' | 'STANDARD' | 'DETAILED';
  scorerName?: string;
  teamA: { shortName: string; name: string; nameHi: string; score: string; colour: string };
  teamB: { shortName: string; name: string; nameHi: string; score: string; colour: string };
  metaEn: string;
  metaHi: string;
}

export const DESIGN_GATE_MATCHES: GateMatchSummary[] = [
  {
    id: 'demo-cricket',
    sport: 'CRICKET',
    status: 'LIVE',
    venueName: 'Apex Sports Arena',
    groundName: 'Pitch 1 (Floodlit)',
    depth: 'STANDARD',
    scorerName: 'Ravi',
    teamA: {
      shortName: 'ALP',
      name: 'Alpha XI',
      nameHi: 'अल्फा XI',
      score: '118/3 (6.4)',
      colour: '#15803D',
    },
    teamB: {
      shortName: 'BET',
      name: 'Beta Warriors',
      nameHi: 'बीटा वॉरियर्स',
      score: '141/6 (8.0)',
      colour: '#B45309',
    },
    metaEn: 'Need 24 runs off 8 balls · Free hit',
    metaHi: '8 गेंदों पर 24 रन बाकी · फ्री हिट',
  },
  {
    id: 'demo-football',
    sport: 'FOOTBALL',
    status: 'LIVE',
    venueName: 'Apex Sports Arena',
    groundName: 'FIFA Turf Court B',
    depth: 'DETAILED',
    scorerName: 'Ananya',
    teamA: {
      shortName: 'KRM',
      name: 'Koramangala Strikers',
      nameHi: 'कोरमंगला स्ट्राइकर्स',
      score: '3',
      colour: '#1D4ED8',
    },
    teamB: {
      shortName: 'IND',
      name: 'Indiranagar FC',
      nameHi: 'इंदिरानगर एफसी',
      score: '2',
      colour: '#DC2626',
    },
    metaEn: "1st half · 14:22 (+2')",
    metaHi: "पहला हाफ़ · 14:22 (+2')",
  },
  {
    id: 'demo-kabaddi',
    sport: 'KABADDI',
    status: 'SCHEDULED',
    venueName: 'Apex Sports Arena',
    groundName: 'Mat 1',
    depth: 'STANDARD',
    teamA: {
      shortName: 'PUN',
      name: 'Puneri Seven',
      nameHi: 'पुणेरी सेवन',
      score: '—',
      colour: '#EA580C',
    },
    teamB: {
      shortName: 'MUM',
      name: 'U Mumba Club',
      nameHi: 'यू मुंबा क्लब',
      score: '—',
      colour: '#7C3AED',
    },
    metaEn: 'Starts 8:30 PM · 7 vs 7 Pro rules',
    metaHi: 'रात 8:30 बजे · 7 बनाम 7 प्रो नियम',
  },
  {
    id: 'demo-badminton',
    sport: 'BADMINTON',
    status: 'COMPLETED',
    venueName: 'Apex Sports Arena',
    groundName: 'Wood Court 3',
    depth: 'QUICK',
    teamA: {
      shortName: 'MEH',
      name: 'Mehta / Verma',
      nameHi: 'मेहता / वर्मा',
      score: '2 (21-18, 21-19)',
      colour: '#0F766E',
    },
    teamB: {
      shortName: 'SIN',
      name: 'Singh / Gill',
      nameHi: 'सिंह / गिल',
      score: '0',
      colour: '#4338CA',
    },
    metaEn: 'Mehta / Verma won 2-0',
    metaHi: 'मेहता / वर्मा ने 2-0 से जीता',
  },
];

export const DESIGN_GATE_BOOKINGS_READY = [
  {
    bookingId: 'bkg-801',
    slotTime: '8:00 PM – 9:00 PM',
    venueName: 'Apex Sports Arena',
    groundName: 'Pitch 1 (Floodlit)',
    sport: 'CRICKET',
    hostName: 'Rohan S.',
  },
  {
    bookingId: 'bkg-802',
    slotTime: '9:00 PM – 10:00 PM',
    venueName: 'Apex Sports Arena',
    groundName: 'FIFA Turf Court B',
    sport: 'FOOTBALL',
    hostName: 'Vikram N.',
  },
];
