import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';

import {
  deepResearch,
  getConcurrencyLimit,
  type SearchFn,
  writeFinalReport,
} from './deep-research';

const EMPTY_USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 10,
    text: 10,
    reasoning: 0,
  },
};

const STOP_REASON = { unified: 'stop' as const, raw: 'stop' };

function makeJsonResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    finishReason: STOP_REASON,
    usage: EMPTY_USAGE,
    warnings: [],
  };
}

function makeTextResult(text: string) {
  return {
    content: [{ type: 'text' as const, text }],
    finishReason: STOP_REASON,
    usage: EMPTY_USAGE,
    warnings: [],
  };
}

function extractPromptText(prompt: unknown): string {
  return JSON.stringify(prompt);
}

describe('getConcurrencyLimit', () => {
  it('defaults to 2 and respects valid overrides', () => {
    const prev = process.env.CONCURRENCY_LIMIT;
    delete process.env.CONCURRENCY_LIMIT;
    expect(getConcurrencyLimit()).toBe(2);
    expect(getConcurrencyLimit(4)).toBe(4);
    expect(getConcurrencyLimit(0)).toBe(2);

    process.env.CONCURRENCY_LIMIT = '5';
    expect(getConcurrencyLimit()).toBe(5);

    if (prev === undefined) {
      delete process.env.CONCURRENCY_LIMIT;
    } else {
      process.env.CONCURRENCY_LIMIT = prev;
    }
  });
});

