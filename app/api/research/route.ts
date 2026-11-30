import { NextRequest } from 'next/server';

import { deepResearch, writeFinalReport } from '@/lib/deep-research';
import { createModel } from '@/lib/deep-research/ai/providers';
import { researchRequestSchema } from '@/lib/deep-research/schemas';

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const parsed = researchRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      {
        error: 'Invalid research request',
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const { query, breadth, depth, modelId } = parsed.data;

  const openaiKey = req.cookies.get('openai-key')?.value;
  const firecrawlKey = req.cookies.get('firecrawl-key')?.value;

  if (process.env.NEXT_PUBLIC_ENABLE_API_KEYS === 'true') {
    if (!openaiKey || !firecrawlKey) {
      return Response.json(
        { error: 'API keys are required but not provided' },
        { status: 401 },
      );
    }
  }

  const model = createModel(modelId, openaiKey);
  const encoder = new TextEncoder();
  const stream = new TransformStream();
  const writer = stream.writable.getWriter();

  const sendEvent = async (payload: Record<string, unknown>) => {
    if (req.signal.aborted) {
      return;
    }
    try {
      await writer.write(
        encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
      );
    } catch {
      // Stream closed by client disconnect
    }
  };

  (async () => {
    try {
      const { learnings, visitedUrls } = await deepResearch({
        query,
        breadth,
        depth,
        model,
        firecrawlKey,
        signal: req.signal,
        onProgress: async (update: string) => {
          await sendEvent({
            type: 'progress',
            step: {
              type: 'research',
              content: update,
            },
          });
        },
      });

      req.signal.throwIfAborted();

      await sendEvent({
        type: 'progress',
        step: {
          type: 'report',
          content: `Synthesizing final report\nCombining ${learnings.length} learnings from ${visitedUrls.length} sources`,
        },
      });

      const report = await writeFinalReport({
        prompt: query,
        learnings,
        visitedUrls,
        model,
        signal: req.signal,
      });

      await sendEvent({
        type: 'result',
        learnings,
        visitedUrls,
        report,
      });
    } catch (error) {
      if (!isAbortError(error, req.signal)) {
        console.error('[research] Research pipeline failed:', error);
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Research failed. Check your API keys and model configuration.';
        await sendEvent({
          type: 'error',
          message,
        });
      }
    } finally {
      try {
        await writer.close();
      } catch {
        // Ignore close errors if stream was already aborted/closed
      }
    }
  })();

  return new Response(stream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
