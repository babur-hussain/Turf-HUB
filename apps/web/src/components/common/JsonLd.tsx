/* eslint-disable no-restricted-syntax */
import React from 'react';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';

export interface JsonLdProps {
  data?: Record<string, unknown>;
}

export function JsonLd({ data }: JsonLdProps = {}) {
  if (data) {
    return (
      /* eslint-disable-next-line react/no-danger */
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
      />
    );
  }

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Turf Host',
    url: APP_URL,
    logo: `${APP_URL}/brand/icon.svg`,
    description:
      'India premier multi-tenant platform for sports ground discovery and slot booking.',
    sameAs: [
      'https://twitter.com/turfhub',
      'https://instagram.com/turfhub.in',
      'https://linkedin.com/company/turfhub',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+91-80-45678900',
      contactType: 'customer support',
      areaServed: 'IN',
      availableLanguage: ['en', 'hi'],
    },
  };

  const webSiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Turf Host',
    url: APP_URL,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${APP_URL}/venues?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <>
      {/* eslint-disable-next-line react/no-danger */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      {/* eslint-disable-next-line react/no-danger */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteSchema) }}
      />
    </>
  );
}
