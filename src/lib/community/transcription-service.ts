import { randomUUID } from "node:crypto";
import {
  generateTranslationWithFallback,
  TranslationGenerationError,
  type GeneratorDeps,
  type InlineImage,
} from "@/lib/translations/gemini";
import {
  consumeCustomSubmissionCredits,
  refundCustomSubmissionCredits,
} from "@/lib/translations/rate-limit";
import type { TranslationQuota } from "@/lib/translations/schema";
import { CUSTOM_PHOTO_CREDITS, MAX_IMAGE_BYTES } from "./config";
import { validateImageUpload, type ImageValidationError } from "./image";
import {
  TranscriptionResponseSchema,
  type CustomTranscriptionResult,
  type TranscriptionResponse,
} from "./schema";
import { pgCommunityStore, type CommunityStore } from "./store";
import {
  buildTranscriptionPrompt,
  TRANSCRIPTION_RESPONSE_JSON_SCHEMA,
} from "./transcription-prompt";
import { validateTranscriptionResponse } from "./validate";

export type TranscriptionServiceResult = { status: number; body: CustomTranscriptionResult };

export type TranscriptionServiceDeps = {
  store?: CommunityStore;
  generate?: (
    input: { system: string; user: string; inlineImage?: InlineImage },
    deps?: GeneratorDeps,
  ) => Promise<{ model: string; response: TranscriptionResponse }>;
  generateDeps?: GeneratorDeps;
  now?: () => number;
};

const IMAGE_ERROR_STATUS: Record<ImageValidationError, number> = {
  empty: 400,
  invalid_type: 400,
  invalid_content: 400,
  too_large: 413,
};

export async function transcribeCustomPhoto(
  input: {
    userId: string;
    ip?: string;
    bytes: Uint8Array;
    declaredType: string | null | undefined;
    byteLength?: number;
  },
  deps: TranscriptionServiceDeps = {},
): Promise<TranscriptionServiceResult> {
  const store = deps.store ?? pgCommunityStore;
  const quotaOpts = { ip: input.ip, userId: input.userId, now: deps.now };

  const byteLength = input.byteLength ?? input.bytes.byteLength;
  if (byteLength > MAX_IMAGE_BYTES) {
    return {
      status: IMAGE_ERROR_STATUS.too_large,
      body: { status: "failed", error: "image_too_large", retryable: false },
    };
  }
  const validated = validateImageUpload(input.bytes, input.declaredType, byteLength);
  if (!validated.ok) {
    return {
      status: IMAGE_ERROR_STATUS[validated.error],
      body: {
        status: "failed",
        error: validated.error === "too_large" ? "image_too_large" : "invalid_image",
        retryable: false,
      },
    };
  }

  const decision = await consumeCustomSubmissionCredits(store, quotaOpts, CUSTOM_PHOTO_CREDITS);
  if (!decision.allowed) {
    return {
      status: 429,
      body: {
        status: "failed",
        error: decision.error ?? "rate_limit_exceeded",
        retryable: true,
        quota: decision.quota,
        limitWindow: decision.limitWindow,
        retryAfterSeconds: decision.retryAfterSeconds,
      },
    };
  }

  try {
    const prompt = buildTranscriptionPrompt();
    const inlineImage: InlineImage = {
      mimeType: validated.mimeType,
      data: Buffer.from(input.bytes).toString("base64"),
    };
    let model: string;
    let response: TranscriptionResponse;
    if (deps.generate) {
      const result = await deps.generate({ ...prompt, inlineImage }, deps.generateDeps);
      model = result.model;
      response = result.response;
    } else {
      const result = await generateTranslationWithFallback<TranscriptionResponse, TranscriptionResponse>(
        {
          ...prompt,
          responseSchema: TranscriptionResponseSchema,
          jsonSchema: TRANSCRIPTION_RESPONSE_JSON_SCHEMA,
          inlineImage,
        },
        deps.generateDeps,
      );
      model = result.model;
      response = result.response;
    }

    const checked = validateTranscriptionResponse(response);
    if (!checked.ok) {
      console.info("[community] photo rejected: no Persian text");
      return {
        status: 422,
        body: {
          status: "failed",
          error: "no_persian_text",
          retryable: false,
          quota: decision.quota,
        },
      };
    }

    const draftId = randomUUID();
    await store.createPhotoDraft({ id: draftId, userId: input.userId });
    return {
      status: 200,
      body: {
        status: "ready",
        draftId,
        text: checked.text,
        model,
        quota: decision.quota,
      },
    };
  } catch (error) {
    const code = error instanceof TranslationGenerationError ? error.code : "generation_failed";
    const retryable = !(error instanceof TranslationGenerationError) || error.retryable;
    console.error(`[community] photo transcription failed: ${code}`);
    let quota: TranslationQuota | undefined = decision.quota;
    try {
      quota = await refundCustomSubmissionCredits(store, quotaOpts, CUSTOM_PHOTO_CREDITS);
    } catch (refundError) {
      console.error("[community] transcription credit refund failed", refundError);
    }
    return {
      status: 502,
      body: { status: "failed", error: code, retryable, quota },
    };
  }
}
