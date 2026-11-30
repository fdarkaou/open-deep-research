import FirecrawlApp from '@mendable/firecrawl-js';
import { generateText, type LanguageModel, Output } from 'ai';
import { compact } from 'lodash-es';
import pLimit, { type LimitFunction } from 'p-limit';
import { z } from 'zod';

import { trimPrompt } from './ai/providers';
import { systemPrompt } from './prompt';

export type ResearchResult = {
  learnings: string[];
  visitedUrls: string[];
};

export type SearchResultItem = {
  url?: string;
  markdown?: string;
};

export type SearchResultPayload = {
  data: SearchResultItem[];
};

export type SearchFn = (
  query: string,
  options: { timeout: number; limit: number },
) => Promise<SearchResultPayload>;

export type SerpQuery = {
  query: string;
  researchGoal: string;
};

export type DeepResearchOptions = {
  query: string;
  breadth?: number;
  depth?: number;
  learnings?: string[];
  visitedUrls?: string[];
  onProgress?: (update: string) => Promise<void> | void;
  model: LanguageModel;
  firecrawlKey?: string;
  signal?: AbortSignal;
  concurrency?: number;
  searchFn?: SearchFn;
};

const DEFAULT_CONCURRENCY_LIMIT = 2;

export function getConcurrencyLimit(override?: number): number {
  if (typeof override === 'number' && Number.isInteger(override) && override >= 1) {
    return override;
  }
  const envValue = Number.parseInt(process.env.CONCURRENCY_LIMIT ?? '', 10);
  if (Number.isInteger(envValue) && envValue >= 1) {
    return envValue;
  }
  return DEFAULT_CONCURRENCY_LIMIT;
}

function createFirecrawlSearch(apiKey?: string): SearchFn {
  const firecrawl = new FirecrawlApp({
    apiKey: apiKey || process.env.FIRECRAWL_KEY || '',
    apiUrl: process.env.FIRECRAWL_BASE_URL || undefined,
  });

  return async (query, options) => {
    const response = await firecrawl.search(query, {
      timeout: options.timeout,
      limit: options.limit,
      scrapeOptions: { formats: ['markdown'] },
    });

    const webItems = Array.isArray(response.web) ? response.web : [];
    const data: SearchResultItem[] = webItems.map(item => {
      const url =
        'url' in item && typeof item.url === 'string'
          ? item.url
          : 'metadata' in item
            ? (item.metadata?.sourceURL ?? item.metadata?.url)
            : undefined;
      const markdown =
        'markdown' in item && typeof item.markdown === 'string'
          ? item.markdown
          : 'description' in item && typeof item.description === 'string'
            ? item.description
            : undefined;
      return { url, markdown };
    });

    return { data };
  };
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}

function createTimeoutAbortSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!parentSignal) {
    return timeoutSignal;
  }
  return AbortSignal.any([parentSignal, timeoutSignal]);
}

// Helper function to format progress messages consistently
const formatProgress = {
  generating: (count: number, query: string) =>
    `Generating up to ${count} SERP queries\n${query}`,

  created: (count: number, queries: string) =>
    `Created ${count} SERP queries\n${queries}`,

  researching: (query: string) => `Researching\n${query}`,

  found: (count: number, query: string) => `Found ${count} results\n${query}`,

  ran: (query: string, count: number) =>
    `Ran "${query}"\n${count} content items found`,

  generated: (count: number, query: string) =>
    `Generated ${count} learnings\n${query}`,
};

async function logProgress(
  message: string,
  onProgress?: (update: string) => Promise<void> | void,
) {
  if (onProgress) {
    await onProgress(message);
  }
}

