import api from '../api/axios';

export interface UserProfile {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  display_name: string;
  avatar: string | null;
  bio: string;
  is_pro: boolean;
  date_joined: string;
  stats: {
    watched_count: number;
    watched_hours: number;
    rooms_count: number;
    friends_count: number;
  };
  recent_activity: {
    id: string;
    movie_title: string;
    room_id: string | null;
    watched_at: string;
    watched_seconds: number;
  }[];
  achievements: {
    id: string;
    name: string;
    key: string;
    description: string;
    icon: string;
    earned: boolean;
    earned_at: string | null;
  }[];
}

export async function getUserProfile(): Promise<UserProfile> {
  const { data } = await api.get<UserProfile>(`/api/users/profile/me/`);
  return data;
}

export async function updateUserProfile(payload: FormData): Promise<UserProfile> {
  const { data } = await api.put<UserProfile>(`/api/users/profile/me/`, payload, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return data;
}
