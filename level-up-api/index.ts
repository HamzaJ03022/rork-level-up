import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import type { AppEnv } from "./src/env";
import { requireUser } from "./src/auth";
import { AIError, analyzeImage, chatCompletion, parseJsonObject, toDataUrl } from "./src/openai";
import { generateHaircutSuggestions } from "./src/haircut-suggestions";
import { generateBeardSuggestions } from "./src/beard-suggestions";
import { privacyHtml, termsHtml } from "./src/legal";

const app = new Hono<AppEnv>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
    maxAge: 86400,
  })
);

app.get("/", (c) => c.json({ status: "ok", service: "level-up-api" }));
app.get("/ping", (c) => c.json({ ok: true, now: new Date().toISOString() }));

app.get("/legal/terms", (c) => c.html(termsHtml()));
app.get("/legal/privacy", (c) => c.html(privacyHtml()));

// ─── AI ───────────────────────────────────────────────────────────────────────

app.use("/ai/*", requireUser);
app.use("/haircut/*", requireUser);
app.use("/beard/*", requireUser);

const MAX_PHOTO_CHARS = 8_000_000; // ~6 MB image as base64

const strings = z.array(z.string().max(200)).max(30).optional();
const photo = z.string().min(100).max(MAX_PHOTO_CHARS);

async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AIError("Invalid request body.", 400);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new AIError("Invalid request.", 400);
  return parsed.data;
}

type Section = { strengths: string[]; suggestions: string[] };
const emptySection = (): Section => ({ strengths: [], suggestions: [] });
const asSection = (v: unknown): Section | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
  return { strengths: list(o.strengths), suggestions: list(o.suggestions) };
};

const goalsText = (userGoals?: string[], currentRoutines?: string[]) =>
  `${userGoals?.length ? `\n\nUser goals: ${userGoals.join(", ")}` : ""}${
    currentRoutines?.length ? `\n\nCurrent routines: ${currentRoutines.join(", ")}` : ""
  }`;

app.post("/ai/analyze-appearance", async (c) => {
  const input = await readBody(
    c.req.raw,
    z.object({
      facePhotoBase64: photo.optional(),
      bodyPhotoBase64: photo.optional(),
      userGoals: strings,
      currentRoutines: strings,
    })
  );
  const { facePhotoBase64, bodyPhotoBase64, userGoals, currentRoutines } = input;
  if (!facePhotoBase64 && !bodyPhotoBase64) {
    return c.json({ error: "Add at least one photo (face or body) to analyze." }, 400);
  }

  const result = {
    face: emptySection(),
    skin: emptySection(),
    hair: emptySection(),
    body: emptySection(),
    posture: emptySection(),
    priorityAreas: [] as string[],
  };
  const extra = goalsText(userGoals, currentRoutines);

  const facePromise = facePhotoBase64
    ? analyzeImage(
        c.env,
        toDataUrl(facePhotoBase64),
        `You are an expert appearance consultant. Analyze this face photo and provide:
1. Three specific strengths about the person's facial features, skin, and overall appearance
2. Three actionable suggestions for improvement in areas like skincare, grooming, facial hair, hairstyle

Format your response as JSON with this structure:
{
  "face": { "strengths": ["...", "...", "..."], "suggestions": ["...", "...", "..."] },
  "skin": { "strengths": ["...", "...", "..."], "suggestions": ["...", "...", "..."] },
  "hair": { "strengths": ["...", "...", "..."], "suggestions": ["...", "...", "..."] }
}

Be specific, encouraging, and actionable. This is cosmetic feedback only, never medical advice.${extra}`
      )
    : Promise.resolve(null);

  const bodyPromise = bodyPhotoBase64
    ? analyzeImage(
        c.env,
        toDataUrl(bodyPhotoBase64),
        `You are an expert fitness and posture consultant. Analyze this body photo and provide:
1. Three specific strengths about the person's physique, posture, and body composition
2. Three actionable suggestions for improvement in areas like fitness, posture, body composition

Format your response as JSON with this structure:
{
  "body": { "strengths": ["...", "...", "..."], "suggestions": ["...", "...", "..."] },
  "posture": { "strengths": ["...", "..."], "suggestions": ["...", "...", "..."] }
}

Be specific, encouraging, and actionable. This is general fitness feedback only, never medical advice.${extra}`
      )
    : Promise.resolve(null);

  const [faceData, bodyData] = await Promise.all([facePromise, bodyPromise]);
  if (faceData) {
    result.face = asSection(faceData.face) ?? result.face;
    result.skin = asSection(faceData.skin) ?? result.skin;
    result.hair = asSection(faceData.hair) ?? result.hair;
  }
  if (bodyData) {
    result.body = asSection(bodyData.body) ?? result.body;
    result.posture = asSection(bodyData.posture) ?? result.posture;
  }

  try {
    const priority = await chatCompletion(c.env, {
      json: true,
      temperature: 0.3,
      maxTokens: 300,
      messages: [
        { role: "system", content: "You are an expert appearance consultant. Respond ONLY with valid JSON." },
        {
          role: "user",
          content: `Based on this appearance analysis, identify the top 5 priority areas the person should focus on. Return JSON like {"priorityAreas": ["area 1", "area 2", "area 3", "area 4", "area 5"]}

Analysis data:
${JSON.stringify(result)}${extra}`,
        },
      ],
    });
    const areas = parseJsonObject(priority.content).priorityAreas;
    if (Array.isArray(areas)) result.priorityAreas = areas.filter((a): a is string => typeof a === "string");
  } catch (err) {
    console.warn("[analyze-appearance] priority areas fallback:", err instanceof Error ? err.message : err);
  }
  if (result.priorityAreas.length === 0) {
    result.priorityAreas = [
      "Skincare routine",
      "Fitness and strength training",
      "Grooming and styling",
      "Posture improvement",
      "Nutrition and hydration",
    ];
  }

  return c.json({ ...result, analysisDate: new Date().toISOString() });
});

