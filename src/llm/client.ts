// One HTTP call to {baseUrl}/chat/completions. No retry, no parsing, no logging.
// The API key is used here and nowhere else.

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type ChatOutcome =
  | { kind: 'response'; status: number; body: string; ms: number; retryAfterMs: number | null }
  | { kind: 'timeout'; ms: number }
  | { kind: 'network'; message: string; ms: number };

export interface PostChatArgs {
  baseUrl: string;
  apiKey: string;
  body: unknown;
  timeoutMs: number;
  fetch: typeof fetch;
}

export function chatUrl(baseUrl: string): string {
  return `${baseUrl}/chat/completions`;
}

/** Never throws. The timeout covers the whole exchange, including reading the body. */
export async function postChat(args: PostChatArgs): Promise<ChatOutcome> {
  const started = Date.now();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, args.timeoutMs);
  try {
    const response = await args.fetch(chatUrl(args.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${args.apiKey}` },
      body: JSON.stringify(args.body),
      signal: controller.signal,
    });
    const body = await response.text();
    const retryAfter = Number(response.headers.get('retry-after'));
    return {
      kind: 'response',
      status: response.status,
      body,
      ms: Date.now() - started,
      retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null,
    };
  } catch (error) {
    const ms = Date.now() - started;
    if (timedOut) return { kind: 'timeout', ms };
    const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
    return { kind: 'network', message: `${error instanceof Error ? error.message : String(error)}${cause}`, ms };
  } finally {
    clearTimeout(timer);
  }
}
