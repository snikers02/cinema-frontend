/** Відповідь RoomSerializer (бекенд) */
export interface Room {
  id: string;
  /** Назва кімнати */
  name?: string;
  /** Публічна чи приватна */
  is_public?: boolean;
  /** Короткий код для запрошення */
  invite_code?: string;
  members_count?: number;
  creator: number;
  creator_name: string;
  created_at: string;
}

/**
 * Елемент списку GET /api/rooms/my/ — кімната без nested movie_details
 * (на відміну від GET /api/movies/active-rooms/).
 */
export interface MyRoomListItem {
  id: string;
  name: string;
  is_public: boolean;
  invite_code: string;
  creator: number;
  creator_name: string;
  members_count?: number;
  created_at: string;
}

/** Учасник кімнати (як повертає ядро в GET /api/rooms/<uuid>/) */
export interface RoomParticipant {
  id: number;
  username: string;
}

/**
 * Детальна кімната — ядро: GET /api/rooms/<uuid>/
 * Поля `participants` / `members` — залежно від бекенду.
 */
export interface RoomDetailResponse {
  id: string;
  name: string;
  is_public?: boolean;
  invite_code?: string;
  creator?: number;
  creator_name?: string;
  /** Поточний клієнт — власник кімнати (керування відтворенням по WS) */
  is_owner?: boolean;
  members_count?: number;
  created_at?: string;
  participants?: RoomParticipant[];
  members?: RoomParticipant[];
}

/** Пульт відтворення: API `is_owner` або збіг creator з id користувача */
export function isUserRoomOwner(room: RoomDetailResponse | null, userId: number | undefined): boolean {
  if (!room) return false;
  if (typeof room.is_owner === 'boolean') return room.is_owner;
  if (userId != null && room.creator != null) return userId === room.creator;
  return false;
}
