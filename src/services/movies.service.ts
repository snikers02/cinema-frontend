import api from '../api/axios';
import { API_BASE_URL, MOVIES_API_PATH } from '../config/api';
import type { Movie } from '../types/movie';

export interface CreateMovieInput {
  title: string;
  description?: string;
  videoFile: File;
  posterFile?: File | null;
}

/**
 * Створення фільму (multipart).
 */
export async function createMovie(input: CreateMovieInput): Promise<Movie> {
  const formData = new FormData();
  formData.append('title', input.title);
  if (input.description != null) {
    formData.append('description', input.description);
  }
  formData.append('video_file', input.videoFile);
  if (input.posterFile) {
    formData.append('poster', input.posterFile);
  }

  const { data } = await api.post<Movie>(`${MOVIES_API_PATH}/`, formData);
  return data;
}

/**
 * Отримання списку всіх фільмів (GET запит)
 * САМЕ ЦІЄЇ ФУНКЦІЇ У ВАС НЕ ВИСТАЧАЛО
 */
export async function getMovies(): Promise<Movie[]> {
  const { data } = await api.get<Movie[]>(`${MOVIES_API_PATH}/`);
  return data;
}

/**
 * Фільми/дані, прив’язані до кімнати (перевірка після створення кімнати).
 * GET /api/movies/room/<uuid>/
 */
export async function getMoviesByRoomId(roomId: string): Promise<unknown> {
  const { data } = await api.get<unknown>(`${MOVIES_API_PATH}/room/${roomId}/`);
  return data;
}

/** Нормалізовані поля плеєра з відповіді плагіна. */
export interface RoomMovieData {
  video_file: string | null;
  poster: string | null;
  title: string;
  id?: string;
  video_type?: 'FILE' | 'YOUTUBE';
  youtube_url?: string | null;
}

/** Відносні шляхи з бекенду (/media/...) → повний URL для <video src> */
function resolveMediaUrl(urlOrPath: string): string {
  const t = urlOrPath.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (t.startsWith('/')) {
    return `${API_BASE_URL.replace(/\/$/, '')}${t}`;
  }
  return t;
}

function movieObjectToRoomData(m: Record<string, unknown>): RoomMovieData | null {
  const videoType = (m.video_type === 'YOUTUBE' ? 'YOUTUBE' : 'FILE') as 'FILE' | 'YOUTUBE';
  if (videoType === 'FILE' && typeof m.video_file !== 'string') return null;

  return {
    video_file: typeof m.video_file === 'string' ? resolveMediaUrl(m.video_file) : null,
    poster: typeof m.poster === 'string' ? resolveMediaUrl(m.poster) : null,
    title: typeof m.title === 'string' ? m.title : 'Відео',
    id: typeof m.id === 'string' ? m.id : undefined,
    video_type: videoType,
    youtube_url: typeof m.youtube_url === 'string' ? m.youtube_url : null,
  };
}

function parseRoomMovieResponse(raw: unknown): RoomMovieData | null {
  if (raw == null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.video_file === 'string' || o.video_type === 'YOUTUBE') {
    return movieObjectToRoomData(o);
  }
  for (const key of ['movie', 'movie_details'] as const) {
    const nested = o[key];
    if (nested != null && typeof nested === 'object') {
      const data = movieObjectToRoomData(nested as Record<string, unknown>);
      if (data) return data;
    }
  }
  return null;
}

/**
 * Контент фільму для кімнати (посилання на .mp4) — плагін фільмів.
 * GET /api/movies/room/<uuid>/
 */
export async function getRoomMovieData(roomId: string): Promise<RoomMovieData | null> {
  const raw = await getMoviesByRoomId(roomId);
  return parseRoomMovieResponse(raw);
}

export type ActiveRoom = {
  room_id: string;
  movie_details: Pick<Movie, 'id' | 'title' | 'poster' | 'video_file'>;
};

/**
 * Активні кімнати (головна сторінка).
 * GET /api/movies/active-rooms/
 */
export async function getActiveRooms(): Promise<ActiveRoom[]> {
  const { data } = await api.get<ActiveRoom[]>(`${MOVIES_API_PATH}/active-rooms/`);
  return data;
}