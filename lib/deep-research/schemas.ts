import { z } from 'zod';

import { DEFAULT_MODEL_ID } from './ai/models';

export const researchRequestSchema = z.object({
  query: z
    .string({ error: 'Query is required' })
    .trim()
    .min(1, 'Query cannot be empty')
    .max(10_000, 'Query must be at most 10,000 characters'),
  breadth: z
    .number()
    .int('Breadth must be an integer')
    .min(1, 'Breadth must be at least 1')
    .max(10, 'Breadth must be at most 10')
    .default(3),
  depth: z
    .number()
    .int('Depth must be an integer')
    .min(1, 'Depth must be at least 1')
    .max(5, 'Depth must be at most 5')
    .default(2),
  modelId: z
    .string()
    .trim()
    .min(1, 'Model ID cannot be empty')
    .max(128, 'Model ID is too long')
    .default(DEFAULT_MODEL_ID),
});

export type ResearchRequest = z.infer<typeof researchRequestSchema>;

export const feedbackRequestSchema = z.object({
  query: z
    .string({ error: 'Query is required' })
    .trim()
    .min(1, 'Query cannot be empty')
    .max(10_000, 'Query must be at most 10,000 characters'),
  numQuestions: z
    .number()
    .int('numQuestions must be an integer')
    .min(1, 'numQuestions must be at least 1')
    .max(5, 'numQuestions must be at most 5')
    .default(3),
  modelId: z
    .string()
    .trim()
    .min(1, 'Model ID cannot be empty')
    .max(128, 'Model ID is too long')
    .default(DEFAULT_MODEL_ID),
});

export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;

export const keysRequestSchema = z.object({
  openaiKey: z
    .string({ error: 'OpenAI API key is required' })
    .trim()
    .min(1, 'OpenAI API key is required')
    .max(512, 'OpenAI API key is too long'),
  firecrawlKey: z
    .string({ error: 'Firecrawl API key is required' })
    .trim()
    .min(1, 'Firecrawl API key is required')
    .max(512, 'Firecrawl API key is too long'),
});

export type KeysRequest = z.infer<typeof keysRequestSchema>;
