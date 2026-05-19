import api from '../api/axios';

export interface Friend {
  id: number;
  username: string;
  display_name: string;
  avatar: string | null;
  is_pro: boolean;
}

export async function getFriends(): Promise<Friend[]> {
  const { data } = await api.get<Friend[]>(`/api/social/`);
  return data;
}

export async function addFriend(username: string): Promise<{ message: string; status?: string }> {
  const { data } = await api.post<{ message: string; status?: string }>(`/api/social/add/`, { username });
  return data;
}

export async function removeFriend(friendId: number): Promise<{ message: string }> {
  const { data } = await api.post<{ message: string }>(`/api/social/remove/`, { friend_id: friendId });
  return data;
}
