import api from '../api/axios';

export async function recordActivity(
  movieId: string,
  roomId: string | null,
  seconds: number
): Promise<{ message: string; watched_count: number }> {
  const { data } = await api.post<{ message: string; watched_count: number }>(`/api/activity/record/`, {
    movie_id: movieId,
    room_id: roomId,
    seconds,
  });
  return data;
}
