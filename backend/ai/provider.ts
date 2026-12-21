import OpenAI from "openai";
import { generateGeminiContent, isGeminiAvailable } from "./gemini";

export const AI_TEXT_MODEL = process.env.OPENAI_MODEL || "gpt-6-luna";
export function aiProviderConfigured() {
  return Boolean(process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY || isGeminiAvailable());
}

export async function completeAI(input: {
  system: string; prompt: string; json?: boolean; imageDataUrl?: string;
}): Promise<string> {
  const key = process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  if (key) {
    const client = new OpenAI({ apiKey: key, baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
      timeout: 20_000, maxRetries: 0 });
    const result = await client.chat.completions.create({
      model: AI_TEXT_MODEL,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.imageDataUrl
          ? [{ type: "text", text: input.prompt }, { type: "image_url", image_url: { url: input.imageDataUrl, detail: "low" } }]
          : input.prompt },
      ],
      max_completion_tokens: 1200,
      ...(input.json ? { response_format: { type: "json_object" as const } } : {}),
    });
    const text = result.choices[0]?.message?.content?.trim();
    if (!text || text.length > 12000) throw new Error("AI_RESPONSE_INVALID");
    return text;
  }
  if (isGeminiAvailable()) {
    return generateGeminiContent({ systemInstruction: input.system, prompt: input.prompt,
      maxOutputTokens: 1200, responseMimeType: input.json ? "application/json" : "text/plain",
      imageDataUrl: input.imageDataUrl });
  }
  throw new Error("AI_PROVIDER_UNAVAILABLE");
}
