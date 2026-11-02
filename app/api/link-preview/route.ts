import { NextRequest, NextResponse } from 'next/server';
import { assertPublicMcpEndpoint } from '@/lib/api/mcpRuntime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_HTML_BYTES = 300_000;

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, decimal: string) =>
      String.fromCodePoint(Number(decimal)),
    )
    .replace(/&#x([\da-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    );
}

function readMetaTags(html: string): Map<string, string> {
  const metadata = new Map<string, string>();
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const attributes = new Map<string, string>();
    for (const match of tag.matchAll(
      /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
    )) {
      attributes.set(
        match[1].toLowerCase(),
        decodeHtml(match[2] ?? match[3] ?? match[4] ?? ''),
      );
    }
    const key = (
      attributes.get('property') ||
      attributes.get('name') ||
      ''
    ).toLowerCase();
    const content = attributes.get('content');
    if (key && content && !metadata.has(key)) metadata.set(key, content);
  }
  return metadata;
}

async function readHtml(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  try {
    while (html.length < MAX_HTML_BYTES) {
      const { value, done } = await reader.read();
      if (done) break;
      html += decoder.decode(
        value.subarray(0, MAX_HTML_BYTES - html.length),
        { stream: true },
      );
      if (value.length > MAX_HTML_BYTES - html.length) break;
    }
    return html + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get('url');
  if (!rawUrl || rawUrl.length > 2048) {
    return NextResponse.json(
      { error: 'A valid URL is required' },
      { status: 400 },
    );
  }

  let pageUrl: URL;
  try {
    pageUrl = new URL(rawUrl);
    pageUrl.hash = '';
    await assertPublicMcpEndpoint(pageUrl, false);
  } catch {
    return NextResponse.json(
      { error: 'Only public HTTPS links can be previewed' },
      { status: 400 },
    );
  }

  try {
    const response = await fetch(pageUrl, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'PXI-LinkPreview/1.0',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.toLowerCase().includes('text/html')) {
      await response.body?.cancel();
      return NextResponse.json(
        { title: pageUrl.hostname, description: '', image: null },
        { headers: { 'Cache-Control': 'private, max-age=300' } },
      );
    }

    const html = await readHtml(response);
    const metadata = readMetaTags(html);
    const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const title = (
      metadata.get('og:title') ||
      metadata.get('twitter:title') ||
      (titleTag ? decodeHtml(titleTag.replace(/<[^>]*>/g, '')) : '') ||
      pageUrl.hostname
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    const description = (
      metadata.get('og:description') ||
      metadata.get('twitter:description') ||
      metadata.get('description') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 400);
    const type =
      metadata.get('og:type')?.toLowerCase().startsWith('product') ||
      /amazon|flipkart|etsy|ebay|shopify|walmart|firstcry/i.test(
        pageUrl.hostname,
      )
        ? 'product'
        : 'webpage';
    const rawPrice =
      metadata.get('product:price:amount') ||
      metadata.get('og:price:amount') ||
      '';
    const price = /^\d{1,8}(?:\.\d{1,2})?$/.test(rawPrice)
      ? rawPrice
      : null;

    let image: string | null = null;
    const imageValue =
      metadata.get('og:image:secure_url') ||
      metadata.get('og:image') ||
      metadata.get('twitter:image');
    if (imageValue) {
      try {
        const imageUrl = new URL(imageValue, pageUrl);
        await assertPublicMcpEndpoint(imageUrl, false);
        image = imageUrl.href;
      } catch {
        image = null;
      }
    }

    return NextResponse.json(
      {
        title,
        description,
        image,
        type,
        siteName: metadata.get('og:site_name')?.slice(0, 100) || pageUrl.hostname,
        price,
        currency:
          metadata.get('product:price:currency')?.slice(0, 8).toUpperCase() ||
          null,
      },
      { headers: { 'Cache-Control': 'private, max-age=300' } },
    );
  } catch (error) {
    console.warn(
      'Link preview request failed:',
      error instanceof Error ? error.message : 'Unknown preview error',
    );
    return NextResponse.json(
      { error: 'Preview unavailable' },
      { status: 502, headers: { 'Cache-Control': 'private, max-age=60' } },
    );
  }
}
