export type GateLang = 'en' | 'hi';
export type GateTheme = 'light' | 'dark';
export type GateSport = 'cricket' | 'football';

export interface StatCellFixture {
  key: string;
  label: { en: string; hi: string };
  explanation: { en: string; hi: string };
  value: string;
  coverage: { counted: number; total: number };
  minDepthNote?: { en: string; hi: string };
}

export interface PersonalBestFixture {
  id: string;
  label: { en: string; hi: string };
  value: string;
  context: { en: string; hi: string };
  matchId: string;
}

export interface AchievementFixture {
  key: string;
  title: { en: string; hi: string };
  detail: { en: string; hi: string };
  earnedLabel: { en: string; hi: string };
  matchId: string;
}

export interface HistoryMatchFixture {
  matchId: string;
  sport: GateSport | 'badminton';
  sportLabel: { en: string; hi: string };
  variantLabel: { en: string; hi: string };
  depth: 'QUICK' | 'STANDARD' | 'DETAILED';
  result: 'WIN' | 'LOSS' | 'DRAW';
  resultLabel: { en: string; hi: string };
  verification: 'VERIFIED_BOOKING' | 'UNLINKED';
  venueName: { en: string; hi: string };
  city: { en: string; hi: string };
  dateLabel: { en: string; hi: string };
  teamName: string;
  teamShort: string;
  teamColour: string;
  opponentName: string;
  opponentShort: string;
  opponentColour: string;
  teamScoreText: string;
  opponentScoreText: string;
  personalLine: { en: string; hi: string };
  statsBreakdown: Array<{ label: { en: string; hi: string }; value: string }>;
  highlights: Array<{ en: string; hi: string }>;
}

export const GATE_PROFILE = {
  fullName: 'Arjun Kulkarni',
  initialsName: 'Arjun K.',
  handle: 'arjunk',
  memberSince: { en: 'Member since Jan 2025 · 2 yrs', hi: 'जनवरी 2025 से सदस्य · 2 वर्ष' },
  city: { en: 'Bengaluru', hi: 'बेंगलुरु' },
  verifiedCountLabel: { en: 'Verified at venue', hi: 'टर्फ़ पर सत्यापित' },
  totalSports: 3,
};

export const GATE_SPORT_STATS: Record<
  GateSport,
  {
    sportLabel: { en: string; hi: string };
    matchesPlayed: number;
    wins: number;
    heroMetricLabel: { en: string; hi: string };
    heroMetricValue: string;
    heroSecondary: { en: string; hi: string };
    form: Array<'W' | 'L' | 'D'>;
    stats: StatCellFixture[];
    personalBests: PersonalBestFixture[];
  }
