const thread = document.getElementById('thread');
const input = document.getElementById('msg');
const sendBtn = document.getElementById('send');
const status = document.getElementById('status');
const newChatBtn = document.getElementById('newChat');

const STORAGE_KEY = 'assistant_web_chat_id';
const SECRET = new URLSearchParams(window.location.search).get('key') || '';

function chatId() {
  let id = localStorage.getItem(STORAGE_KEY);
  if (!id) {
    id = `web-${crypto.randomUUID()}`;
    localStorage.setItem(STORAGE_KEY, id);
  }
  return id;
}

function el(className, text) {
  const node = document.createElement('div');
  node.className = className;
  node.textContent = text;
  return node;
}

function scrollToBottom() {
  thread.scrollTop = thread.scrollHeight;
}

function autosize() {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
}

async function send() {
  const text = input.value.trim();
  if (!text) return;

  input.value = '';
  autosize();

  thread.appendChild(el('bubble user', text));
  scrollToBottom();

  sendBtn.disabled = true;
  status.textContent = 'Thinking…';

  try {
    const headers = { 'content-type': 'application/json' };
    if (SECRET) headers['x-ui-secret'] = SECRET;

    const res = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text, chatId: chatId() }),
    });

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof payload?.error === 'string' ? payload.error : `Request failed (${res.status})`;
      thread.appendChild(el('bubble assistant', msg));
      status.textContent = 'Error';
      scrollToBottom();
      return;
    }

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    if (messages.length === 0) {
      thread.appendChild(el('bubble assistant', '(No response)'));
    } else {
      for (const m of messages) {
        thread.appendChild(el('bubble assistant', String(m)));
      }
    }

    status.textContent = 'Ready';
  } catch (e) {
    thread.appendChild(el('bubble assistant', `Network error: ${String(e)}`));
    status.textContent = 'Offline';
  } finally {
    sendBtn.disabled = false;
    input.focus();
    scrollToBottom();
  }
}

sendBtn.addEventListener('click', () => void send());

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void send();
  }
});

input.addEventListener('input', autosize);

thread.appendChild(
  el(
    'bubble meta',
    'Tip: this uses the same `/api/chat` pipeline as the Linq bridge. Commands like /clear still work.',
  ),
);
autosize();
input.focus();

newChatBtn?.addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEY);
  location.reload();
});
