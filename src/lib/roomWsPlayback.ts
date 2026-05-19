/**
 * Синхронізація відтворення в кімнаті по WebSocket.
 *
 * **`time` у playback-повідомленнях** — це **позиція на шкалі відео в секундах** від початку
 * поточного файлу (те саме, що `HTMLMediaElement.currentTime`),
 * а не «годинник», не Unix-час і не мітка «коли натиснули» на сервері.
 *
 * - `initial_sync` — з якої секунди і чи йде відтворення при вході / ресинку.
 * - `pause` — зупинитися на цій секунді траси.
 * - `play` — перемотати на цю секунду й відтворювати (або лише відтворювати, якщо позиція вже там).
 */
export type WsPlaybackMessage =
  | { type: 'initial_sync'; time: number; is_playing: boolean }
  | { type: 'pause'; time: number }
  | { type: 'play'; time: number };

function asFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1') return true;
  if (v === 0 || v === '0') return false;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return null;
}

export function parsePlaybackWsMessage(raw: string): WsPlaybackMessage | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o.type !== 'string') return null;

    if (o.type === 'initial_sync') {
      const time = asFiniteNumber(o.time);
      const is_playing = asBool(o.is_playing);
      if (time != null && is_playing != null) {
        return { type: 'initial_sync', time, is_playing };
      }
      return null;
    }

    if (o.type === 'pause') {
      const time = asFiniteNumber(o.time);
      if (time != null) return { type: 'pause', time };
      return null;
    }

    if (o.type === 'play') {
      const time = asFiniteNumber(o.time);
      if (time != null) return { type: 'play', time };
      return null;
    }
  } catch {
    /* не JSON / інший формат */
  }
  return null;
}

/** Відправити подію відтворення; `payload.time` — секунди позиції на шкалі відео (`currentTime`). */
export function sendPlaybackJson(ws: WebSocket | null, payload: { type: string; time: number }): void {
  if (ws == null || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

/** Реакція в кімнаті: `{ "type": "reaction.send", "emoji": "❤️" }` — повертає emoji або null. */
export function parseReactionWsMessage(raw: string): string | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || o.type !== 'reaction.send') return null;
    if (typeof o.emoji !== 'string') return null;
    const emoji = o.emoji.trim();
    return emoji.length > 0 ? emoji : null;
  } catch {
    return null;
  }
}

// --- Пристутність (хто зайшов/вийшов з кімнати) ---

export type WsPresenceMessage =
  | { type: 'user_joined'; username: string; user_id: number }
  | { type: 'user_left'; username: string };

function parseUserId(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return null;
}

export function parsePresenceWsMessage(raw: string): WsPresenceMessage | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o.type !== 'string') return null;
    if (o.type === 'user_joined' && typeof o.username === 'string') {
      const user_id = parseUserId(o.user_id);
      if (user_id == null) return null;
      return { type: 'user_joined', username: o.username, user_id };
    }
    if (o.type === 'user_left' && typeof o.username === 'string') {
      return { type: 'user_left', username: o.username };
    }
  } catch {
    /* ignore */
  }
  return null;
}
