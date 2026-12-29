/** A single request to OpenAI's Responses API. */

const URL = 'https://api.openai.com/v1/responses';
/** A small, cheap model. Change this when OpenAI retires it. */
const MODEL = 'gpt-6-luna';
const TIMEOUT_MS = 30_000;

export type FunctionTool = {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict: true;
};
export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export type ToolCall = { name: string; args: unknown };
export type Answer = { calls: ToolCall[]; message: string };

/** An error whose message can be shown to the user. */
export class OpenAIError extends Error {
  /** The key was rejected, so the user should enter another one. */
  readonly badKey: boolean;
  constructor(message: string, badKey = false) {
    super(message);
    this.name = 'OpenAIError';
    this.badKey = badKey;
  }
}

function httpError(status: number, error: { code?: string | null; message?: string } | undefined): OpenAIError {
  if (status === 401) return new OpenAIError('OpenAI didn’t accept your API key. Check it and enter it again.', true);
  if (status === 429 && error?.code === 'insufficient_quota') {
    return new OpenAIError('Your OpenAI account is out of credit. Add some at platform.openai.com and try again.');
  }
  if (status === 429) return new OpenAIError('OpenAI is getting too many requests. Try again in a moment.');
  if (status >= 500) return new OpenAIError('OpenAI is having problems. Try again in a moment.');
  return new OpenAIError(`OpenAI couldn’t handle that: ${error?.message ?? `error ${status}`}`);
}

/** Throws an OpenAIError, or an AbortError if `signal` is aborted. */
export async function askOpenAI(request: {
  apiKey: string;
  instructions: string;
  input: ChatMessage[];
  tools: FunctionTool[];
  signal: AbortSignal;
}): Promise<Answer> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, TIMEOUT_MS);

  let status: number;
  let body: any;
  try {
    const response = await fetch(URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${request.apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        instructions: request.instructions,
        input: request.input,
        tools: request.tools,
        tool_choice: 'auto',
        parallel_tool_calls: true,
        reasoning: { effort: 'low' },
        max_output_tokens: 8000,
        // Don't keep the request in the OpenAI account's history.
        store: false,
      }),
      signal: controller.signal,
    });
    status = response.status;
    body = await response.json().catch(() => null);
  } catch (e) {
    if (request.signal.aborted) throw e;
    if (controller.signal.aborted) throw new OpenAIError('OpenAI took too long to answer. Try again.');
    throw new OpenAIError('Couldn’t reach OpenAI. Check your internet connection and try again.');
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', abort);
  }

  if (status < 200 || status >= 300) throw httpError(status, body?.error);
  // A cut-off answer could be missing some of the actions, so don't run any.
  if (body?.status !== 'completed' || !Array.isArray(body.output)) {
    throw new OpenAIError('OpenAI didn’t finish its answer. Try again, or ask for less at once.');
  }

  const calls: ToolCall[] = [];
  const text: string[] = [];
  for (const item of body.output) {
    if (item.type === 'function_call') {
      let args: unknown = null;
      try {
        args = JSON.parse(item.arguments);
      } catch {
        // Left as null, which fails validation like any other bad arguments.
      }
      calls.push({ name: item.name, args });
    } else if (item.type === 'message') {
      for (const part of item.content ?? []) {
        if (part.type === 'output_text') text.push(part.text);
        else if (part.type === 'refusal') text.push(part.refusal);
      }
    }
  }
  return { calls, message: text.join('\n').trim() };
}