> = {
  cricket: {
    sportLabel: { en: 'Cricket', hi: 'क्रिकेट' },
    matchesPlayed: 17,
    wins: 12,
    heroMetricLabel: { en: 'Total runs', hi: 'कुल रन' },
    heroMetricValue: '482',
    heroSecondary: { en: '17 matches · 12 wins', hi: '17 मैच · 12 जीत' },
    form: ['W', 'W', 'L', 'W', 'W', 'W'],
    stats: [
      {
        key: 'battingAverage',
        label: { en: 'Batting average', hi: 'बल्लेबाज़ी औसत' },
        explanation: {
          en: 'Runs per dismissal (not-outs counted)',
          hi: 'प्रति आउट रन (नाबाद शामिल)',
        },
        value: '34.43',
        coverage: { counted: 14, total: 17 },
      },
      {
        key: 'strikeRate',
        label: { en: 'Strike rate', hi: 'स्ट्राइक रेट' },
        explanation: { en: 'Runs scored per 100 balls', hi: 'प्रति 100 गेंदों पर रन' },
        value: '148.3',
        coverage: { counted: 14, total: 17 },
      },
      {
        key: 'wickets',
        label: { en: 'Wickets', hi: 'विकेट' },
        explanation: { en: 'Total dismissals taken', hi: 'कुल लिए गए विकेट' },
        value: '19',
        coverage: { counted: 11, total: 17 },
      },
      {
        key: 'economy',
        label: { en: 'Economy', hi: 'इकोनॉमी' },
        explanation: { en: 'Runs conceded per over', hi: 'प्रति ओवर दिए गए रन' },
        value: '7.40',
        coverage: { counted: 11, total: 17 },
      },
      {
        key: 'catches',
        label: { en: 'Catches', hi: 'कैच' },
        explanation: {
          en: 'Tracked in Detailed depth matches',
          hi: 'केवल विस्तृत (Detailed) मैचों में दर्ज',
        },
        value: '5',
        coverage: { counted: 8, total: 17 },
        minDepthNote: { en: 'Detailed depth', hi: 'विस्तृत गहराई' },
      },
    ],
    personalBests: [
      {
        id: 'pb-high-score',
        label: { en: 'Highest score', hi: 'सर्वाधिक स्कोर' },
        value: '68* (31)',
        context: {
          en: 'vs Beta Warriors · Apex Arena · 14 Nov',
          hi: 'बनाम बीटा वॉरियर्स · एपेक्स एरीना · 14 नव॰',
        },
        matchId: 'match-cricket-01',
      },
      {
        id: 'pb-best-bowling',
        label: { en: 'Best bowling', hi: 'सर्वश्रेष्ठ गेंदबाज़ी' },
        value: '4/14 (3.0)',
        context: {
          en: 'vs Koramangala XI · Kicks Turf · 02 Nov',
          hi: 'बनाम कोरमंगला XI · किक्स टर्फ़ · 02 नव॰',
        },
        matchId: 'match-cricket-01',
      },
    ],
  },
  football: {
    sportLabel: { en: 'Football', hi: 'फ़ुटबॉल' },
    matchesPlayed: 14,
    wins: 9,
    heroMetricLabel: { en: 'Total goals', hi: 'कुल गोल' },
    heroMetricValue: '19',
    heroSecondary: { en: '14 matches · 9 wins', hi: '14 मैच · 9 जीत' },
    form: ['W', 'D', 'W', 'L', 'W'],
    stats: [
      {
        key: 'goalsPerMatch',
        label: { en: 'Goals per match', hi: 'प्रति मैच गोल' },
        explanation: {
          en: 'Summed goals over attributed matches',
          hi: 'दर्ज मैचों में प्रति मैच औसत गोल',
        },
        value: '1.36',
        coverage: { counted: 14, total: 14 },
      },
      {
        key: 'assists',
        label: { en: 'Assists', hi: 'असिस्ट' },
        explanation: { en: 'Final passes leading to goals', hi: 'गोल में सहायक अंतिम पास' },
        value: '11',
        coverage: { counted: 10, total: 14 },
      },
      {
        key: 'cleanSheets',
        label: { en: 'Clean sheets', hi: 'क्लीन शीट' },
        explanation: {
          en: 'Matches finished with 0 goals conceded',
          hi: 'बिना गोल खाए पूरे किए गए मैच',
        },
        value: '4',
        coverage: { counted: 14, total: 14 },
      },
      {
        key: 'yellowCards',
        label: { en: 'Discipline (Yellow)', hi: 'येलो कार्ड' },
        explanation: { en: 'Cautions across recorded matches', hi: 'दर्ज मैचों में चेतावनी कार्ड' },
        value: '1',
        coverage: { counted: 10, total: 14 },
      },
    ],
    personalBests: [
      {
        id: 'pb-hattrick',
        label: { en: 'Most goals in a match', hi: 'एक मैच में सर्वाधिक गोल' },
        value: '3 goals',
        context: {
          en: 'vs Indiranagar FC · Play Arena · 18 Oct',
          hi: 'बनाम इंदिरानगर FC · प्ले एरीना · 18 अक्टू॰',
        },
        matchId: 'match-football-01',
      },
    ],
  },
};

export const GATE_ACHIEVEMENTS: AchievementFixture[] = [
  {
    key: 'FIRST_FIFTY',
    title: { en: 'First fifty', hi: 'पहला अर्धशतक' },
    detail: { en: '50+ runs scored in a single innings', hi: 'एक पारी में 50+ रन बनाए' },
    earnedLabel: { en: '14 Nov · Apex Arena', hi: '14 नव॰ · एपेक्स एरीना' },
    matchId: 'match-cricket-01',
  },
  {
    key: 'MATCHES_AT_THREE_VENUES',
    title: { en: 'Played at 3 turfs', hi: '3 टर्फ़ पर खेले' },
    detail: {
      en: 'Recorded claimed matches at three distinct venues',
      hi: 'तीन अलग-अलग टर्फ़ वेन्यू पर मैच दर्ज',
    },
    earnedLabel: { en: '02 Nov · Kicks On Grass', hi: '02 नव॰ · किक्स ऑन ग्रास' },
    matchId: 'match-cricket-01',
  },
  {
    key: 'FIRST_CLEAN_SHEET',
    title: { en: 'First clean sheet', hi: 'पहली क्लीन शीट' },
    detail: { en: 'Completed a 5v5 match conceding 0 goals', hi: 'बिना गोल खाए 5v5 मैच जीता' },
    earnedLabel: { en: '18 Oct · Play Arena', hi: '18 अक्टू॰ · प्ले एरीना' },
    matchId: 'match-football-01',
  },
];

