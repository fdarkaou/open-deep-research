import { createOpenAI } from '@ai-sdk/openai';
import { getEncoding, type Tiktoken } from 'js-tiktoken';

import { DEFAULT_MODEL_ID } from './models';
import { RecursiveCharacterTextSplitter } from './text-splitter';

export {
  AI_MODEL_DISPLAY,
  availableModels,
  DEFAULT_MODEL_ID,
  isKnownModel,
  type AIModel,
  type AIModelDisplayInfo,
} from './models';

export function resolveModelId(modelId?: string): string {
  const envOverride = process.env.OPENAI_MODEL?.trim();
  if (envOverride) {
    return envOverride;
  }
  const requested = modelId?.trim();
  return requested || DEFAULT_MODEL_ID;
}

export function resolveOpenAIApiKey(apiKey?: string): string {
  return (
    apiKey?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.OPENAI_KEY?.trim() ||
    ''
  );
}

export function resolveOpenAIBaseURL(): string | undefined {
  const baseURL = process.env.OPENAI_BASE_URL?.trim();
  return baseURL || undefined;
}

export function createModel(modelId?: string, apiKey?: string) {
  const resolvedModelId = resolveModelId(modelId);
  const resolvedApiKey = resolveOpenAIApiKey(apiKey);
  const baseURL = resolveOpenAIBaseURL();

  const client = createOpenAI({
    apiKey: resolvedApiKey,
    ...(baseURL ? { baseURL } : {}),
  });

  // Use Chat Completions for custom OpenAI-compatible gateways (OpenRouter, Ollama, vLLM, Azure)
  return baseURL ? client.chat(resolvedModelId) : client(resolvedModelId);
}

// Token handling
const MIN_CHUNK_SIZE = 140;
let cachedEncoder: Tiktoken | null = null;

function getEncoder(): Tiktoken {
  if (!cachedEncoder) {
    cachedEncoder = getEncoding('o200k_base');
  }
  return cachedEncoder;
}

// Trim prompt to maximum context size in tokens
export function trimPrompt(prompt: string, contextSize = 120_000): string {
  if (!prompt || contextSize <= 0) {
    return '';
  }

  const encoder = getEncoder();
  const length = encoder.encode(prompt).length;
  if (length <= contextSize) {
    return prompt;
  }

  const overflowTokens = length - contextSize;
  // On average ~3 characters per token, estimate the target character length
  const chunkSize = prompt.length - overflowTokens * 3;
  if (chunkSize < MIN_CHUNK_SIZE) {
    return prompt.slice(0, MIN_CHUNK_SIZE);
  }

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize,
    chunkOverlap: 0,
  });
  const trimmedPrompt = splitter.splitText(prompt)[0] ?? '';

  // Guard against splitter returning an identical length string
  if (trimmedPrompt.length >= prompt.length) {
    return trimPrompt(prompt.slice(0, chunkSize), contextSize);
  }

  // Recursively trim until within the context size
  return trimPrompt(trimmedPrompt, contextSize);
}
