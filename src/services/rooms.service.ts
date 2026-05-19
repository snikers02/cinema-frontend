import api from '../api/axios';
import { ROOMS_API_PATH, ROOMS_MY_LIST_SEGMENT } from '../config/api';
import type { MyRoomListItem, Room, RoomDetailResponse } from '../types/room';

export interface CreateRoomPayload {
  /** Назва кімнати (вимагає бекенд) */
  name: string;
  /** Числовий id або UUID — як повертає API фільму */
  movie_id?: number | string;
  /** Публічна (у каталозі) чи приватна */
  is_public: boolean;
  video_type?: 'FILE' | 'YOUTUBE';
  youtube_url?: string;
}

export async function createRoom(payload: CreateRoomPayload): Promise<Room> {
  const { data } = await api.post<Room>(`${ROOMS_API_PATH}/`, payload);
  return data;
}

function unwrapRoomList(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && 'results' in data) {
    const r = (data as { results: unknown }).results;
    if (Array.isArray(r)) return r;
  }
  return [];
}

/**
 * Кімнати поточного користувача (модель Room, без movie_details).
 * GET /api/rooms/my/
 */
export async function getMyRooms(): Promise<MyRoomListItem[]> {
  const { data } = await api.get<unknown>(`${ROOMS_API_PATH}/${ROOMS_MY_LIST_SEGMENT}/`);
  return unwrapRoomList(data) as MyRoomListItem[];
}

/**
 * Деталі кімнати (назва, учасники) — ядро.
 * GET /api/rooms/<uuid>/
 */
export async function getRoomById(roomId: string): Promise<RoomDetailResponse> {
  const { data } = await api.get<RoomDetailResponse>(`${ROOMS_API_PATH}/${roomId}/`);
  return data;
}

export interface JoinRoomByCodeResponse {
  message: string;
  room_id: string;
  room_name: string;
}

/**
 * Вхід у кімнату за запрошенням (короткий код).
 * POST /api/rooms/join-by-code/ — тіло: { "invite_code": "…" }
 */
export async function joinRoomByInviteCode(
  inviteCode: string,
): Promise<JoinRoomByCodeResponse> {
  const { data } = await api.post<JoinRoomByCodeResponse>(
    `${ROOMS_API_PATH}/join-by-code/`,
    { invite_code: inviteCode.trim() },
  );
  return data;
}

/** Для JSON: числовий рядок → number, інакше (наприклад UUID) → string */
export function movieIdForRoomPayload(id: string): number | string {
  const t = id.trim();
  if (/^\d+$/.test(t)) return Number(t);
  return t;
}
