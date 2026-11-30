import { NextRequest, NextResponse } from 'next/server';

import { generateFeedback } from '@/lib/deep-research/feedback';
import { feedbackRequestSchema } from '@/lib/deep-research/schemas';

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload' },
      { status: 400 },
    );
  }

  const parsed = feedbackRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid feedback request',
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const { query, numQuestions, modelId } = parsed.data;

  const openaiKey = req.cookies.get('openai-key')?.value;
  const firecrawlKey = req.cookies.get('firecrawl-key')?.value;

  if (process.env.NEXT_PUBLIC_ENABLE_API_KEYS === 'true') {
    if (!openaiKey || !firecrawlKey) {
      return NextResponse.json(
        { error: 'API keys are required but not provided' },
        { status: 401 },
      );
    }
  }

  try {
    const questions = await generateFeedback({
      query,
      numQuestions,
      modelId,
      apiKey: openaiKey,
      signal: req.signal,
    });

    return NextResponse.json({ questions });
  } catch (error) {
    if (req.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    console.error('[feedback] Failed to generate clarifying questions:', error);
    return NextResponse.json(
      { error: 'Failed to generate clarifying questions' },
      { status: 500 },
    );
  }
}
