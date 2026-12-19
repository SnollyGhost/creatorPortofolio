import type { VercelRequest, VercelResponse } from '@vercel/node';
import nodemailer from 'nodemailer';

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

function escapeHtml(str: unknown): string {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanitizeSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  try {
    const ip = getClientIp(req.headers, req.socket?.remoteAddress);
    const rate = checkRateLimit(`notify:${ip}`, 5, 10 * 60_000);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        status: 'error',
        message: 'Too many inquiries sent recently. Please wait a few minutes or message on Telegram/WhatsApp.',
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

    const rawName = sanitizeSingleLine(body?.name, 100);
    const rawEmail = sanitizeSingleLine(body?.email, 160);
    const rawPhone = sanitizeSingleLine(body?.phone, 50);
    const rawCompany = sanitizeSingleLine(body?.company, 100);
    const rawPkg = sanitizeSingleLine(body?.package, 100);
    const rawMethod = sanitizeSingleLine(body?.preferredMethod, 20);
    const rawMessage = sanitizeMultiLine(body?.message, 2000);

    if (!rawName || !rawEmail || !rawPhone || !rawPkg) {
      return res.status(400).json({ status: 'error', message: 'Please complete all required fields.' });
    }
    if (!isValidEmail(rawEmail)) {
      return res.status(400).json({ status: 'error', message: 'Please provide a valid email address.' });
    }

    const SMTP_USER = (process.env.SMTP_USER || 'nafyaddachasa91@gmail.com').trim();
    const SMTP_PASS = (process.env.SMTP_PASS || '').replace(/\s+/g, '');

    if (!SMTP_PASS) {
      return res.status(503).json({
        status: 'error',
        message: 'Email service is not configured yet. Please reach out via Telegram or WhatsApp.',
      });
    }

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });

    const mailOptions = {
      from: `"NafTech Portfolio" <${SMTP_USER}>`,
      to: SMTP_USER,
      replyTo: rawEmail,
      subject: `New Brief from ${rawName}`,
      text: `Name: ${rawName}\nEmail: ${rawEmail}\nPhone: ${rawPhone}\nMethod: ${rawMethod}\nCompany: ${rawCompany}\nProject: ${rawPkg}\nMessage: ${rawMessage}`,
      html: `
        <div style="font-family:sans-serif;background:#030303;color:#f5f5f5;padding:32px;border-radius:16px;">
          <h2 style="color:#a855f7;margin:0 0 16px;">New Portfolio Brief</h2>
          <p><strong>Name:</strong> ${escapeHtml(rawName)}</p>
          <p><strong>Email:</strong> ${escapeHtml(rawEmail)}</p>
          <p><strong>Phone:</strong> ${escapeHtml(rawPhone)}</p>
          <p><strong>Channel:</strong> ${escapeHtml(rawMethod.toUpperCase())}</p>
          <p><strong>Company:</strong> ${escapeHtml(rawCompany || 'N/A')}</p>
          <p><strong>Project:</strong> ${escapeHtml(rawPkg)}</p>
          <div style="background:#111;padding:16px;border-radius:10px;margin-top:16px;">
            <p style="margin:0;white-space:pre-wrap;">${escapeHtml(rawMessage || 'No description provided.')}</p>
          </div>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    return res.status(200).json({ status: 'ok', message: 'Inquiry transmitted successfully' });
  } catch (error: any) {
    console.error('SERVERLESS ERROR:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to send message. Please try Telegram or WhatsApp.',
    });
  }
}
