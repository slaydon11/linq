import Anthropic from '@anthropic-ai/sdk';
import type { ExtractedMedia } from '../webhook/types.js';
import type { MessageService } from '../webhook/handler.js';

export type LinqInbound = {
  chatId: string;
  from: string;
  text: string;
  messageId: string;
  images: ExtractedMedia[];
  audio: ExtractedMedia[];
  service?: MessageService;
};

const history = new Map<string, Anthropic.Messages.MessageParam[]>();
const MAX_MESSAGES = 24;

function getHistory(chatId: string): Anthropic.Messages.MessageParam[] {
  let h = history.get(chatId);
  if (!h) {
    h = [];
    history.set(chatId, h);
  }
  return h;
}

export function clearHistory(chatId: string) {
  history.delete(chatId);
}

function parseDownstreamPayload(data: unknown): string[] {
  if (!data || typeof data !== 'object') {
    return ['(downstream returned empty body)'];
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.text === 'string' && obj.text.trim()) {
    return [obj.text.trim()];
  }
  if (typeof obj.reply === 'string' && obj.reply.trim()) {
    return [obj.reply.trim()];
  }
  if (Array.isArray(obj.messages)) {
    return obj.messages
      .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      .map((m) => m.trim());
  }
  return [JSON.stringify(data).slice(0, 4000)];
}

export async function runAssistant(inbound: LinqInbound): Promise<string[]> {
  const text = inbound.text.trim();

  if (text === '/clear') {
    clearHistory(inbound.chatId);
    return ['Conversation cleared.'];
  }

  const downstream = process.env.ASSISTANT_WEBHOOK_URL?.trim();
  if (downstream) {
    const secret = process.env.ASSISTANT_WEBHOOK_SECRET?.trim();
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-linq-chat-id': inbound.chatId,
      'x-linq-from': inbound.from,
    };
    if (secret) {
      headers.authorization = `Bearer ${secret}`;
    }

    const body = {
      schema: 'linq-bridge.v1',
      event_type: 'message.received',
      chat_id: inbound.chatId,
      from: inbound.from,
      text: inbound.text,
      message_id: inbound.messageId,
      images: inbound.images,
      audio: inbound.audio,
      service: inbound.service ?? null,
    };

    const res = await fetch(downstream, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    const raw = await res.text();
    if (!res.ok) {
      return [`Assistant webhook error (${res.status}): ${raw.slice(0, 1500)}`];
    }

    let parsed: unknown = raw;
    try {
      parsed = raw.length ? JSON.parse(raw) : {};
    } catch {
      return [raw.trim() || '(downstream returned non-JSON)'];
    }

    return parseDownstreamPayload(parsed);
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!anthropicKey) {
    return [
      'This Linq bridge is running without ASSISTANT_WEBHOOK_URL and without ANTHROPIC_API_KEY.\n\n' +
        'Set ASSISTANT_WEBHOOK_URL to your existing assistant HTTP endpoint (recommended), ' +
        'or set ANTHROPIC_API_KEY for a lightweight fallback chat.',
    ];
  }

  const client = new Anthropic({ apiKey: anthropicKey });
  const h = getHistory(inbound.chatId);

  const userContent: Anthropic.Messages.ContentBlockParam[] = [];
  if (inbound.text.trim()) {
    userContent.push({ type: 'text', text: inbound.text });
  }
  for (const img of inbound.images) {
    userContent.push({
      type: 'image',
      source: { type: 'url', url: img.url },
    });
  }
  if (inbound.audio.length) {
    userContent.push({
      type: 'text',
      text: `(Voice memo received; not transcribed in fallback mode. URLs: ${inbound.audio.map((a) => a.url).join(', ')})`,
    });
  }

  if (userContent.length === 0) {
    userContent.push({ type: 'text', text: '(empty message)' });
  }

  h.push({ role: 'user', content: userContent });

  const model = process.env.ANTHROPIC_MODEL?.trim() || 'claude-sonnet-4-20250514';

  const resp = await client.messages.create({
    model,
    max_tokens: 1200,
    system:
      'You are replying via iMessage. Be concise and readable on a phone. ' +
      'This is a fallback mode: integrations (Pipedrive/Slack/Granola) should live behind ASSISTANT_WEBHOOK_URL in production.',
    messages: h.slice(-MAX_MESSAGES),
  });

  const outText =
    resp.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim() || '…';

  h.push({ role: 'assistant', content: outText });
  return [outText];
}