async function generateSerpQueries({
  query,
  numQueries = 3,
  learnings,
  onProgress,
  model,
  signal,
}: {
  query: string;
  numQueries?: number;
  learnings?: string[];
  onProgress?: (update: string) => Promise<void> | void;
  model: LanguageModel;
  signal?: AbortSignal;
}): Promise<SerpQuery[]> {
  signal?.throwIfAborted();
  await logProgress(formatProgress.generating(numQueries, query), onProgress);

  const res = await generateText({
    model,
    abortSignal: signal,
    system: systemPrompt(),
    prompt: `Given the following prompt from the user, generate a list of SERP queries to research the topic. Return a maximum of ${numQueries} queries, but feel free to return less if the original prompt is clear. Make sure each query is unique and not similar to each other: <prompt>${query}</prompt>\n\n${
      learnings && learnings.length > 0
        ? `Here are some learnings from previous research, use them to generate more specific queries:\n${learnings.join(
            '\n',
          )}`
        : ''
    }`,
    output: Output.object({
      schema: z.object({
        queries: z
          .array(
            z.object({
              query: z.string().describe('The SERP query'),
              researchGoal: z
                .string()
                .describe(
                  'First talk about the goal of the research that this query is meant to accomplish, then go deeper into how to advance the research once the results are found, mention additional research directions. Be as specific as possible, especially for additional research directions.',
                ),
            }),
          )
          .describe(`List of SERP queries, max of ${numQueries}`),
      }),
    }),
  });

  const queries = res.output.queries.slice(0, numQueries);
  const queriesList = queries.map(q => q.query).join(', ');
  await logProgress(
    formatProgress.created(queries.length, queriesList),
    onProgress,
  );

  return queries;
}

async function processSerpResult({
  query,
  result,
  numLearnings = 3,
  numFollowUpQuestions = 3,
  onProgress,
  model,
  signal,
}: {
  query: string;
  result: SearchResultPayload;
  numLearnings?: number;
  numFollowUpQuestions?: number;
  onProgress?: (update: string) => Promise<void> | void;
  model: LanguageModel;
  signal?: AbortSignal;
}) {
  signal?.throwIfAborted();

  const contents = compact(result.data.map(item => item.markdown)).map(
    content => trimPrompt(content, 25_000),
  );

  await logProgress(formatProgress.ran(query, contents.length), onProgress);

  if (contents.length === 0) {
    return {
      learnings: [],
      followUpQuestions: [],
    };
  }

  const res = await generateText({
    model,
    abortSignal: createTimeoutAbortSignal(60_000, signal),
    system: systemPrompt(),
    prompt: `Given the following contents from a SERP search for the query <query>${query}</query>, generate a list of learnings from the contents. Return a maximum of ${numLearnings} learnings, but feel free to return less if the contents are clear. Make sure each learning is unique and not similar to each other. The learnings should be concise and to the point, as detailed and information dense as possible. Make sure to include any entities like people, places, companies, products, things, etc in the learnings, as well as any exact metrics, numbers, or dates. The learnings will be used to research the topic further.\n\n<contents>${contents
      .map(content => `<content>\n${content}\n</content>`)
      .join('\n')}</contents>`,
    output: Output.object({
      schema: z.object({
        learnings: z
          .array(z.string())
          .describe(`List of learnings, max of ${numLearnings}`),
        followUpQuestions: z
          .array(z.string())
          .describe(
            `List of follow-up questions to research the topic further, max of ${numFollowUpQuestions}`,
          ),
      }),
    }),
  });

  await logProgress(
    formatProgress.generated(res.output.learnings.length, query),
    onProgress,
  );

  return res.output;
}

export async function writeFinalReport({
  prompt,
  learnings,
  visitedUrls,
  model,
  signal,
}: {
  prompt: string;
  learnings: string[];
  visitedUrls: string[];
  model: LanguageModel;
  signal?: AbortSignal;
}): Promise<string> {
  signal?.throwIfAborted();

  const learningsString = trimPrompt(
    learnings
      .map(learning => `<learning>\n${learning}\n</learning>`)
      .join('\n'),
    150_000,
  );

  const res = await generateText({
    model,
    abortSignal: signal,
    system: systemPrompt(),
    prompt: `Given the following prompt from the user, write a comprehensive final report on the topic using the learnings from research. Format the response directly in clean Markdown (headings, bullet lists, tables where helpful, horizontal rules) without wrapping the entire document in a code block. Include all relevant facts, metrics, dates, and entities from the learnings. Aim for a detailed, well-structured report of at least 3 pages.\n\n<prompt>${prompt}</prompt>\n\nHere are all the learnings from previous research:\n\n<learnings>\n${learningsString}\n</learnings>`,
  });

  const reportBody = res.text.trim();
  const uniqueUrls = Array.from(new Set(visitedUrls));
  const urlsSection =
    uniqueUrls.length > 0
      ? `\n\n## Sources\n\n${uniqueUrls.map(url => `- ${url}`).join('\n')}`
      : '';

  if (/^#\s+/.test(reportBody)) {
    return `${reportBody}${urlsSection}`;
  }

  return `# Research Report\n\n${reportBody}${urlsSection}`;
}

