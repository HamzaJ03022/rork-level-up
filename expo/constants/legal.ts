/**
 * Legal document URLs.
 *
 * The Terms of Service and Privacy Policy are served as HTML by the app's
 * backend (see backend/hono.ts routes `/legal/terms` and `/legal/privacy`),
 * so the links resolve to real, reachable pages — a hard requirement for
 * App Store / Play Store review.
 */

const getLegalBase = (): string => {
  // Native builds bake the API base URL in at build time.
  const envUrl = process.env.EXPO_PUBLIC_RORK_API_BASE_URL;
  if (envUrl && envUrl.length > 0) return `${envUrl.replace(/\/$/, '')}/api`;

  // Web fallback: same origin serves the backend.
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/api`;
  }

  // Last-resort placeholder (should not happen in real builds).
  return 'https://rork.app/legal';
};

export const LEGAL_URLS = {
  termsOfService: `${getLegalBase()}/legal/terms`,
  privacyPolicy: `${getLegalBase()}/legal/privacy`,
} as const;