describe('deepResearch', () => {
  it('recurses when depth > 1, halves breadth, and deduplicates learnings and URLs', async () => {
    const seenPrompts: string[] = [];
    const executedQueries: string[] = [];
    const progressEvents: string[] = [];

    const model = new MockLanguageModelV4({
      doGenerate: async options => {
        const promptText = extractPromptText(options.prompt);
        seenPrompts.push(promptText);

        // Initial SERP query generation (depth 2, breadth 4)
        if (promptText.includes('Return a maximum of 4 queries')) {
          return makeJsonResult({
            queries: [
              { query: 'solid state battery density 2026', researchGoal: 'Measure energy density' },
              { query: 'solid state battery cost 2026', researchGoal: 'Measure pack cost' },
            ],
          });
        }

        // Recursive SERP query generation (depth 1, breadth = ceil(4 / 2) = 2)
        if (promptText.includes('Return a maximum of 2 queries')) {
          if (promptText.includes('Measure energy density')) {
            return makeJsonResult({
              queries: [
                { query: 'sulfide electrolyte cycle life', researchGoal: 'Verify cycle stability' },
              ],
            });
          }
          return makeJsonResult({
            queries: [
              { query: 'dry electrode manufacturing yield', researchGoal: 'Verify yield costs' },
            ],
          });
        }

        // SERP result extraction
        if (promptText.includes('solid state battery density 2026')) {
          return makeJsonResult({
            learnings: ['Shared fact: 450 Wh/kg cells demonstrated', 'Density learning A'],
            followUpQuestions: ['What is sulfide electrolyte cycle life?'],
          });
        }
        if (promptText.includes('solid state battery cost 2026')) {
          return makeJsonResult({
            learnings: ['Shared fact: 450 Wh/kg cells demonstrated', 'Cost learning B'],
            followUpQuestions: ['How does dry electrode yield impact $/kWh?'],
          });
        }
        if (promptText.includes('sulfide electrolyte cycle life')) {
          return makeJsonResult({
            learnings: ['Depth-2 learning: 1,000 cycles at 80% retention'],
            followUpQuestions: ['Should not recurse at depth 0'],
          });
        }
        if (promptText.includes('dry electrode manufacturing yield')) {
          return makeJsonResult({
            learnings: ['Depth-2 learning: 92% pilot line yield'],
            followUpQuestions: ['Should not recurse at depth 0'],
          });
        }

        throw new Error(`Unexpected prompt: ${promptText.slice(0, 120)}`);
      },
    });

    const searchFn: SearchFn = async query => {
      executedQueries.push(query);
      return {
        data: [
          { url: 'https://example.com/shared', markdown: `Shared report for ${query}` },
          { url: `https://example.com/${encodeURIComponent(query)}`, markdown: `Details for ${query}` },
        ],
      };
    };

    const result = await deepResearch({
      query: 'State of solid-state batteries in 2026',
      breadth: 4,
      depth: 2,
      concurrency: 2,
      model,
      searchFn,
      onProgress: msg => {
        progressEvents.push(msg);
      },
    });

    // Both depth-2 and depth-1 queries must have executed
    expect(executedQueries).toEqual(
      expect.arrayContaining([
        'solid state battery density 2026',
        'solid state battery cost 2026',
        'sulfide electrolyte cycle life',
        'dry electrode manufacturing yield',
      ]),
    );
    expect(executedQueries).toHaveLength(4);

    // Child recursion must have requested breadth = ceil(4 / 2) = 2
    expect(
      seenPrompts.some(p => p.includes('Return a maximum of 2 queries')),
    ).toBe(true);

    // Learnings and URLs must be deduplicated across branches and depths
    expect(result.learnings).toEqual(
      expect.arrayContaining([
        'Shared fact: 450 Wh/kg cells demonstrated',
        'Density learning A',
        'Cost learning B',
        'Depth-2 learning: 1,000 cycles at 80% retention',
        'Depth-2 learning: 92% pilot line yield',
      ]),
    );
    expect(result.learnings).toHaveLength(5);
    expect(result.visitedUrls).toHaveLength(5);
    expect(result.visitedUrls.filter(u => u === 'https://example.com/shared')).toHaveLength(1);

    // No duplicate adjacent progress emissions
    for (let i = 1; i < progressEvents.length; i += 1) {
      expect(progressEvents[i]).not.toBe(progressEvents[i - 1]);
    }
  });

  it('executes SERP queries in parallel within the configured concurrency limit', async () => {
    let activeSearches = 0;
    let peakConcurrency = 0;

    const model = new MockLanguageModelV4({
      doGenerate: async options => {
        const promptText = extractPromptText(options.prompt);
        if (promptText.includes('generate a list of SERP queries')) {
          return makeJsonResult({
            queries: [
              { query: 'q1', researchGoal: 'g1' },
              { query: 'q2', researchGoal: 'g2' },
              { query: 'q3', researchGoal: 'g3' },
              { query: 'q4', researchGoal: 'g4' },
            ],
          });
        }
        return makeJsonResult({
          learnings: ['extracted learning'],
          followUpQuestions: [],
        });
      },
    });

    const searchFn: SearchFn = async query => {
      activeSearches += 1;
      peakConcurrency = Math.max(peakConcurrency, activeSearches);
      await new Promise(resolve => setTimeout(resolve, 25));
      activeSearches -= 1;
      return {
        data: [{ url: `https://example.com/${query}`, markdown: `content ${query}` }],
      };
    };

    const result = await deepResearch({
      query: 'Parallel test',
      breadth: 4,
      depth: 1,
      concurrency: 2,
      model,
      searchFn,
    });

    expect(peakConcurrency).toBe(2);
    expect(result.visitedUrls).toHaveLength(4);
  });

  it('aborts cleanly when AbortSignal is triggered', async () => {
    const controller = new AbortController();
    controller.abort();

    const model = new MockLanguageModelV4({
      doGenerate: async () => makeJsonResult({ queries: [] }),
    });

    const searchFn: SearchFn = async () => ({ data: [] });

    await expect(
      deepResearch({
        query: 'Should abort immediately',
        breadth: 2,
        depth: 2,
        model,
        searchFn,
        signal: controller.signal,
      }),
    ).rejects.toThrow();

    expect(model.doGenerateCalls).toHaveLength(0);
  });
});

describe('writeFinalReport', () => {
  it('generates Markdown text directly and appends deduplicated sources', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () =>
        makeTextResult('## Executive Summary\n\nKey finding with exact metrics.'),
    });

    const report = await writeFinalReport({
      prompt: 'Solid-state batteries',
      learnings: ['450 Wh/kg energy density'],
      visitedUrls: [
        'https://example.com/a',
        'https://example.com/b',
        'https://example.com/a',
      ],
      model,
    });

    expect(report).toContain('# Research Report');
    expect(report).toContain('## Executive Summary');
    expect(report).toContain('## Sources');
    expect(report).toContain('- https://example.com/a');
    expect(report).toContain('- https://example.com/b');
    expect(report.match(/https:\/\/example\.com\/a/g)).toHaveLength(1);
  });

  it('does not prepend a duplicate H1 when the model already starts with one', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () =>
        makeTextResult('# Solid-State Batteries in 2026\n\nDetailed analysis.'),
    });

    const report = await writeFinalReport({
      prompt: 'Solid-state batteries',
      learnings: ['450 Wh/kg'],
      visitedUrls: [],
      model,
    });

    expect(report.startsWith('# Solid-State Batteries in 2026')).toBe(true);
    expect(report).not.toContain('# Research Report');
    expect(report).not.toContain('## Sources');
  });
});