async function runDeepResearch(
  options: DeepResearchOptions,
  search: SearchFn,
  limit: LimitFunction,
): Promise<ResearchResult> {
  const {
    query,
    breadth = 3,
    depth = 2,
    learnings = [],
    visitedUrls = [],
    onProgress,
    model,
    signal,
  } = options;

  signal?.throwIfAborted();

  const serpQueries = await generateSerpQueries({
    query,
    learnings,
    numQueries: breadth,
    onProgress,
    model,
    signal,
  });

  const results = await Promise.all(
    serpQueries.map(async (serpQuery): Promise<ResearchResult> => {
      try {
        // Hold the concurrency slot only for search + extraction so recursive calls never deadlock.
        const stepResult = await limit(async () => {
          signal?.throwIfAborted();
          await logProgress(
            formatProgress.researching(serpQuery.query),
            onProgress,
          );

          const searchResults = await search(serpQuery.query, {
            timeout: 15_000,
            limit: 5,
          });

          signal?.throwIfAborted();
          await logProgress(
            formatProgress.found(searchResults.data.length, serpQuery.query),
            onProgress,
          );

          const newUrls = compact(searchResults.data.map(item => item.url));

          if (searchResults.data.length === 0) {
            return {
              learnings: [] as string[],
              followUpQuestions: [] as string[],
              visitedUrls: newUrls,
            };
          }

          const newBreadth = Math.max(1, Math.ceil(breadth / 2));
          const processed = await processSerpResult({
            query: serpQuery.query,
            result: searchResults,
            numLearnings: newBreadth,
            numFollowUpQuestions: newBreadth,
            onProgress,
            model,
            signal,
          });

          return {
            learnings: processed.learnings,
            followUpQuestions: processed.followUpQuestions,
            visitedUrls: newUrls,
          };
        });

        const allLearnings = Array.from(
          new Set([...learnings, ...stepResult.learnings]),
        );
        const allUrls = Array.from(
          new Set([...visitedUrls, ...stepResult.visitedUrls]),
        );

        const newDepth = depth - 1;
        const newBreadth = Math.max(1, Math.ceil(breadth / 2));

        if (
          newDepth > 0 &&
          stepResult.followUpQuestions.length > 0 &&
          !signal?.aborted
        ) {
          const nextQuery = [
            `Previous research goal: ${serpQuery.researchGoal}`,
            `Follow-up research directions:\n${stepResult.followUpQuestions
              .map(q => `- ${q}`)
              .join('\n')}`,
          ].join('\n\n');

          return await runDeepResearch(
            {
              ...options,
              query: nextQuery,
              breadth: newBreadth,
              depth: newDepth,
              learnings: allLearnings,
              visitedUrls: allUrls,
            },
            search,
            limit,
          );
        }

        return {
          learnings: allLearnings,
          visitedUrls: allUrls,
        };
      } catch (error) {
        if (isAbortError(error, signal)) {
          throw error;
        }
        const message =
          error instanceof Error ? error.message : 'Unexpected query error';
        await logProgress(
          `Error running "${serpQuery.query}": ${message}`,
          onProgress,
        );
        return {
          learnings: [],
          visitedUrls: [],
        };
      }
    }),
  );

  signal?.throwIfAborted();

  return {
    learnings: Array.from(
      new Set([...learnings, ...results.flatMap(r => r.learnings)]),
    ),
    visitedUrls: Array.from(
      new Set([...visitedUrls, ...results.flatMap(r => r.visitedUrls)]),
    ),
  };
}

export async function deepResearch(
  options: DeepResearchOptions,
): Promise<ResearchResult> {
  const search = options.searchFn ?? createFirecrawlSearch(options.firecrawlKey);
  const limit = pLimit(getConcurrencyLimit(options.concurrency));
  return runDeepResearch(options, search, limit);
}
