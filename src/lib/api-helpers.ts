export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 2000;

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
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

export function getClientIp(headers: Record<string, string | string[] | undefined>, fallback?: string): string {
  const forwarded = headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].split(',')[0].trim();
  }
  return fallback || 'unknown';
}

export function escapeHtml(str: unknown): string {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function sanitizeSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

export function sanitizeMultiLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

export interface InteractionStepInput {
  type: 'user_input' | 'model_output';
  content: { type: 'text'; text: string }[];
}

export function buildValidatedInteractionInput(rawMessages: unknown, rawUserMessage: unknown): {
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
