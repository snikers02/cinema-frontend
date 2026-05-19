export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? 'http://127.0.0.1:8000';

export const API_PREFIX = '/api/users';

export const MOVIES_API_PATH = '/api/movies';

export const ROOMS_API_PATH = '/api/rooms';

export const CHAT_API_PATH = '/api/chat';

export const ROOMS_MY_LIST_SEGMENT =
  (import.meta.env.VITE_ROOMS_MY_LIST as string | undefined)?.replace(/^\//, '').replace(/\/$/, '') ?? 'my';


export function getRoomWebSocketUrl(roomId: string): string {
  const customBase = import.meta.env.VITE_WS_ROOM_BASE_URL as string | undefined;
  let baseUrl: string;
  if (customBase?.trim()) {
    baseUrl = `${customBase.replace(/\/$/, '')}/${roomId}/`;
  } else {
    const api = new URL(
      API_BASE_URL.startsWith('http') ? API_BASE_URL : `http://${API_BASE_URL}`,
    );
    const wsProto = api.protocol === 'https:' ? 'wss:' : 'ws:';
    const path = (import.meta.env.VITE_ROOM_WS_PATH as string | undefined) ?? '/ws/room';
    const normalized = path.replace(/\/?$/, '/');
    baseUrl = `${wsProto}//${api.host}${normalized}${roomId}/`;
  }
  const token = localStorage.getItem('token');
  if (!token) return baseUrl;
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}token=${encodeURIComponent(token)}`;
}
