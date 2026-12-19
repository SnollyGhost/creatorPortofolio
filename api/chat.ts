import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from '@google/genai';
import { getSystemInstruction } from '../src/lib/ai-prompt';
import {
  checkRateLimit,
  getClientIp,
  sanitizeSingleLine,
  buildValidatedInteractionInput,
} from '../src/lib/api-helpers';

// Singleton Gemini client cache
let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAiClient;
}

// Helper to race a promise against a timeout
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('TimeoutError'));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  try {
    const ip = getClientIp(req.headers, req.socket?.remoteAddress);
    const rate = checkRateLimit(`chat:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        status: 'error',
        message: 'Too many messages. Please wait a moment and try again.',
      });
    }

    const { messages, userMessage, currentAge, dateStr } = req.body || {};
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(200).json({ status: 'error', message: 'GEMINI_API_KEY is not configured in Vercel environment variables.' });
    }

    const { input, error: validationError } = buildValidatedInteractionInput(messages, userMessage);
    if (validationError) {
      return res.status(400).json({ status: 'error', message: validationError });
    }

    const safeAge = typeof currentAge === 'number' && currentAge > 10 && currentAge < 120 ? Math.floor(currentAge) : 25;
    const safeDate = sanitizeSingleLine(dateStr, 60) || new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const systemPrompt = getSystemInstruction(safeDate, safeAge);

    const ai = getAiClient(apiKey);
    const modelConfigs: { model: string; thinkingLevel: 'minimal' | 'low' }[] = [
      { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
      { model: 'gemini-helium', thinkingLevel: 'minimal' },
    ];

    const wantsStream = req.headers.accept?.includes('text/event-stream') || req.query.stream === 'true';

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof (res as any).flushHeaders === 'function') {
        (res as any).flushHeaders();
      }

      let clientClosed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
        }
      });

      let streamed = false;
      let lastError: any = null;

      for (const { model, thinkingLevel } of modelConfigs) {
        if (clientClosed) break;
        let wroteChunk = false;
        let iterator: AsyncIterator<any> | null = null;
        try {
          const streamResponse = await withTimeout(
            ai.interactions.create({
              model,
              input,
              system_instruction: systemPrompt,
              generation_config: { thinking_level: thinkingLevel },
              stream: true,
              store: false,
            }),
            10000
          );

          iterator = streamResponse[Symbol.asyncIterator]();

          const waitForFirstText = async (): Promise<string | null> => {
            while (!clientClosed) {
              const step = await iterator!.next();
              if (step.done) return null;
              const ev = step.value;
              if (ev?.event_type === 'step.delta' && ev?.delta?.type === 'text' && ev.delta.text) {
                return ev.delta.text;
              }
            }
            return null;
          };

          const firstText = await withTimeout(waitForFirstText(), 10000);
          if (firstText && !clientClosed) {
            wroteChunk = true;
            res.write(`data: ${JSON.stringify({ text: firstText })}\n\n`);
          }

          while (!clientClosed) {
            const next = await iterator.next();
            if (next.done) break;
            const ev = next.value;
            if (ev?.event_type === 'step.delta' && ev?.delta?.type === 'text' && ev.delta.text) {
              wroteChunk = true;
              res.write(`data: ${JSON.stringify({ text: ev.delta.text })}\n\n`);
            }
          }

          if (!wroteChunk && !clientClosed) {
            throw new Error('Empty model stream response');
          }

          if (!clientClosed) {
            res.write('data: [DONE]\n\n');
            res.end();
          }
          streamed = true;
          break;
        } catch (err: any) {
          iterator?.return?.().catch(() => {});
          console.warn(`Model ${model} streaming error:`, err?.message || err);
          lastError = err;
          if (wroteChunk) {
            if (!clientClosed) {
              res.write('data: [DONE]\n\n');
              res.end();
            }
            streamed = true;
            break;
          }
        }
      }

      if (!streamed && !clientClosed) {
        const rawMsg = lastError?.message || 'All model streaming options failed.';
        const cleanMsg = rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('API key not valid')
          ? 'API key not valid. Please pass a valid Gemini API key.'
          : 'AI assistant is temporarily busy. Please try again in a moment.';
        res.write(`data: ${JSON.stringify({ error: cleanMsg })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
      return;
    }

    // Non-streaming fallback
    let reply = '';
    let lastError: any = null;

    for (const { model, thinkingLevel } of modelConfigs) {
      try {
        const response = await withTimeout(
          ai.interactions.create({
            model,
            input,
            system_instruction: systemPrompt,
            generation_config: { thinking_level: thinkingLevel },
            store: false,
          }),
          10000
        );

        const textResult = response.output_text;
        if (textResult && textResult.trim().length > 0) {
          reply = textResult.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
          break;
        }
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!reply) {
      throw lastError || new Error('All model options failed.');
    }

    return res.status(200).json({ status: 'ok', reply });
  } catch (error: any) {
    console.error('SERVERLESS GEMINI ERROR:', error);
    if (!res.headersSent) {
      return res.status(500).json({ status: 'error', message: 'AI service is temporarily unavailable.' });
    } else if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: 'Stream interrupted.' })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  }
}
