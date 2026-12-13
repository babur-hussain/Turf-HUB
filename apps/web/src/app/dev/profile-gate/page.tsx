import React from 'react';
import { notFound } from 'next/navigation';
import {
  ShareCardRenderer,
  type ShareCardFormat,
  type ShareCardKind,
  type ShareCardLang,
  type ShareCardTheme,
} from '@/components/profile/ShareCardRenderer';

interface PageProps {
  searchParams: {
    kind?: string;
    format?: string;
    theme?: string;
    lang?: string;
  };
}

export default function ProfileShareCardGatePage({ searchParams }: PageProps) {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  const kind: ShareCardKind = searchParams.kind === 'result' ? 'result' : 'performance';
  const format: ShareCardFormat = searchParams.format === 'story' ? 'story' : 'square';
  const theme: ShareCardTheme = searchParams.theme === 'dark' ? 'dark' : 'light';
  const lang: ShareCardLang = searchParams.lang === 'hi' ? 'hi' : 'en';
  const isHi = lang === 'hi';

  return (
    <main style={{ margin: 0, padding: 0, overflow: 'hidden' }}>
      <ShareCardRenderer
        kind={kind}
        format={format}
        theme={theme}
        lang={lang}
        playerName={isHi ? 'Arjun K.' : 'Arjun Kulkarni'}
        sportLabel={isHi ? 'बॉक्स क्रिकेट · 8 ओवर' : 'Box Cricket · 8 overs'}
        venueLabel={isHi ? 'एपेक्स स्पोर्ट्स एरीना, बेंगलुरु' : 'Apex Sports Arena, Bengaluru'}
        dateLabel={isHi ? '14 नव॰ 2026 · 19:30 IST' : '14 Nov 2026 · 19:30 IST'}
        teamA={{
          name: 'Alpha XI',
          shortName: 'ALP',
          colour: '#11833B',
          score: '145/4',
        }}
        teamB={{
          name: 'Beta Warriors',
          shortName: 'BET',
          colour: '#1D4ED8',
          score: '141/6',
        }}
        resultText={isHi ? 'Alpha XI 4 रन से जीती' : 'Alpha XI won by 4 runs'}
        headlineMetric={isHi ? '68* (31 गेंद)' : '68* (31)'}
        headlineSubtext={
          isHi
            ? 'स्ट्राइक रेट 219.3 · 6×4, 4×6 · 1/18 (2.0 ओवर)'
            : 'SR 219.3 · 6×4, 4×6 · 1/18 (2.0 overs)'
        }
        detailLine={
          isHi
            ? 'Alpha XI 145/4 ने Beta Warriors 141/6 को 4 रन से हराया'
            : 'Alpha XI 145/4 beat Beta Warriors 141/6 by 4 runs'
        }
        highlightNote={
          isHi
            ? 'प्रमुख पल: छठे ओवर में छक्का लगाकर 50* पूरे किए'
            : 'Key moment: SIX over deep mid-wicket to reach 50* in over 6'
        }
        verifiedLabel={isHi ? 'टर्फ़ पर सत्यापित' : 'Verified at venue'}
      />
    </main>
  );
}
