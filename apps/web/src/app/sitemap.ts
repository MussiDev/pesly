import type { MetadataRoute } from 'next';
import { landingAddresses } from '@/features/landing/landing-metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = landingAddresses();
  return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
}
