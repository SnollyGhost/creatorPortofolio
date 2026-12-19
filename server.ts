import express from "express";
import nodemailer from "nodemailer";
import dotenv from "dotenv";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { getSystemInstruction } from "./src/lib/ai-prompt";
import {
  checkRateLimit,
  getClientIp,
  escapeHtml,
  sanitizeSingleLine,
  sanitizeMultiLine,
  isValidEmail,
  buildValidatedInteractionInput,
} from "./src/lib/api-helpers";

// Try to load .env in development
if (process.env.NODE_ENV !== "production") {
  dotenv.config();
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "100kb" }));

// Redirect legacy domains (nafyad.vercel.app, naftech.vercel.app) to primary domain nafyad.tech
app.use((req, res, next) => {
  const host = req.headers.host;
  if (host && (host.includes("nafyad.vercel.app") || host.includes("naftech.vercel.app"))) {
    return res.redirect(301, `https://www.nafyad.tech${req.originalUrl}`);
  }
  next();
});

// Singleton Gemini client cache (avoids per-request client & connection overhead)
let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedAiClient;
}

// Transporter cache
let transporter: nodemailer.Transporter | null = null;

function getTransporter() {
  const user = (process.env.SMTP_USER || "nafyaddachasa91@gmail.com").trim();
  const pass = (process.env.SMTP_PASS || "").replace(/\s+/g, "");

  if (!transporter && pass) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });
  }
  return { transporter, user, pass };
}

// Helper to race a promise against a timeout
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error("TimeoutError"));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

// Chatbot API Endpoint (Secure server-side proxy with rate limiting, validation & low-latency SSE streaming)
app.post("/api/chat", async (req, res) => {
  try {
    const ip = getClientIp(req.headers, req.socket.remoteAddress);
    const rate = checkRateLimit(`chat:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSeconds));
      return res.status(429).json({
        status: "error",
        message: "Too many messages. Please wait a moment and try again.",
      });
    }

    const { messages, userMessage, currentAge, dateStr } = req.body || {};
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(200).json({ status: "error", message: "GEMINI_API_KEY is not configured in local environment variables." });
    }

    const { input, error: validationError } = buildValidatedInteractionInput(messages, userMessage);
    if (validationError) {
      return res.status(400).json({ status: "error", message: validationError });
    }

    const safeDate = sanitizeSingleLine(dateStr, 60) || new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const safeAge = typeof currentAge === "number" && currentAge > 10 && currentAge < 120 ? Math.floor(currentAge) : 25;
    const systemPrompt = getSystemInstruction(safeDate, safeAge);

    const ai = getAiClient(apiKey);
    const modelConfigs: { model: string; thinkingLevel: "minimal" | "low" }[] = [
      { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
      { model: "gemini-helium", thinkingLevel: "minimal" },
    ];

    const wantsStream = req.headers.accept?.includes("text/event-stream") || req.query.stream === "true";

    if (wantsStream) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      let clientClosed = false;
      res.on("close", () => {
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

          // Wait up to 10s for the first text delta before committing this model
          const waitForFirstText = async (): Promise<string | null> => {
            while (!clientClosed) {
              const step = await iterator!.next();
              if (step.done) return null;
              const ev = step.value;
              if (ev?.event_type === "step.delta" && ev?.delta?.type === "text" && ev.delta.text) {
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
            if (ev?.event_type === "step.delta" && ev?.delta?.type === "text" && ev.delta.text) {
              wroteChunk = true;
              res.write(`data: ${JSON.stringify({ text: ev.delta.text })}\n\n`);
            }
          }

          if (!wroteChunk && !clientClosed) {
            throw new Error("Empty model stream response");
          }

          if (!clientClosed) {
            res.write("data: [DONE]\n\n");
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
              res.write("data: [DONE]\n\n");
              res.end();
            }
            streamed = true;
            break;
          }
        }
      }

      if (!streamed && !clientClosed) {
        const rawMsg = lastError?.message || "All model streaming options failed.";
        const cleanMsg = rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("API key not valid")
          ? "API key not valid. Please pass a valid Gemini API key."
          : "AI assistant is temporarily busy. Please try again in a moment.";
        res.write(`data: ${JSON.stringify({ error: cleanMsg })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      }
      return;
    }

    // Non-streaming fallback
    let reply = "";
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
          reply = textResult.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
          break;
        }
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!reply) {
      throw lastError || new Error("All model fallback options failed.");
    }

    return res.json({ status: "ok", reply });
  } catch (error: any) {
    console.error("Gemini API local server error:", error);
    if (!res.headersSent) {
      return res.status(500).json({ status: "error", message: "AI service is temporarily unavailable." });
    } else if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: "Stream interrupted." })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    }
  }
});

