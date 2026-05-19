/** Відповідь MovieSerializer (бекенд) */
export interface Movie {
  id: string;
  title: string;
  description: string;
  video_file: string | null;
  poster: string | null;
  created_at: string;
  video_type?: 'FILE' | 'YOUTUBE';
  youtube_url?: string | null;
}
