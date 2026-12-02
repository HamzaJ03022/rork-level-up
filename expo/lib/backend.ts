/**
 * Level Up API addresses (the `level-up-api` server app in this project).
 * Development builds talk to the preview server, store builds to the published one.
 */
export const BACKEND_PREVIEW_URL = 'https://u8t2chivmflq9ctcbor28-level-up-api.rork.live';
export const BACKEND_PUBLISHED_URL = 'https://level-up-bro-app.rork.app';

export const BACKEND_URL = __DEV__ ? BACKEND_PREVIEW_URL : BACKEND_PUBLISHED_URL;