app.post("/ai/chat", async (c) => {
  const { messages, context } = await readBody(
    c.req.raw,
    z.object({
      messages: z
        .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
        .min(1)
        .max(40),
      context: z
        .object({ userGoals: strings, currentRoutines: strings, recentAnalysis: z.unknown().optional() })
        .optional(),
    })
  );

  const system = `You are an expert appearance and self-improvement coach. You provide practical, actionable advice on topics like skincare, fitness, grooming, style, and overall appearance improvement.

Be encouraging, specific, and practical. Focus on achievable steps and scientific backing where applicable. You do not give medical advice; suggest seeing a professional for health concerns.
${context?.userGoals?.length ? `\nUser's goals: ${context.userGoals.join(", ")}` : ""}${
    context?.currentRoutines?.length ? `\nUser's current routines: ${context.currentRoutines.join(", ")}` : ""
  }${context?.recentAnalysis ? `\nUser's recent appearance analysis: ${JSON.stringify(context.recentAnalysis).slice(0, 4000)}` : ""}`;

  const response = await chatCompletion(c.env, {
    messages: [{ role: "system", content: system }, ...messages],
    temperature: 0.7,
    maxTokens: 1000,
  });
  return c.json({ message: response.content, usage: response.usage });
});

app.post("/haircut/analyze", async (c) => {
  const input = await readBody(
    c.req.raw,
    z.object({
      photoBase64: photo,
      faceShape: z.string().max(40).optional(),
      hairType: z.string().max(40).optional(),
      currentHairLength: z.string().max(40).optional(),
    })
  );

  const analysis = await analyzeImage(
    c.env,
    toDataUrl(input.photoBase64),
    `Analyze this person's appearance and provide haircut recommendations.

Please analyze:
1. Face shape (oval, round, square, heart, diamond, or oblong)
2. Hair type (straight, wavy, curly, or coily)
3. Current hair length (short, medium, or long)

Respond with a JSON object in this exact format (use the lowercase values listed above):
{
  "faceShape": "detected face shape",
  "hairType": "detected hair type",
  "hairLength": "detected hair length",
  "explanation": "Brief explanation of why these characteristics were identified"
}`
  );

  const faceShape = String(input.faceShape || analysis.faceShape || "oval").toLowerCase();
  const hairType = String(input.hairType || analysis.hairType || "straight").toLowerCase();
  const hairLength = String(input.currentHairLength || analysis.hairLength || "medium").toLowerCase();

  return c.json({
    faceShape,
    hairType,
    hairLength,
    suggestions: generateHaircutSuggestions(faceShape, hairType, hairLength),
    aiExplanation: typeof analysis.explanation === "string" ? analysis.explanation : "",
    analysisDate: new Date().toISOString(),
  });
});

app.post("/beard/analyze", async (c) => {
  const input = await readBody(
    c.req.raw,
    z.object({
      photoBase64: photo,
      faceShape: z.string().max(40).optional(),
      currentBeardStyle: z.string().max(40).optional(),
      beardDensity: z.string().max(40).optional(),
    })
  );

  const analysis = await analyzeImage(
    c.env,
    toDataUrl(input.photoBase64),
    `Analyze this person's facial hair and provide beard style recommendations.

Please analyze:
1. Face shape (oval, round, square, heart, diamond, or oblong)
2. Beard density (patchy, medium, full, or thick)
3. Current beard style (clean-shaven, stubble, short-beard, medium-beard, full-beard, or goatee)

Respond with a JSON object in this exact format (use the lowercase values listed above):
{
  "faceShape": "detected face shape",
  "beardDensity": "detected beard density",
  "currentStyle": "detected current style",
  "explanation": "Brief explanation of why these characteristics were identified"
}`
  );

  const faceShape = String(input.faceShape || analysis.faceShape || "oval").toLowerCase();
  const beardDensity = String(input.beardDensity || analysis.beardDensity || "medium").toLowerCase();
  const currentStyle = String(input.currentBeardStyle || analysis.currentStyle || "stubble").toLowerCase();

  return c.json({
    faceShape,
    beardDensity,
    currentStyle,
    suggestions: generateBeardSuggestions(faceShape, beardDensity, currentStyle),
    aiExplanation: typeof analysis.explanation === "string" ? analysis.explanation : "",
    analysisDate: new Date().toISOString(),
  });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  if (err instanceof AIError) {
    return c.json({ error: err.message }, err.status as 400 | 429 | 502 | 503);
  }
  console.error("[api] unhandled:", err);
  return c.json({ error: "Something went wrong. Please try again." }, 500);
});

export default app;