// Health Check (Local/Preview)
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    environment: {
      userSet: !!process.env.SMTP_USER,
      passSet: !!process.env.SMTP_PASS,
      isLocal: !process.env.VERCEL,
    },
  });
});

// Notify endpoint (Local/Preview) with rate limiting, validation & single-pass HTML escaping
app.post("/api/notify", async (req, res) => {
  try {
    const ip = getClientIp(req.headers, req.socket.remoteAddress);
    const rate = checkRateLimit(`notify:${ip}`, 5, 10 * 60_000);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSeconds));
      return res.status(429).json({
        status: "error",
        message: "Too many inquiries sent recently. Please wait a few minutes or message on Telegram/WhatsApp.",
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
      return res.status(400).json({ status: "error", message: "Please complete all required fields." });
    }
    if (!isValidEmail(rawEmail)) {
      return res.status(400).json({ status: "error", message: "Please provide a valid email address." });
    }

    const { transporter, user, pass } = getTransporter();

    if (!pass) {
      return res.status(503).json({ status: "error", message: "Email service is not configured yet. Please reach out via Telegram or WhatsApp." });
    }

    if (!transporter) {
      return res.status(500).json({ status: "error", message: "Email service unavailable." });
    }

    const mailOptions = {
      from: `"NafTech Portfolio" <${user}>`,
      to: user,
      replyTo: rawEmail,
      subject: `New Brief from ${rawName}`,
      text: `Name: ${rawName}\nEmail: ${rawEmail}\nPhone: ${rawPhone}\nChannel: ${rawMethod}\nCompany: ${rawCompany}\nProject: ${rawPkg}\nMessage: ${rawMessage}`,
      html: `
        <div style="font-family:sans-serif;background:#030303;color:#f5f5f5;padding:32px;border-radius:16px;">
          <h2 style="color:#a855f7;margin:0 0 16px;">New Portfolio Brief</h2>
          <p><strong>Name:</strong> ${escapeHtml(rawName)}</p>
          <p><strong>Email:</strong> ${escapeHtml(rawEmail)}</p>
          <p><strong>Phone:</strong> ${escapeHtml(rawPhone)}</p>
          <p><strong>Channel:</strong> ${escapeHtml(rawMethod.toUpperCase())}</p>
          <p><strong>Company:</strong> ${escapeHtml(rawCompany || "N/A")}</p>
          <p><strong>Project:</strong> ${escapeHtml(rawPkg)}</p>
          <div style="background:#111;padding:16px;border-radius:10px;margin-top:16px;">
            <p style="margin:0;white-space:pre-wrap;">${escapeHtml(rawMessage || "No description provided.")}</p>
          </div>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    return res.status(200).json({ status: "ok" });
  } catch (error: any) {
    console.error("Local notify error:", error);
    return res.status(500).json({ status: "error", message: "Failed to send message. Please try Telegram or WhatsApp." });
  }
});

const PORT = 3000;

async function bootstrap() {
  if (process.env.NODE_ENV !== "production") {
    // Local dev/preview with Vite
    try {
      const { createServer } = await import("vite");
      const vite = await createServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch (e) {
      console.error("Failed to start Vite middleware:", e);
    }
  } else {
    // Production serving with long-lived immutable caching on hashed Vite assets
    const distPath = path.join(process.cwd(), "dist");
    const assetsPath = path.join(distPath, "assets");

    app.use(
      "/assets",
      express.static(assetsPath, {
        maxAge: "1y",
        immutable: true,
      })
    );

    app.use(
      express.static(distPath, {
        maxAge: "1h",
        index: false,
      })
    );

    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on port ${PORT}`);
  });
}

bootstrap();

export default app;
