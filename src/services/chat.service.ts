import api from '../api/axios';
import { CHAT_API_PATH } from '../config/api';

export interface ChatHistoryItem {
  id: number;
  username: string;
  text: string;
  created_at: string;
}

/**
 * Історія чату — плагін чату.
 * GET /api/chat/history/<uuid>/
 */
export async function getChatHistory(roomId: string): Promise<ChatHistoryItem[]> {
  const { data } = await api.get<ChatHistoryItem[]>(`${CHAT_API_PATH}/history/${roomId}/`);
  return data;
}

