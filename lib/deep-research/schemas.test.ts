import { describe, expect, it } from 'vitest';

import { DEFAULT_MODEL_ID } from './ai/models';
import {
  feedbackRequestSchema,
  keysRequestSchema,
  researchRequestSchema,
} from './schemas';

describe('researchRequestSchema', () => {
  it('applies defaults for breadth, depth, and modelId', () => {
    const parsed = researchRequestSchema.parse({
      query: '  Quantum error correction milestones  ',
    });

    expect(parsed).toEqual({
      query: 'Quantum error correction milestones',
      breadth: 3,
      depth: 2,
      modelId: DEFAULT_MODEL_ID,
    });
  });

  it('accepts valid boundary values', () => {
    expect(
      researchRequestSchema.safeParse({
        query: 'Test query',
        breadth: 1,
        depth: 1,
        modelId: 'o4-mini',
      }).success,
    ).toBe(true);

    expect(
      researchRequestSchema.safeParse({
        query: 'Test query',
        breadth: 10,
        depth: 5,
        modelId: 'anthropic/claude-sonnet-4',
      }).success,
    ).toBe(true);
  });

  it('rejects empty query and out-of-bounds breadth or depth', () => {
    expect(researchRequestSchema.safeParse({ query: '   ' }).success).toBe(
      false,
    );
    expect(
      researchRequestSchema.safeParse({ query: 'ok', breadth: 0 }).success,
    ).toBe(false);
    expect(
      researchRequestSchema.safeParse({ query: 'ok', breadth: 11 }).success,
    ).toBe(false);
    expect(
      researchRequestSchema.safeParse({ query: 'ok', breadth: 2.5 }).success,
    ).toBe(false);
    expect(
      researchRequestSchema.safeParse({ query: 'ok', depth: 0 }).success,
    ).toBe(false);
    expect(
      researchRequestSchema.safeParse({ query: 'ok', depth: 6 }).success,
    ).toBe(false);
  });
});

describe('feedbackRequestSchema', () => {
  it('applies defaults and validates bounds', () => {
    expect(feedbackRequestSchema.parse({ query: 'AI chips' })).toEqual({
      query: 'AI chips',
      numQuestions: 3,
      modelId: DEFAULT_MODEL_ID,
    });

    expect(
      feedbackRequestSchema.safeParse({ query: '', numQuestions: 3 }).success,
    ).toBe(false);
    expect(
      feedbackRequestSchema.safeParse({ query: 'AI chips', numQuestions: 0 })
        .success,
    ).toBe(false);
    expect(
      feedbackRequestSchema.safeParse({ query: 'AI chips', numQuestions: 6 })
        .success,
    ).toBe(false);
  });
});

describe('keysRequestSchema', () => {
  it('trims valid keys and rejects missing or blank keys', () => {
    expect(
      keysRequestSchema.parse({
        openaiKey: '  sk-test-123  ',
        firecrawlKey: '  fc-test-456  ',
      }),
    ).toEqual({
      openaiKey: 'sk-test-123',
      firecrawlKey: 'fc-test-456',
    });

    expect(
      keysRequestSchema.safeParse({
        openaiKey: '   ',
        firecrawlKey: 'fc-test-456',
      }).success,
    ).toBe(false);

    expect(
      keysRequestSchema.safeParse({
        openaiKey: 'sk-test-123',
      }).success,
    ).toBe(false);
  });
});
