import { generateText, type LanguageModel, Output } from 'ai';
import { z } from 'zod';

import { DEFAULT_MODEL_ID } from './ai/models';
import { createModel } from './ai/providers';
import { systemPrompt } from './prompt';

export async function generateFeedback({
  query,
  numQuestions = 3,
  modelId = DEFAULT_MODEL_ID,
  apiKey,
  model: providedModel,
  signal,
}: {
  query: string;
  numQuestions?: number;
  modelId?: string;
  apiKey?: string;
  model?: LanguageModel;
  signal?: AbortSignal;
}): Promise<string[]> {
  signal?.throwIfAborted();
  const model = providedModel ?? createModel(modelId, apiKey);

  const userFeedback = await generateText({
    model,
    abortSignal: signal,
    system: systemPrompt(),
    prompt: `Given the following query from the user, ask some follow up questions to clarify the research direction. Return a maximum of ${numQuestions} questions, but feel free to return less if the original query is clear: <query>${query}</query>`,
    output: Output.object({
      schema: z.object({
        questions: z
          .array(z.string())
          .describe(
            `Follow up questions to clarify the research direction, max of ${numQuestions}`,
          ),
      }),
    }),
  });

  return userFeedback.output.questions.slice(0, numQuestions);
}
