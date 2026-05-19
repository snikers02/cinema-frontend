import api from '../api/axios';

export interface AuthorizedUserController {
  userId: number;
  username: string;
}

export interface RoomRulesResponse {
  room_id: string;
  anyone_can_control: boolean;
  authorized_users: AuthorizedUserController[];
  can_control?: boolean;
}

/**
 * Отримати правила синхронізації та список дозволених користувачів
 * GET /api/sync/rules/<room_id>/
 */
export async function getRoomPlaybackRules(roomId: string): Promise<RoomRulesResponse> {
  const { data } = await api.get<RoomRulesResponse>(`/api/sync/rules/${roomId}/`);
  return data;
}

/**
 * Оновити загальне налаштування кімнати (тільки для власника)
 * POST /api/sync/rules/<room_id>/ — { anyone_can_control: boolean }
 */
export async function updateRoomPlaybackRules(
  roomId: string,
  anyoneCanControl: boolean
): Promise<RoomRulesResponse> {
  const { data } = await api.post<RoomRulesResponse>(`/api/sync/rules/${roomId}/`, {
    anyone_can_control: anyoneCanControl
  });
  return data;
}

/**
 * Надати індивідуальні права керування ("пульт") учаснику (тільки для власника)
 * POST /api/sync/rules/<room_id>/grant/ — { user_id: number } або { username: string }
 */
export async function grantPlaybackControl(
  roomId: string,
  target: { userId?: number; username?: string }
): Promise<RoomRulesResponse> {
  const payload: Record<string, unknown> = {};
  if (target.userId != null) payload.user_id = target.userId;
  if (target.username != null) payload.username = target.username;

  const { data } = await api.post<RoomRulesResponse>(`/api/sync/rules/${roomId}/grant/`, payload);
  return data;
}

/**
 * Забрати індивідуальні права керування ("пульт") у учасника (тільки для власника)
 * POST /api/sync/rules/<room_id>/revoke/ — { user_id: number }
 */
export async function revokePlaybackControl(
  roomId: string,
  userId: number
): Promise<RoomRulesResponse> {
  const { data } = await api.post<RoomRulesResponse>(`/api/sync/rules/${roomId}/revoke/`, {
    user_id: userId
  });
  return data;
}
