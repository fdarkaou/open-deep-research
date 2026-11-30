import { NextRequest, NextResponse } from 'next/server';

import { keysRequestSchema } from '@/lib/deep-research/schemas';

export async function GET(req: NextRequest) {
  const openaiKey = req.cookies.get('openai-key')?.value;
  const firecrawlKey = req.cookies.get('firecrawl-key')?.value;
  const keysPresent = Boolean(openaiKey && firecrawlKey);
  return NextResponse.json({ keysPresent });
}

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

  const parsed = keysRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid API keys payload',
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const { openaiKey, firecrawlKey } = parsed.data;
  const response = NextResponse.json({ success: true });
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    sameSite: 'strict' as const,
  };

  response.cookies.set('openai-key', openaiKey, cookieOptions);
  response.cookies.set('firecrawl-key', firecrawlKey, cookieOptions);
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.delete('openai-key');
  response.cookies.delete('firecrawl-key');
  return response;
}
