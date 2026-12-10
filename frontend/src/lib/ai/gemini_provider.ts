/**
 * @fileoverview Gemini models, called from the browser with the user's own
 * key. See `anthropic_provider.ts` for why browser use is acceptable here.
 *
 * Google's REST API accepts browser requests directly, so this uses `fetch`
 * rather than an SDK. The key goes in the `x-goog-api-key` header, never in
 * the URL, so it does not end up in logs or browser history.
 */

import {AiError, apiKeyOf} from './chat';
import type {
  AiErrorKind,
  ChatEnding,
  ChatRequest,
  KeyProviderClient,
  ModelOption,
} from './chat';

export const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta';

/**
 * Free-tier chat models, tried in this order when the chosen model cannot
 * answer. Named by version rather than a `-latest` alias, which is the first
 * thing to be overloaded. Checked against a free-tier key on 2026-12-08 and
 * ordered by how quickly each started answering, so a fallback costs as
 * little extra waiting as possible; the ones that were mostly overloaded go
 * at the end. Paid-only models (Pro, Gemini 4 Carbon and Neon, Omni) and
 * retired ones (2.5, Gemini 4 Argon) are left out.
 */
export const FREE_TIER_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
];

/**
 * How long a model may take to start answering. An overloaded model often
 * hangs instead of refusing; a healthy one starts within about 25 seconds.
 */
const START_TIMEOUT_MS = 40_000;

/**
 * The longest one question may spend waiting for any model to start, across
 * the chosen model and every fallback. Time spent streaming an answer that
 * has started does not count.
 */
const TOTAL_START_BUDGET_MS = 90_000;

/** Too little of the budget left to be worth asking another model. */
const MIN_ATTEMPT_MS = 2_000;

/** A model that did not start answering before its time ran out. */
class StartTimeoutError extends AiError {
  /** True when not even response headers arrived. */
  readonly silent: boolean;

  constructor(modelId: string, silent: boolean) {
    super('busy', `${modelId} did not start answering in time.`);
    this.silent = silent;
  }
}

/**
 * Failures that belong to one model rather than to the key or the question.
 * Free-tier limits and demand spikes are per model, so another may answer.
 */
const MODEL_SPECIFIC: ReadonlySet<AiErrorKind> = new Set([
  'busy',
  'rate-limit',
  'quota',
  'model',
]);

/** Model families that are not text chat models. */
const NON_CHAT_MODEL =
  /embedding|aqa|imagen|veo|tts|image|audio|live|robotics|computer-use|learnlm|gemma/i;

interface GeminiErrorBody {
  error?: {code?: number; message?: string; status?: string};
}

interface GeminiPart {
  text?: string;
  /** Set on the model's own reasoning, which is not part of the answer. */
  thought?: boolean;
}

interface GeminiChunk {
  candidates?: Array<{
    content?: {parts?: GeminiPart[]};
    finishReason?: string;
  }>;
  promptFeedback?: {blockReason?: string};
}

interface GeminiModel {
  name: string;
  displayName?: string;
  supportedGenerationMethods?: string[];
}

function headers(apiKey: string): Record<string, string> {
  return {'Content-Type': 'application/json', 'x-goog-api-key': apiKey};
}

/** Turns a failed response into an AiError the UI can explain. */
async function errorFromResponse(response: Response): Promise<AiError> {
  let message = `Gemini answered with status ${response.status}.`;
  let status = '';
  try {
    const body = (await response.json()) as GeminiErrorBody;
    message = body.error?.message ?? message;
    status = body.error?.status ?? '';
  } catch {
    // Not JSON; keep the generic message.
  }
  switch (response.status) {
    case 401:
      return new AiError('auth', message);
    case 400:
      // Google reports a bad key as a 400 with INVALID_ARGUMENT.
      return /api key/i.test(message)
        ? new AiError('auth', message)
        : new AiError('other', message);
    case 403:
      return new AiError('permission', message);
    case 404:
      return new AiError('model', message);
    case 429:
      return status === 'RESOURCE_EXHAUSTED' && /quota|billing/i.test(message)
        ? new AiError('quota', message)
        : new AiError('rate-limit', message);
    case 503:
      // "This model is currently experiencing high demand."
      return new AiError('busy', message);
    default:
      return status === 'UNAVAILABLE'
        ? new AiError('busy', message)
        : new AiError('other', message);
  }
}

function toAiError(error: unknown, signal?: AbortSignal): AiError {
  if (error instanceof AiError) {
    return error;
  }
  if (signal?.aborted) {
    return new AiError('aborted', 'Request was stopped.');
  }
  if (error instanceof TypeError) {
    // fetch rejects with a TypeError when the network request fails.
    return new AiError('network', error.message);
  }
  if (error instanceof Error) {
    return new AiError('other', error.message);
  }
  return new AiError('other', 'Unknown error');
}

/** Reads `data:` lines from a server-sent event stream. */
async function* readEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, {stream: true});
      let newline: number;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (line.startsWith('data:')) {
          yield line.slice(5).trim();
        }
      }
    }
    const rest = buffer.trim();
    if (rest.startsWith('data:')) {
      yield rest.slice(5).trim();
    }
  } finally {
    reader.releaseLock();
  }
}