export const GATE_HISTORY_MATCHES: HistoryMatchFixture[] = [
  {
    matchId: 'match-cricket-01',
    sport: 'cricket',
    sportLabel: { en: 'Box Cricket · 8 ov', hi: 'बॉक्स क्रिकेट · 8 ओवर' },
    variantLabel: { en: 'Detailed depth', hi: 'विस्तृत (Detailed)' },
    depth: 'DETAILED',
    result: 'WIN',
    resultLabel: { en: 'Won by 4 runs', hi: '4 रन से जीत' },
    verification: 'VERIFIED_BOOKING',
    venueName: { en: 'Apex Sports Arena', hi: 'एपेक्स स्पोर्ट्स एरीना' },
    city: { en: 'Bengaluru', hi: 'बेंगलुरु' },
    dateLabel: { en: '14 Nov 2026 · 19:30 IST', hi: '14 नव॰ 2026 · 19:30 IST' },
    teamName: 'Alpha XI',
    teamShort: 'ALP',
    teamColour: '#11833B',
    opponentName: 'Beta Warriors',
    opponentShort: 'BET',
    opponentColour: '#1D4ED8',
    teamScoreText: '145/4 (8.0)',
    opponentScoreText: '141/6 (8.0)',
    personalLine: {
      en: '68* (31 balls) · 1/18 (2.0 ov) · 1 catch',
      hi: '68* (31 गेंद) · 1/18 (2.0 ओवर) · 1 कैच',
    },
    statsBreakdown: [
      { label: { en: 'Batting', hi: 'बल्लेबाज़ी' }, value: '68* off 31 (6×4, 4×6 · SR 219.3)' },
      { label: { en: 'Bowling', hi: 'गेंदबाज़ी' }, value: '2.0-0-18-1 (Econ 9.00)' },
      { label: { en: 'Fielding', hi: 'फ़ील्डिंग' }, value: '1 catch' },
    ],
    highlights: [
      { en: 'SIX! Over deep mid-wicket to bring up 50*', hi: 'छक्का! डीप मिड-विकेट के ऊपर से 50* पूरे' },
      { en: 'WICKET! Clean bowled off-stump in over 6', hi: 'विकेट! छठे ओवर में ऑफ-स्टंप क्लीन बोल्ड' },
    ],
  },
  {
    matchId: 'match-football-01',
    sport: 'football',
    sportLabel: { en: 'Football · 5v5', hi: 'फ़ुटबॉल · 5v5' },
    variantLabel: { en: 'Standard depth', hi: 'मानक (Standard)' },
    depth: 'STANDARD',
    result: 'WIN',
    resultLabel: { en: 'Won 4–1', hi: '4–1 से जीत' },
    verification: 'VERIFIED_BOOKING',
    venueName: { en: 'Play Arena', hi: 'प्ले एरीना' },
    city: { en: 'Bengaluru', hi: 'बेंगलुरु' },
    dateLabel: { en: '18 Oct 2026 · 20:00 IST', hi: '18 अक्टू॰ 2026 · 20:00 IST' },
    teamName: 'HSR Strikers',
    teamShort: 'HSR',
    teamColour: '#15803D',
    opponentName: 'Indiranagar FC',
    opponentShort: 'IND',
    opponentColour: '#D97706',
    teamScoreText: '4',
    opponentScoreText: '1',
    personalLine: { en: '2 goals · 1 assist · 40 min played', hi: '2 गोल · 1 असिस्ट · 40 मि॰ खेले' },
    statsBreakdown: [
      { label: { en: 'Goals', hi: 'गोल' }, value: '2 (14′, 33′)' },
      { label: { en: 'Assists', hi: 'असिस्ट' }, value: '1' },
      { label: { en: 'Cards', hi: 'कार्ड' }, value: '0' },
    ],
    highlights: [
      { en: 'Goal! Bottom corner finish in 33rd minute', hi: 'गोल! 33वें मिनट में सटीक फ़िनिश' },
    ],
  },
  {
    matchId: 'match-badminton-01',
    sport: 'badminton',
    sportLabel: { en: 'Badminton · Singles', hi: 'बैडमिंटन · सिंगल्स' },
    variantLabel: { en: 'Quick depth', hi: 'त्वरित (Quick)' },
    depth: 'QUICK',
    result: 'LOSS',
    resultLabel: { en: 'Lost 1–2', hi: '1–2 से हार' },
    verification: 'UNLINKED',
    venueName: { en: 'Kicks On Grass Courts', hi: 'किक्स ऑन ग्रास कोर्ट्स' },
    city: { en: 'Bengaluru', hi: 'बेंगलुरु' },
    dateLabel: { en: '29 Sep 2026 · 07:30 IST', hi: '29 सितं॰ 2026 · 07:30 IST' },
    teamName: 'Arjun K.',
    teamShort: 'ARJ',
    teamColour: '#0F766E',
    opponentName: 'Rohan S.',
    opponentShort: 'ROH',
    opponentColour: '#475569',
    teamScoreText: '21-18, 17-21, 19-21',
    opponentScoreText: '2 sets',
    personalLine: {
      en: 'Quick score only · Set-level result recorded',
      hi: 'त्वरित स्कोर · केवल सेट परिणाम दर्ज',
    },
    statsBreakdown: [
      { label: { en: 'Depth note', hi: 'गहराई नोट' }, value: 'Quick match (no per-rally stats)' },
    ],
    highlights: [],
  },
];

