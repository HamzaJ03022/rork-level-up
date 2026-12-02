/**
 * Legal document URLs.
 *
 * The Terms of Service and Privacy Policy are served as HTML by the published
 * Level Up API (the `level-up-api` app), so the links always resolve to real,
 * reachable pages, as App Store / Play Store review requires. Use these same
 * URLs in App Store Connect and Google Play Console.
 */
import { BACKEND_PUBLISHED_URL } from '@/lib/backend';

export const LEGAL_URLS = {
  termsOfService: `${BACKEND_PUBLISHED_URL}/legal/terms`,
  privacyPolicy: `${BACKEND_PUBLISHED_URL}/legal/privacy`,
} as const;