/** Gemini calls the assistant `model`. */
function toContents(messages: ChatRequest['messages']) {
  return messages.map(message => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{text: message.content}],
  }));
}

/**
 * Asks one model, giving it `startTimeoutMs` to send its first stream event.
 * Rejects with an AiError.
 */
async function streamFromModel(
  modelId: string,
  {connection, system, messages, onText, signal}: ChatRequest,
  startTimeoutMs: number,
): Promise<ChatEnding> {
  const apiKey = apiKeyOf(connection);
  const model = encodeURIComponent(modelId);
  // Stops the request if the caller does, or if the model never starts.
  const stopper = new AbortController();
  const stop = () => stopper.abort();
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) {
    stop();
  }
  let timedOut = false;
  let responded = false;
  const timer = setTimeout(() => {
    timedOut = true;
    stop();
  }, startTimeoutMs);
  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${model}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: headers(apiKey),
        body: JSON.stringify({
          systemInstruction: {parts: [{text: system}]},
          contents: toContents(messages),
        }),
        signal: stopper.signal,
      },
    );
    responded = true;
    if (!response.ok || !response.body) {
      throw await errorFromResponse(response);
    }
    let ending: ChatEnding = 'complete';
    for await (const data of readEvents(response.body)) {
      // Headers alone prove nothing: a model can send them and then stall.
      clearTimeout(timer);
      if (data === '') {
        continue;
      }
      const chunk = JSON.parse(data) as GeminiChunk;
      if (chunk.promptFeedback?.blockReason) {
        ending = 'refused';
      }
      const candidate = chunk.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        if (part.text && !part.thought) {
          onText(part.text);
        }
      }
      switch (candidate?.finishReason) {
        case 'MAX_TOKENS':
          ending = 'truncated';
          break;
        case 'SAFETY':
        case 'RECITATION':
        case 'BLOCKLIST':
        case 'PROHIBITED_CONTENT':
        case 'SPII':
          ending = 'refused';
          break;
        default:
          break;
      }
    }
    return ending;
  } catch (error) {
    if (timedOut) {
      throw new StartTimeoutError(modelId, !responded);
    }
    throw toAiError(error, signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/**
 * Asks the chosen model, and moves on to other free-tier models when it is
 * overloaded, rate limited or missing. Once any text has streamed the answer
 * is committed to that model, so a later failure is reported as it is.
 */
async function streamChat(request: ChatRequest): Promise<ChatEnding> {
  const chosen = request.connection.model;
  const deadline = Date.now() + TOTAL_START_BUDGET_MS;
  let started = false;
  let firstError: AiError | undefined;
  // Stays true only while every model has met the request with silence.
  let allSilent = true;

  for (const modelId of [
    chosen,
    ...FREE_TIER_MODELS.filter(id => id !== chosen),
  ]) {
    const remaining = deadline - Date.now();
    if (firstError && remaining < MIN_ATTEMPT_MS) {
      break;
    }
    try {
      return await streamFromModel(
        modelId,
        {
          ...request,
          onText: text => {
            if (!started) {
              started = true;
              if (modelId !== chosen) {
                request.onModel?.(modelId);
              }
            }
            request.onText(text);
          },
        },
        Math.min(START_TIMEOUT_MS, remaining),
      );
    } catch (error) {
      const failure = toAiError(error, request.signal);
      if (started || !MODEL_SPECIFIC.has(failure.kind)) {
        throw failure;
      }
      firstError ??= failure;
      allSilent &&= failure instanceof StartTimeoutError && failure.silent;
    }
  }
  if (allSilent) {
    // No model sent so much as a status line: the connection is the problem.
    throw new AiError('network', 'Gemini did not respond.');
  }
  // Every model failed; the chosen model's error is the one to explain.
  throw firstError ?? new AiError('other', 'No Gemini model was asked.');
}

async function listModels(
  apiKey: string,
  signal?: AbortSignal,
): Promise<ModelOption[]> {
  try {
    const models: ModelOption[] = [];
    let pageToken = '';
    do {
      const query = new URLSearchParams({pageSize: '1000'});
      if (pageToken) {
        query.set('pageToken', pageToken);
      }
      const response = await fetch(`${GEMINI_API_BASE}/models?${query}`, {
        headers: headers(apiKey),
        signal,
      });
      if (!response.ok) {
        throw await errorFromResponse(response);
      }
      const page = (await response.json()) as {
        models?: GeminiModel[];
        nextPageToken?: string;
      };
      for (const model of page.models ?? []) {
        const id = model.name.replace(/^models\//, '');
        if (
          id.startsWith('gemini-') &&
          !NON_CHAT_MODEL.test(id) &&
          (model.supportedGenerationMethods ?? []).includes('generateContent')
        ) {
          models.push({id, label: model.displayName ?? id});
        }
      }
      pageToken = page.nextPageToken ?? '';
    } while (pageToken);
    // The `-latest` aliases first, then newest versions first.
    return models.sort((a, b) =>
      b.id.localeCompare(a.id, undefined, {numeric: true}),
    );
  } catch (error) {
    throw toAiError(error, signal);
  }
}

/** Gemini implementation of the provider interface. */
export const GEMINI_PROVIDER: KeyProviderClient = {streamChat, listModels};
