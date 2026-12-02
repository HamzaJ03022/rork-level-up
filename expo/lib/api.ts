import { useCallback } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { BACKEND_URL } from '@/lib/backend';
import { convertImageToBase64 } from '@/lib/image-utils';
import type { AIAnalysisResult } from '@/types';

const HAS_CLERK = !!process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

export type GetToken = () => Promise<string | null>;

/** Returns Clerk's getToken when sign-in is configured, else a function that resolves null. */
export function useApiToken(): GetToken {
  let getToken: GetToken | null = null;
  if (HAS_CLERK) {
    try {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      const auth = useAuth();
      getToken = () => auth.getToken();
    } catch (e) {
      console.warn('[api] Clerk not available:', e);
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback(async () => (getToken ? getToken() : null), [getToken]);
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown, getToken: GetToken): Promise<T> {
  const token = await getToken().catch(() => null);
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    console.error('[api] network error', path, e);
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }

  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) {
    if (__DEV__) console.log(`api_error path=${path} status=${res.status}`);
    const message =
      data?.error ??
      (res.status === 401 ? 'Please sign in again to use AI features.' : 'Something went wrong. Please try again.');
    throw new ApiError(message, res.status);
  }
  return data;
}

/**
 * Shrinks a local photo to at most 1024px wide and returns a JPEG data URL,
 * so uploads stay small and fast. Falls back to the original image.
 */
export async function photoToDataUrl(uri: string): Promise<string> {
  try {
    const context = ImageManipulator.manipulate(uri);
    context.resize({ width: 1024 });
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
    if (saved.base64) return `data:image/jpeg;base64,${saved.base64}`;
  } catch (e) {
    console.warn('[api] resize failed, sending original photo', Platform.OS, e);
  }
  const base64 = await convertImageToBase64(uri);
  return base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

export type AppearanceAnalysis = AIAnalysisResult & { analysisDate: string };

export function analyzeAppearance(
  input: { facePhotoBase64?: string; bodyPhotoBase64?: string; userGoals?: string[]; currentRoutines?: string[] },
  getToken: GetToken
) {
  return post<AppearanceAnalysis>('/ai/analyze-appearance', input, getToken);
}

export interface HaircutResponse {
  faceShape: string;
  hairType: string;
  hairLength: string;
  suggestions: { faceShapeDescription: string; haircuts: unknown[] };
  aiExplanation: string;
  analysisDate: string;
}

export function analyzeHaircut(photoBase64: string, getToken: GetToken) {
  return post<HaircutResponse>('/haircut/analyze', { photoBase64 }, getToken);
}

export interface BeardResponse {
  faceShape: string;
  beardDensity: string;
  currentStyle: string;
  suggestions: { faceShapeDescription: string; beardStyles: unknown[] };
  aiExplanation: string;
  analysisDate: string;
}

export function analyzeBeard(photoBase64: string, getToken: GetToken) {
  return post<BeardResponse>('/beard/analyze', { photoBase64 }, getToken);
}

export function chatWithCoach(
  input: {
    messages: { role: 'user' | 'assistant'; content: string }[];
    context?: { userGoals?: string[]; currentRoutines?: string[]; recentAnalysis?: unknown };
  },
  getToken: GetToken
) {
  return post<{ message: string }>('/ai/chat', input, getToken);
}
