import type { Metadata } from 'next';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://turfhost.lfvs.in';

export interface SeoMetadataOptions {
  title: string;
  description: string;
  path: string;
  image?: string;
  noIndex?: boolean;
}

/**
 * Generates SEO metadata with canonical URLs, Open Graph, Twitter Cards,
 * and hreflang language alternates (en, hi, x-default).
 */
export function generateSeoMetadata({
  title,
  description,
  path,
  image = '/og-image.png',
  noIndex = false,
}: SeoMetadataOptions): Metadata {
  const canonicalUrl = `${APP_URL}${path}`;
  const imageUrl = image.startsWith('http') ? image : `${APP_URL}${image}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${APP_URL}${path}`,
        hi: `${APP_URL}${path}`,
        'x-default': `${APP_URL}${path}`,
      },
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: 'Turf Host',
      locale: 'en_IN',
      type: 'website',
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
      creator: '@turfhub',
    },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true, 'max-image-preview': 'large' },
  };
}