export const GATE_CLAIM_PREVIEW = {
  code: 'TH-7K4M-9P',
  sportLabel: { en: 'Box Cricket · 8 overs', hi: 'बॉक्स क्रिकेट · 8 ओवर' },
  venueName: { en: 'Apex Sports Arena · Pitch 1', hi: 'एपेक्स स्पोर्ट्स एरीना · पिच 1' },
  dateLabel: { en: '14 Nov 2026 · 19:30 IST', hi: '14 नव॰ 2026 · 19:30 IST' },
  teamsSummary: 'Alpha XI 145/4 vs Beta Warriors 141/6',
  slotLabel: 'Arjun K.',
  slotTeam: 'Alpha XI',
};

export const GATE_COPY = {
  en: {
    myGame: 'My game',
    history: 'Match history',
    claim: 'Claim spot',
    privacy: 'Privacy',
    shareCards: 'Share cards',
    recentForm: 'Recent form',
    breakdown: 'Career breakdown',
    personalBests: 'Personal bests',
    achievements: 'Milestones',
    viewHistory: 'View full match history',
    protectTitle: 'Protect your history',
    protectBody:
      'Link a Google or Apple sign-in so changing your mobile number never loses your scorebook.',
    protectAction: 'Link Google account',
    coverageLabel: (c: number, t: number) => `Based on ${c} of ${t} matches`,
    verifiedTag: 'Verified at venue',
    unlinkedTag: 'Guest claim',
    yourPerformance: 'Your performance',
    keyMoments: 'Key moments',
    sharePerfCard: 'Share performance card',
    hideFromProfile: 'Hide from profile',
    reportMistake: 'Report a mistake',
    claimHeading: 'Claim your spot in this match',
    claimConsentInfo:
      'Adding this match saves it to your personal scorebook. Only you can claim your own spots — TurfHub never auto-links by phone number.',
    claimConfirm: 'Confirm & add to my game',
    claimDecline: 'Not me — decline spot',
    claimCodePlaceholder: 'Enter 8-char claim code',
    privacyHeading: 'Profile & privacy controls',
    visibilityTitle: 'Who can see your profile',
    visPrivate: 'Private — Only you can see your scorebook',
    visLink: 'Link only — Anyone with your unguessable link',
    visPublic: 'Public — Discoverable by your @handle',
    handleLabel: 'Handle (max 2 changes every 90 days)',
    rotateLink: 'Rotate secret link',
    displayAs: 'Display name on shared views',
    shownSections: 'Visible sections',
    toggleSports: 'Sports & career stats',
    toggleAchievements: 'Factual milestones',
    toggleVenues: 'Turfs played at',
    toggleShareCards: 'Allow performance share cards',
    toggleLeaderboard: 'Venue leaderboards (adults only)',
    minorNoticeTitle: 'Child / Minor account safeguard',
    minorNoticeBody:
      'Age is self-declared and unverified. Minor accounts remain Private forever, cannot set a @handle or join leaderboards, and show First name + Initial only.',
    hideAllMatches: 'Hide all matches from my profile',
    exportData: 'Export my data (JSON)',
    deleteAccount: 'Delete account & anonymise',
    sharePreviewTitle: 'Share card preview',
    formatSquare: 'Square 1080×1080',
    formatStory: 'Story 1080×1920',
    hideVenueToggle: 'Hide venue name (show city only)',
    initialsOnlyToggle: 'Use initials only (Arjun K.)',
    verifiedBadge: 'Verified at venue',
    shareResult: 'Match result',
    sharePerf: 'Performance',
  },
  hi: {
    myGame: 'मेरा खेल',
    history: 'मैच इतिहास',
    claim: 'स्पॉट क्लेम',
    privacy: 'गोपनीयता',
    shareCards: 'शेयर कार्ड',
    recentForm: 'हालिया प्रदर्शन',
    breakdown: 'करियर विवरण',
    personalBests: 'व्यक्तिगत सर्वश्रेष्ठ',
    achievements: 'मुख्य उपलब्धियां',
    viewHistory: 'पूरा मैच इतिहास देखें',
    protectTitle: 'अपना इतिहास सुरक्षित रखें',
    protectBody: 'Google या Apple साइन-इन जोड़ें ताकि मोबाइल नंबर बदलने पर भी आपका स्कोरबुक सुरक्षित रहे।',
    protectAction: 'Google खाता जोड़ें',
    coverageLabel: (c: number, t: number) => `${t} में से ${c} मैचों पर आधारित`,
    verifiedTag: 'टर्फ़ पर सत्यापित',
    unlinkedTag: 'अतिथि क्लेम',
    yourPerformance: 'आपका प्रदर्शन',
    keyMoments: 'प्रमुख पल',
    sharePerfCard: 'प्रदर्शन कार्ड शेयर करें',
    hideFromProfile: 'प्रोफ़ाइल से छिपाएं',
    reportMistake: 'त्रुटि की रिपोर्ट करें',
    claimHeading: 'इस मैच में अपना स्थान क्लेम करें',
    claimConsentInfo:
      'यह मैच आपके व्यक्तिगत स्कोरबुक में जुड़ जाएगा। केवल आप ही अपना स्थान जोड़ सकते हैं — फ़ोन नंबर से स्वतः लिंक नहीं होता।',
    claimConfirm: 'पुष्टि करें और मेरे खेल में जोड़ें',
    claimDecline: 'मैं नहीं हूं — अस्वीकार करें',
    claimCodePlaceholder: '8-अक्षर का क्लेम कोड दर्ज करें',
    privacyHeading: 'प्रोफ़ाइल और गोपनीयता नियंत्रण',
    visibilityTitle: 'आपकी प्रोफ़ाइल कौन देख सकता है',
    visPrivate: 'निजी — केवल आप अपना स्कोरबुक देख सकते हैं',
    visLink: 'केवल लिंक — जिसके पास आपका गुप्त लिंक हो',
    visPublic: 'सार्वजनिक — @handle द्वारा खोजा जा सकता है',
    handleLabel: 'हैंडल (90 दिनों में अधिकतम 2 बदलाव)',
    rotateLink: 'नया गुप्त लिंक बनाएं',
    displayAs: 'साझा किए गए कार्ड पर नाम',
    shownSections: 'दिखाई देने वाले अनुभाग',
    toggleSports: 'खेल और करियर आँकड़े',
    toggleAchievements: 'तथ्यात्मक उपलब्धियां',
    toggleVenues: 'खेले गए टर्फ़',
    toggleShareCards: 'प्रदर्शन शेयर कार्ड अनुमति',
    toggleLeaderboard: 'वेन्यू लीडरबोर्ड (केवल वयस्क)',
    minorNoticeTitle: 'नाबालिग खाता सुरक्षा नियम',
    minorNoticeBody:
      'आयु स्व-घोषित है। नाबालिग खाते हमेशा निजी रहते हैं, हैंडल या लीडरबोर्ड का उपयोग नहीं कर सकते, और केवल पहला नाम + उपनाम का पहला अक्षर दिखाते हैं।',
    hideAllMatches: 'प्रोफ़ाइल से सभी मैच छिपाएं',
    exportData: 'मेरा डेटा डाउनलोड करें (JSON)',
    deleteAccount: 'खाता हटाएं और नाम गुप्त करें',
    sharePreviewTitle: 'शेयर कार्ड प्रीव्यू',
    formatSquare: 'स्क्वायर 1080×1080',
    formatStory: 'स्टोरी 1080×1920',
    hideVenueToggle: 'वेन्यू नाम छिपाएं (केवल शहर दिखाएं)',
    initialsOnlyToggle: 'केवल संक्षिप्त नाम (Arjun K.)',
    verifiedBadge: 'टर्फ़ पर सत्यापित',
    shareResult: 'मैच परिणाम',
    sharePerf: 'प्रदर्शन',
  },
} as const;
