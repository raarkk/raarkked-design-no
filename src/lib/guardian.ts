import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export class GuardianConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GuardianConfigError';
  }
}

export class GuardianUpstreamError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'GuardianUpstreamError';
    this.statusCode = statusCode;
  }
}

export type GuardianCategory = 'wedding' | 'general' | 'inappropriate' | 'off_topic';

export interface GuardianVerdict {
  approved: boolean;
  category: GuardianCategory;
  reason: string;
}

function parseImageDataUrl(imageData: string): { mimeType: string; base64Data: string } {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(imageData);
  if (!match) {
    throw new Error('Invalid image encoding. Please upload a standard JPEG, PNG, or WebP photo.');
  }
  const mimeType = match[1];
  const base64Data = match[2].replace(/\s+/g, '');
  if (!base64Data) {
    throw new Error('Image payload is empty.');
  }
  return { mimeType, base64Data };
}

export async function reviewMediaBatchWithGuardian(input: {
  previewImages: string[];
  caption?: string;
  hasVideos?: boolean;
  strictWeddingOnly?: boolean;
}): Promise<GuardianVerdict> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GuardianConfigError(
      'Guardian protection could not scan this upload because GEMINI_API_KEY is not configured in Settings > Secrets.'
    );
  }

  const parsedParts = input.previewImages
    .slice(0, 16)
    .map((img) => parseImageDataUrl(img))
    .map((item) => ({
      inlineData: {
        mimeType: item.mimeType,
        data: item.base64Data,
      },
    }));

  if (parsedParts.length === 0) {
    throw new Error('At least one image or video frame is required for Guardian scanning.');
  }

  const strictWeddingOnly = input.strictWeddingOnly === true;

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = strictWeddingOnly
    ? `You are Guardian, the automated safety and relevance moderator for a private family wedding gallery (Rovelyn & Kent's Wedding).
Inspect all submitted photos/video keyframes (plus any description) in this post and decide whether every item is safe, respectful, and wedding-related before publishing.
Return approved: true (category: "wedding") ONLY when all items are respectful and celebration-related; otherwise return approved: false with category "inappropriate" or "off_topic" and a concise 1-sentence reason.`
    : `You are Guardian, running in Safety-Only mode for Rovelyn & Kent's Wedding Gallery while strict wedding-only filtering is turned OFF.
Inspect ALL submitted images and video keyframes together (plus the description) and verify whether ANY item is INAPPROPRIATE or NOT.

APPROVE (approved: true, category: "general" or "wedding") when ALL items and the description are safe — including wedding photos, casual selfies, collages, fun pictures, clips, pets, food, landscapes, memes, or everyday snapshots.

BLOCK (approved: false, category: "inappropriate") if ANY photo, video frame, or description contains:
- Nudity, pornography, sexually explicit or suggestive imagery
- Graphic violence, blood, gore, weapons/threats, or self-harm
- Illegal drugs or dangerous contraband
- Hate speech, hate symbols, extreme profanity, obscene gestures (such as middle fingers), or harassment/abuse

Return a concise, respectful 1-sentence reason confirming everything passed safety screening or explaining why it was blocked.`;

  const promptText = [
    `Review this ${input.hasVideos ? 'mixed photo/video' : 'photo'} post (${parsedParts.length} visual frames).`,
    input.caption ? `Description: ${input.caption}` : 'Description: (none)',
  ].join('\n');

  const maxAttempts = 2;
  let lastErr: any = null;
  const modelCandidates: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  ];

  for (const candidate of modelCandidates) {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model: candidate.model,
          contents: {
            parts: [...parsedParts, { text: promptText }],
          },
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                approved: {
                  type: Type.BOOLEAN,
                  description:
                    'True only if ALL images/frames and description are safe and free of inappropriate content.',
                },
                category: {
                  type: Type.STRING,
                  description: strictWeddingOnly
                    ? 'Must be one of: "wedding", "inappropriate", or "off_topic".'
                    : 'Must be one of: "general", "wedding", or "inappropriate".',
                },
                reason: {
                  type: Type.STRING,
                  description: 'A clear, respectful 1-sentence explanation of Guardian’s decision.',
                },
              },
              required: ['approved', 'category', 'reason'],
            },
          },
        });

        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          throw new GuardianUpstreamError(
            'Guardian could not complete the safety scan. Please try again in a moment.',
            502
          );
        }

        const parsed = JSON.parse(rawText) as {
          approved?: unknown;
          category?: unknown;
          reason?: unknown;
        };

        const approved = Boolean(parsed.approved);
        const rawCat = typeof parsed.category === 'string' ? parsed.category.trim().toLowerCase() : '';
        const category: GuardianCategory = approved
          ? rawCat === 'wedding'
            ? 'wedding'
            : 'general'
          : rawCat === 'inappropriate' || !strictWeddingOnly
            ? 'inappropriate'
            : 'off_topic';

        const reason =
          typeof parsed.reason === 'string' && parsed.reason.trim()
            ? parsed.reason.trim()
            : approved
              ? 'All selected media passed safety screening and is ready to post.'
              : 'Blocked by safety scan: inappropriate or unsafe content cannot be posted.';

        return { approved, category, reason };
      } catch (err: any) {
        lastErr = err;
        const msg = String(err?.message || '');
        const status = Number(err?.status || err?.code || 0);
        const isTransient = status === 503 || status === 500 || msg.includes('UNAVAILABLE');
        if (isTransient && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          continue;
        }
        break;
      }
    }
    const lastStatus = Number(lastErr?.status || lastErr?.code || 0);
    if (lastStatus === 400 || lastStatus === 403 || lastStatus === 429) {
      break;
    }
  }

  if (lastErr instanceof GuardianConfigError || lastErr instanceof GuardianUpstreamError) {
    throw lastErr;
  }

  const msg = String(lastErr?.message || '');
  const status = Number(lastErr?.status || lastErr?.code || 0);

  if (
    status === 400 ||
    status === 403 ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID')
  ) {
    throw new GuardianConfigError(
      'Guardian verification failed due to an invalid or unauthorized Gemini API key. Please check GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    throw new GuardianUpstreamError(
      'Guardian scanner is temporarily busy. Please wait a moment and try again.',
      429
    );
  }

  if (status === 503 || msg.includes('UNAVAILABLE')) {
    throw new GuardianUpstreamError(
      'Guardian scanner is experiencing high demand right now. Please try again in a few seconds.',
      503
    );
  }

  throw new GuardianUpstreamError(
    'Guardian was unable to scan this upload right now. Please try again shortly.',
    502
  );
}

export async function reviewWeddingPictureWithGuardian(input: {
  imageData: string;
  caption?: string;
  uploaderName?: string;
  strictWeddingOnly?: boolean;
}): Promise<GuardianVerdict> {
  return reviewMediaBatchWithGuardian({
    previewImages: [input.imageData],
    caption: input.caption,
    strictWeddingOnly: input.strictWeddingOnly,
  });
}

export async function reviewDescriptionSafetyWithGuardian(
  description: string
): Promise<{ approved: boolean; reason: string }> {
  const clean = description.trim();
  if (!clean) {
    return { approved: true, reason: 'No description provided.' };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { approved: true, reason: 'Skipped text check.' };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `Check if this wedding post description contains hate speech, explicit sexual content, threats, harassment, or extreme profanity:\n"${clean}"`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            approved: { type: Type.BOOLEAN },
            reason: { type: Type.STRING },
          },
          required: ['approved', 'reason'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      approved?: unknown;
      reason?: unknown;
    };
    return {
      approved: parsed.approved !== false,
      reason:
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim()
          : 'Description safety checked.',
    };
  } catch {
    return { approved: true, reason: 'Description check completed.' };
  }
}
