export interface Env {
  OPENAI_API_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { userId: string };
};
