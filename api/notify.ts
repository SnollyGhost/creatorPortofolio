import type { VercelRequest, VercelResponse } from '@vercel/node';
import nodemailer from 'nodemailer';
import {
  checkRateLimit,
  getClientIp,
  escapeHtml,
  sanitizeSingleLine,
  sanitizeMultiLine,
  isValidEmail,
} from '../src/lib/api-helpers';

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

    const rawName = sanitizeSingleLine(req.body?.name, 100);
    const rawEmail = sanitizeSingleLine(req.body?.email, 160);
    const rawPhone = sanitizeSingleLine(req.body?.phone, 50);
    const rawCompany = sanitizeSingleLine(req.body?.company, 100);
    const rawPkg = sanitizeSingleLine(req.body?.package, 100);
    const rawMethod = sanitizeSingleLine(req.body?.preferredMethod, 20);
    const rawMessage = sanitizeMultiLine(req.body?.message, 2000);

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
