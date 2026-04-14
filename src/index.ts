import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createWebhookHandler } from './webhook/handler.js';
import { markAsRead, sendMessage, startTyping, stopTyping } from './linq/client.js';
import { runAssistant } from './assistant/dispatch.js';

function cleanResponse(text: string): string {
  return text
    .replace(/\n\s*-\s*/g, ' - ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .trim();
}

function publicBaseUrl(): string {
  const explicit = process.env.PUBLIC_BASE_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/$/, '');
  }

  const railwayHost = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railwayHost) {
    const host = railwayHost.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return `https://${host}`;
  }

  const port = process.env.PORT || '3000';
  return `http://localhost:${port}`.replace(/\/$/, '');
}

async function detectNgrokUrl(): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch('http://localhost:4040/api/tunnels', { signal: controller.signal });
    clearTimeout(timeout);
    const data = (await resp.json()) as { tunnels: Array<{ public_url: string }> };
    const tunnel = data.tunnels.find((t) => t.public_url.startsWith('https://'));
    return tunnel?.public_url || null;
  } catch {
    return null;
  }
}

const app = express();
app.use(express.json({ limit: '2mb' }));

const publicDir = path.join(process.cwd(), 'public');
app.use(express.static(publicDir, { extensions: ['html'] }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'linq-imessage-assistant', time: new Date().toISOString() });
});

app.post('/api/chat', async (req, res) => {
  const shared = process.env.UI_SHARED_SECRET?.trim();
  if (shared) {
    const got = String(req.get('x-ui-secret') || '').trim();
    if (got !== shared) {
      res.status(401).json({ error: 'invalid_ui_secret' });
      return;
    }
  }

  const text = String(req.body?.text ?? '');
  const chatId = String(req.body?.chatId ?? 'web-ui').trim() || 'web-ui';
  if (!text.trim()) {
    res.status(400).json({ error: 'empty_message' });
    return;
  }

  try {
    const parts = await runAssistant({
      chatId,
      from: 'web-ui',
      text,
      messageId: `web-${Date.now()}`,
      images: [],
      audio: [],
      service: 'SMS',
    });

    const bubbles = parts
      .flatMap((p) => p.split('---'))
      .map((m) => cleanResponse(m))
      .filter((m) => m.length > 0);

    res.json({ messages: bubbles.length ? bubbles : ['(empty response)'] });
  } catch (e) {
    console.error('[api/chat]', e);
    res.status(500).json({ error: 'assistant_failed', detail: String(e) });
  }
});

app.post(
  '/webhook',
  createWebhookHandler(async (chatId, from, text, messageId, images, audio, _incomingEffect, incomingReplyTo, service) => {
    const start = Date.now();
    console.log(`[assistant] chat=${chatId} from=${from} text=${JSON.stringify(text).slice(0, 200)}`);

    await Promise.all([markAsRead(chatId), startTyping(chatId)]);

    try {
      const parts = await runAssistant({
        chatId,
        from,
        text,
        messageId,
        images,
        audio,
        service,
      });

      const bubbles = parts
        .flatMap((p) => p.split('---'))
        .map((m) => cleanResponse(m))
        .filter((m) => m.length > 0);

      const replyTo = incomingReplyTo ? { message_id: messageId } : undefined;

      for (let i = 0; i < bubbles.length; i++) {
        const chunk = bubbles[i];
        const messageReplyTo = i === 0 ? replyTo : undefined;
        await sendMessage(chatId, chunk, undefined, messageReplyTo);

        if (i < bubbles.length - 1) {
          const delay = 400 + Math.random() * 400;
          await new Promise((r) => setTimeout(r, delay));
        }
      }

      console.log(`[assistant] done in ${Date.now() - start}ms (${bubbles.length} bubble(s))`);
    } finally {
      try {
        await stopTyping(chatId);
      } catch (e) {
        console.warn('[assistant] stopTyping failed (non-fatal):', e);
      }
    }
  }),
);

const PORT = Number(process.env.PORT || 3000);

async function main() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd && !process.env.PUBLIC_BASE_URL?.trim() && !process.env.RAILWAY_PUBLIC_DOMAIN?.trim()) {
    const ngrok = await detectNgrokUrl();
    if (ngrok) {
      process.env.PUBLIC_BASE_URL = ngrok;
      console.log(`[main] Detected ngrok URL: ${ngrok}`);
    }
  }

  const host = process.env.LISTEN_HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(
      [
        '',
        'linq-imessage-assistant',
        `listening: http://${host}:${PORT}`,
        `web UI:  ${publicBaseUrl()}/`,
        `chat API: ${publicBaseUrl()}/api/chat`,
        `webhook: ${publicBaseUrl()}/webhook`,
        '',
      ].join('\n'),
    );
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
