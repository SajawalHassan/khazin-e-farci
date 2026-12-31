import {
  generateTranslationWithFallback,
  TranslationGenerationError,
  type GeneratorDeps,
} from "@/lib/translations/gemini";
import { MAX_CUSTOM_TEXT_INPUT_CHARS } from "./config";
import {
  ScriptConversionModelSchema,
  type ScriptConversionModelResponse,
} from "./schema";
import {
  buildScriptConversionPrompt,
  SCRIPT_CONVERSION_RESPONSE_JSON_SCHEMA,
} from "./script-conversion-prompt";
import { isPersianOrUrduScriptText } from "./script";

export type ScriptConversionResult =
  | { status: 200; body: { status: "ready"; text: string } }
  | {
      status: 422 | 502;
      body: { status: "failed"; error: string; retryable: boolean };
    };

export type ScriptConversionServiceDeps = {
  generate?: (
    input: { system: string; user: string },
    deps?: GeneratorDeps,
  ) => Promise<{ model: string; response: ScriptConversionModelResponse }>;
  generateDeps?: GeneratorDeps;
};

export async function convertScriptToPersian(
  input: { text: string },
  deps: ScriptConversionServiceDeps = {},
): Promise<ScriptConversionResult> {
  if (input.text.trim().length === 0) {
    return { status: 422, body: { status: "failed", error: "empty_text", retryable: false } };
  }
  if (input.text.length > MAX_CUSTOM_TEXT_INPUT_CHARS) {
    return { status: 422, body: { status: "failed", error: "too_many_chars", retryable: false } };
  }
  if (isPersianOrUrduScriptText(input.text)) {
    return { status: 200, body: { status: "ready", text: input.text } };
  }

  const prompt = buildScriptConversionPrompt(input.text);
  const validateConverted = (parsed: ScriptConversionModelResponse): ScriptConversionModelResponse => {
    const text = parsed.text.replace(/\r\n?/g, "\n").trim();
    if (!isPersianOrUrduScriptText(text)) {
      throw new TranslationGenerationError(
        "invalid_script_conversion",
        "Conversion output is not Persian or Urdu script",
        true,
      );
    }
    return parsed;
  };

  try {
    let response: ScriptConversionModelResponse;
    if (deps.generate) {
      const result = await deps.generate(prompt, deps.generateDeps);
      response = result.response;
    } else {
      const result = await generateTranslationWithFallback<
        ScriptConversionModelResponse,
        ScriptConversionModelResponse
      >(
        {
          ...prompt,
          responseSchema: ScriptConversionModelSchema,
          jsonSchema: SCRIPT_CONVERSION_RESPONSE_JSON_SCHEMA,
          validate: validateConverted,
        },
        deps.generateDeps,
      );
      response = result.response;
    }

    const text = response.text.replace(/\r\n?/g, "\n").trim();
    if (!isPersianOrUrduScriptText(text)) {
      throw new TranslationGenerationError(
        "invalid_script_conversion",
        "Conversion output is not Persian or Urdu script",
        false,
      );
    }
    return { status: 200, body: { status: "ready", text } };
  } catch (error) {
    const code = error instanceof TranslationGenerationError ? error.code : "generation_failed";
    const retryable = !(error instanceof TranslationGenerationError) || error.retryable;
    return { status: 502, body: { status: "failed", error: code, retryable } };
  }
}