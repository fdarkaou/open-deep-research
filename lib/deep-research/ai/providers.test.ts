import { getEncoding } from 'js-tiktoken';
import { afterEach, describe, expect, it } from 'vitest';

import { availableModels, DEFAULT_MODEL_ID, isKnownModel } from './models';
import {
  createModel,
  resolveModelId,
  resolveOpenAIApiKey,
  resolveOpenAIBaseURL,
  trimPrompt,
} from './providers';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('models catalog', () => {
  it('exposes current 2026 OpenAI models and a valid default', () => {
    const ids = availableModels.map(m => m.id);
    expect(ids).toEqual(['gpt-5-mini', 'gpt-5', 'gpt-4.1-mini', 'o4-mini']);
    expect(isKnownModel(DEFAULT_MODEL_ID)).toBe(true);
    expect(isKnownModel('unknown-model')).toBe(false);
  });
});

describe('provider configuration resolution', () => {
  it('prefers explicit apiKey, then OPENAI_API_KEY, then OPENAI_KEY', () => {
    process.env.OPENAI_API_KEY = 'env-primary-key';
    process.env.OPENAI_KEY = 'env-legacy-key';

    expect(resolveOpenAIApiKey('cookie-key')).toBe('cookie-key');
    expect(resolveOpenAIApiKey()).toBe('env-primary-key');

    delete process.env.OPENAI_API_KEY;
    expect(resolveOpenAIApiKey()).toBe('env-legacy-key');
  });

  it('supports OPENAI_BASE_URL and OPENAI_MODEL env overrides', () => {
    process.env.OPENAI_BASE_URL = 'https://openrouter.ai/api/v1';
    process.env.OPENAI_MODEL = 'anthropic/claude-sonnet-4';

    expect(resolveOpenAIBaseURL()).toBe('https://openrouter.ai/api/v1');
    expect(resolveModelId('gpt-5-mini')).toBe('anthropic/claude-sonnet-4');

    const model = createModel('gpt-5-mini', 'test-key');
    expect(model.modelId).toBe('anthropic/claude-sonnet-4');
    expect(model.provider).toBe('openai.chat');
  });

  it('falls back to requested model or default when OPENAI_MODEL is unset', () => {
    delete process.env.OPENAI_MODEL;
    delete process.env.OPENAI_BASE_URL;

    expect(resolveModelId('o4-mini')).toBe('o4-mini');
    expect(resolveModelId()).toBe(DEFAULT_MODEL_ID);
    expect(resolveOpenAIBaseURL()).toBeUndefined();

    const model = createModel('gpt-5', 'test-key');
    expect(model.modelId).toBe('gpt-5');
  });
});

describe('trimPrompt', () => {
  it('returns empty string for empty input or non-positive contextSize', () => {
    expect(trimPrompt('')).toBe('');
    expect(trimPrompt('hello world', 0)).toBe('');
    expect(trimPrompt('hello world', -10)).toBe('');
  });

  it('returns prompt unchanged when within token limit', () => {
    const shortPrompt = 'Analyze electric vehicle battery supply chains.';
    expect(trimPrompt(shortPrompt, 100)).toBe(shortPrompt);
  });

  it('trims long prompts below the requested token budget', () => {
    const encoder = getEncoding('o200k_base');
    const paragraph =
      'Deep research aggregates primary sources, benchmarks, pricing tables, and architectural tradeoffs across multiple rounds of search.\n\n';
    const longPrompt = paragraph.repeat(40);
    const maxTokens = 120;

    expect(encoder.encode(longPrompt).length).toBeGreaterThan(maxTokens);

    const trimmed = trimPrompt(longPrompt, maxTokens);
    expect(trimmed.length).toBeGreaterThan(0);
    expect(trimmed.length).toBeLessThan(longPrompt.length);
    expect(encoder.encode(trimmed).length).toBeLessThanOrEqual(maxTokens);
  });

  it('handles very small context budgets without infinite recursion', () => {
    const prompt = 'word '.repeat(200);
    const trimmed = trimPrompt(prompt, 5);
    expect(trimmed.length).toBe(140);
  });
});
