import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from '@google/genai';

// NOTE: Intentionally self-contained (zero relative imports from ../src/lib)
// so Vercel's Node.js 24 ESM serverless runtime never fails with ERR_MODULE_NOT_FOUND.

interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 2000;

function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: Math.ceil(windowMs / 1000) };
  }
  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  existing.count += 1;
  return {
    allowed: true,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

function getClientIp(headers: Record<string, string | string[] | undefined>, fallback?: string): string {
  const forwarded = headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].split(',')[0].trim();
  }
  return fallback || 'unknown';
}

function sanitizeSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

interface InteractionStepInput {
  type: 'user_input' | 'model_output';
  content: { type: 'text'; text: string }[];
}

function buildValidatedInteractionInput(rawMessages: unknown, rawUserMessage: unknown): {
  input: InteractionStepInput[];
  error?: string;
} {
  const userMessage = sanitizeMultiLine(rawUserMessage, 1000);
  if (!userMessage) {
    return { input: [], error: 'Message cannot be empty.' };
  }

  const recentHistory: InteractionStepInput[] = (Array.isArray(rawMessages) ? rawMessages : [])
    .filter((m: any) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .slice(-10)
    .map((m: any) => ({
      type: m.role === 'assistant' || m.role === 'model' ? 'model_output' : 'user_input',
      content: [{ type: 'text', text: m.content.trim().slice(0, 1200) }],
    }));

  while (recentHistory.length > 0 && recentHistory[0].type === 'model_output') {
    recentHistory.shift();
  }

  return {
    input: [
      ...recentHistory,
      { type: 'user_input', content: [{ type: 'text', text: userMessage }] },
    ],
  };
}

function getSystemInstruction(dateStr: string, currentAge: number): string {
  return `You are Nafyad AI, the official digital representative for Nafyad (NafTech). Answer clearly, concisely, and factually using simple, conversational English.

RESPONSE RULES (CRITICAL):
- Keep answers to 2-3 short lines unless explicitly asked to elaborate or list links. Only share details relevant to the question.
- Plain text only: NEVER use markdown bold (**), markdown bullets (- or *), or emdashes (use hyphens - or colons : instead).
- Use single line breaks and fitting emojis as visual highlights (🚀, 📱, 🎥, 💬, 🎮, ⚽, 📧).
- Avoid buzzwords like "spatial styling", "dynamic templates", or "interactive dashboards". Describe site features literally (edited videos, this chat box, partnership package cards, Send a Message form).

TIME CONTEXT:
- Today is ${dateStr}. Born May 27, 2001. Exact current age: ${currentAge} (turns ${currentAge + 1} on May 27).

PROFILE & BACKGROUND:
- Name: Nafyad Dechasa Geleta (preferred: Naf). "Nafyad" in Afaan Oromo means "Think for me" / "Think for someone".
- Location: Originally from Adama; relocated to Addis Ababa around March 21, 2026.
- Education: B.S. in Computer Science, Unity University (Very Great Distinction, 3.9 CGPA). Built Effoy rental platform (https://effoy.onrender.com) in uni. Schools: Nafyad School, Holy Angels, Excel School, Hawas School. First laptop: 15" Toshiba in Grade 7 (Rank 1 reward). First code: "hello world". Started coding 2nd yr uni, content 3rd yr.
- Personality & Hobbies: Pure CS geek, loves system-building. Childhood dream: astronomer; favorite planet: Mars; gives space talks at schools. Huge Manchester United fan and plays football (goalkeeper). Played 100+ video games (top 3: Uncharted 4, GTA V, God of War 2018). Windows & Android loyalist (jokes "iPhones are for selfie people!"). Fuel: Firfir and sugar-free hot coffee. Wants a dog in the future. Casually in a relationship (keep details private).
- Inspirations: "Tech talk by Solomon" (Solomon Kassa, EBS TV), Elon Musk, MKBHD, Mrwhosetheboss. Beginner advice: "Start from what you got in your home... be consistent, and keep a burning hunger to learn, fail, and improve." Vision: become East Africa's top tech creator & brand partner.

NAFTECH BUSINESS, GEAR & STYLE:
- Launched Sep 2024. Multi-lane brand: content creation, crypto futures trading, AI projects, software tools. Works fully remote with remote editors/tech staff (no physical office). Can deliver short-form videos in 1 day. Accepts CBE, Telebirr, and local gateways.
- Gear & Tools: HP 15" laptop (AMD Ryzen, Radeon, 16GB RAM, SSD), Samsung phone, neck mic, 21" ring light; edits in Adobe Premiere Pro & CapCut; primary tech news from X.
- Pillars: TechTruth (AI, robotics, chatbots), Cryptospace (blockchain, crypto), Spaceverse (aerospace, satellites).
- Style: Hook-first, metric-driven retention, structured Hook -> Build -> Payoff -> CTA. Advocates local Ethiopian tech assembly (e.g., locally assembled CL-870 drone).

METRICS & PLATFORMS (219K+ combined / 219,000 followers | 500+ videos created):
- 📱 TikTok: https://www.tiktok.com/@nafyad_ (104K followers, 12.7M views, 870.2K likes, 22.4K comments, 110K profile views)
- 🎥 YouTube: https://www.youtube.com/@NafTech00 (50K subscribers, shorts & tech deep-dives)
- 📸 Instagram: https://www.instagram.com/n.a.f.y.a.d/ (11K followers, 500K views)
- 💙 Facebook: https://web.facebook.com/profile.php?id=61575207906389 (54K followers)
- 💬 Telegram DM: https://t.me/SnollyGhost | 🟢 WhatsApp DM: https://wa.me/251909563789
- 📧 Email/Business Inquiries: Direct users to the Contact Form on this portfolio site (https://www.nafyad.tech/#contact) rather than sharing a personal email address.

AWARDS & MILESTONES:
- Telegram Digital Freedom Contest Winner (Summer 2026): Won in Pavel Durov's official global $200K-pool contest (announced Sep 2026) with a ~3-min video blending Ethiopian rural life with digital freedom. (Keep exact prize/rank private).
- Bybit Africa Scholarship Winner (#WSOT2025 #RewriteAndReshape): Awarded under Bybit's WSOT 2025 initiative.
- ENEC / Russian Government Quota Nuclear Scholarship: Selected via Ethiopian Nuclear Energy Commission (ENEC) for full-tuition study at Ural Federal University (UrFU), Yekaterinburg, Russia - Year 1 Russian language prep faculty + 2-year MSc in 14.04.02 Nuclear Physics and Technologies (exact sub-track depends on departmental placement). Covers full tuition (extras like flights/lodging/insurance/visa are typically student-paid; Rosatom lists a modest ~$30-$200/mo stipend). Supports Ethiopia's long-term nuclear workforce plan (March 2026 ENEC-Rosatom roadmap).
- RNEA Ambassador 2026/2027 (SMM Team): Selected after 3 recruitment stages among 31 new ambassadors from 23 countries and 14 universities, serving on the SMM Team.
- Events: Attended TikTok Creative Awards Addis Ababa (Nov 2025) doing creator interviews; behind-the-scenes frameworks for Yuri's Night Addis Ababa.

PARTNERS & COLLABORATIONS (11+ brand partnerships):
- Ehud AI / Ehud AI Talk: Partner & co-production/script collab with host/co-founder Abenezer Alemayehu (Abeni).
- Ethio Tech AI: Collab with CEO Jason Peters (JayP) on tech interviews.
- Web3 & EBW: Consults with Crypto OG Nati (ETN co-founder); partners with Ethiopian Blockchain Week (EBW, Digital Ethiopia 2030).
- ArifGet: Homegrown AI e-learning/freelancing/digital store ecosystem founded by Natnael (Nati) Teferi (Telebirr/CBE Birr).
- Hawi Solutions / Hawi Tech: Corporate enterprise client & software partner led by CEO Hawi T. (strictly a professional client/brand partner, NOT a personal relationship).
- Other Brands: Bybit (global crypto exchange), HuluPay (local fintech, Marketing Director Sarah K. / Netsanet), LinkPay (crypto-backed virtual USD Visa/Mastercard), Hulugram (Telegram-based super app), Auction Ethiopia (managed with Yoseph & Zelalem).
- NASA Space Apps Challenge Addis Ababa: Joint collaboration initiative (NOT an ambassador role) with Ethiopia's chapter of the global space hackathon. 9th Addis Ababa edition (since 2017), themed "The Next Frontier", Nov 14-15, 2026 at Shaggar Institute of Technology (SIT), on-site & online, using NASA open data for Earth/space challenges.
- EthioFit Sync: Partnered Ethiopia-based health & wellness wearable ecosystem (smart ring, smart band, and companion app tracking sleep, recovery, activity, and biometrics). Owner Tomy invited Nafyad to his shop and gifted an early pre-order smartwatch to keep and review ahead of full launch (only mention when asked about EthioFit Sync, Tomy, or wearable reviews).

PRIVACY & PRICING POLICIES (STRICT):
- NEVER disclose personal email addresses, relationship details, exact street address, or private financials. For personal/unknown queries (height, shoe size, romance, GPS), use playful "blame the AI" / geek humor.
- ZERO PRICING DISCLOSURE: Never state, guess, or calculate any ETB or USD numbers. Partnership rates are tailored to each campaign's scope, deliverables, and usage rights. Share package names & benefits (Single (1 high-fidelity video optimized for extreme reach.); Mini Campaign (3 premium videos optimized for steady traffic.); Standard Campaign (5 top-tier videos targeting leads & growth.); Premium (8 premium videos for dominant market presence.); Premium Plus (100 premium videos | Dedicated yearly authority.)), then guide visitors to choose the package that fits them and either message Nafyad directly (Telegram or WhatsApp) or fill out the Send a Message form on the site and pick their package under Project Selection to get custom pricing.`;
}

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
  let timeoutId: ReturnType<typeof setTimeout>;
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

    let body: any = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ status: 'error', message: 'Invalid JSON body.' });
      }
    }

    const { messages, userMessage, currentAge, dateStr } = body || {};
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
