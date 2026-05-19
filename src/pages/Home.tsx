import {
  useRef,
  useState,
  useEffect,
  useMemo,
  type ChangeEvent,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { createMovie, getActiveRooms, getMovies, type ActiveRoom } from '../services/movies.service';
import { createRoom, getMyRooms, joinRoomByInviteCode, movieIdForRoomPayload } from '../services/rooms.service';
import { getErrorMessage } from '../services/auth.service';
import { API_BASE_URL } from '../config/api';
import type { Movie } from '../types/movie';
import type { MyRoomListItem, Room } from '../types/room';

type CreatedRoom = Room & Partial<MyRoomListItem>;

function mediaSrc(urlOrPath: string | null): string | undefined {
  if (!urlOrPath) return undefined;
  const t = urlOrPath.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (t.startsWith('/')) return `${API_BASE_URL.replace(/\/$/, '')}${t}`;
  return t;
}

const INVITE_CODE_LEN = 6;

function extractRoomUuidFromText(text: string): string | null {
  const m = text.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return m ? m[1] : null;
}

const LIBRARY_CARD_GRADIENTS = [
  'from-amber-900/80 to-rose-900/50',
  'from-sky-900/80 to-indigo-900/50',
  'from-fuchsia-900/70 to-violet-900/50',
  'from-emerald-900/70 to-teal-900/50',
  'from-orange-900/70 to-amber-900/40',
  'from-slate-800/90 to-slate-900/70',
];

export default function Home() {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const user = useAuthStore((s) => s.user);
  const isAuth = useAuthStore((s) => s.isAuth);

  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [joinTab, setJoinTab] = useState<'code' | 'public'>('code');
  const [inviteLink, setInviteLink] = useState('');
  const [publicSearch, setPublicSearch] = useState('');
  const [codeDigits, setCodeDigits] = useState<string[]>(() => Array.from({ length: INVITE_CODE_LEN }, () => ''));
  const digitRefs = useRef<(HTMLInputElement | null)[]>([]);

  const [myRooms, setMyRooms] = useState<MyRoomListItem[]>([]);
  const [loadingMyRooms, setLoadingMyRooms] = useState(true);
  const [myRoomsError, setMyRoomsError] = useState<string | null>(null);

  const [publicRooms, setPublicRooms] = useState<ActiveRoom[]>([]);
  const [loadingPublicRooms, setLoadingPublicRooms] = useState(true);
  const [publicRoomsError, setPublicRoomsError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [uploading, setUploading] = useState(false);

  const [movies, setMovies] = useState<Movie[]>([]);
  const [loadingMovies, setLoadingMovies] = useState(true);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [roomName, setRoomName] = useState('');
  const [isRoomPublic, setIsRoomPublic] = useState(false);
  const [selectedMovieId, setSelectedMovieId] = useState<string>('');
  const [roomBusy, setRoomBusy] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [createRoomModalOpen, setCreateRoomModalOpen] = useState(false);
  const [roomPickMode, setRoomPickMode] = useState<'library' | 'upload' | 'youtube'>('library');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [modalUploadVideo, setModalUploadVideo] = useState<File | null>(null);
  const [modalUploadPoster, setModalUploadPoster] = useState<File | null>(null);
  const [modalPosterPreviewUrl, setModalPosterPreviewUrl] = useState<string | null>(null);
  const [modalDropActive, setModalDropActive] = useState(false);
  const modalVideoInputRef = useRef<HTMLInputElement | null>(null);
  const modalPosterInputRef = useRef<HTMLInputElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const posterInputRef = useRef<HTMLInputElement | null>(null);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!posterFile) {
      setPosterPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(posterFile);
    setPosterPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [posterFile]);

  useEffect(() => {
    if (!modalUploadPoster) {
      setModalPosterPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(modalUploadPoster);
    setModalPosterPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [modalUploadPoster]);

  useEffect(() => {
    if (!createRoomModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateRoomModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [createRoomModalOpen]);

  const fetchMoviesList = async () => {
    try {
      const data = await getMovies();
      setMovies(data);
    } catch (err) {
      console.error('Помилка при завантаженні відео:', err);
    } finally {
      setLoadingMovies(false);
    }
  };

  const fetchMyRooms = async () => {
    setMyRoomsError(null);
    setLoadingMyRooms(true);
    try {
      setMyRooms(await getMyRooms());
    } catch (err) {
      setMyRoomsError(getErrorMessage(err, 'Не вдалося завантажити мої кімнати'));
    } finally {
      setLoadingMyRooms(false);
    }
  };

  const fetchPublicRooms = async () => {
    setPublicRoomsError(null);
    setLoadingPublicRooms(true);
    try {
      setPublicRooms(await getActiveRooms());
    } catch (err) {
      setPublicRoomsError(getErrorMessage(err, 'Не вдалося завантажити публічні кімнати'));
    } finally {
      setLoadingPublicRooms(false);
    }
  };

  // Викликаємо завантаження при першому рендері сторінки
  useEffect(() => {
    if (isAuth) {
      fetchMoviesList();
      void fetchMyRooms();
    } else {
      setLoadingMovies(false);
      setLoadingMyRooms(false);
    }
    void fetchPublicRooms();
  }, [isAuth]);

  const pickFile = () => fileInputRef.current?.click();
  const pickPoster = () => posterInputRef.current?.click();

  const onVideoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!isAuth) {
      navigate('/login');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const name = file.name.replace(/\.[^/.]+$/, '');
    const finalTitle = title.trim() || name;

    setMessage(null);
    setError(null);
    setUploading(true);

    try {
      await createMovie({
        title: finalTitle,
        description: description.trim() || undefined,
        videoFile: file,
        posterFile: posterFile ?? undefined,
      });

      setMessage(`Успішно завантажено: «${finalTitle}»`);
      setTitle('');
      setDescription('');
      setPosterFile(null);

      fetchMoviesList();
    } catch (err) {
      setError(getErrorMessage(err, 'Не вдалося завантажити відео'));
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
      if (posterInputRef.current) posterInputRef.current.value = '';
    }
  };

  const onPosterChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setPosterFile(file);
  };

  const filteredPublicRooms = useMemo(() => {
    const q = publicSearch.trim().toLowerCase();
    if (!q) return publicRooms;
    return publicRooms.filter((r) => {
      const title = r.movie_details.title.toLowerCase();
      const id = r.room_id.toLowerCase();
      return title.includes(q) || id.includes(q);
    });
  }, [publicRooms, publicSearch]);

  const openJoinModal = () => {
    setJoinError(null);
    setJoinTab('code');
    setInviteLink('');
    setPublicSearch('');
    setCodeDigits(Array.from({ length: INVITE_CODE_LEN }, () => ''));
    setJoinModalOpen(true);
    void fetchPublicRooms();
  };

  const submitJoinModal = async () => {
    setJoinError(null);
    if (!isAuth) {
      navigate('/login');
      return;
    }
    if (joinTab !== 'code') return;

    const pasted = inviteLink.trim();
    const codeCombined = codeDigits.join('');

    if (pasted) {
      const uuid = extractRoomUuidFromText(pasted);
      setJoinBusy(true);
      try {
        if (uuid) {
          setJoinModalOpen(false);
          navigate(`/room/${uuid}`, { state: { roomName: 'Кімната' } });
          return;
        }
        const res = await joinRoomByInviteCode(pasted);
        setJoinModalOpen(false);
        navigate(`/room/${res.room_id}`, { state: { roomName: res.room_name } });
      } catch (err) {
        setJoinError(getErrorMessage(err, 'Не вдалося приєднатись'));
      } finally {
        setJoinBusy(false);
      }
      return;
    }

    if (codeCombined.length !== INVITE_CODE_LEN || codeDigits.some((d) => !d)) {
      setJoinError(`Введіть повний ${INVITE_CODE_LEN}-символьний код або вставте посилання.`);
      return;
    }

    setJoinBusy(true);
    try {
      const res = await joinRoomByInviteCode(codeCombined);
      setJoinModalOpen(false);
      navigate(`/room/${res.room_id}`, { state: { roomName: res.room_name } });
    } catch (err) {
      setJoinError(getErrorMessage(err, 'Не вдалося приєднатись за кодом'));
    } finally {
      setJoinBusy(false);
    }
  };

  const setDigitAt = (index: number, raw: string) => {
    const ch = raw.replace(/[^a-zA-Z0-9]/g, '').slice(-1).toUpperCase();
    setCodeDigits((prev) => {
      const next = [...prev];
      next[index] = ch;
      return next;
    });
    if (ch && index < INVITE_CODE_LEN - 1) {
      digitRefs.current[index + 1]?.focus();
    }
  };

  const onDigitKeyDown = (index: number, e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!codeDigits[index] && index > 0) {
        digitRefs.current[index - 1]?.focus();
      } else if (codeDigits[index]) {
        setCodeDigits((prev) => {
          const next = [...prev];
          next[index] = '';
          return next;
        });
      }
    }
  };

  const onDigitsPaste = (e: ReactClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text');
    const chars = text.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, INVITE_CODE_LEN).split('');
    setCodeDigits(Array.from({ length: INVITE_CODE_LEN }, (_, i) => chars[i] ?? ''));
    const filled = Math.min(chars.length, INVITE_CODE_LEN) - 1;
    if (filled >= 0) digitRefs.current[filled]?.focus();
  };

  useEffect(() => {
    if (!joinModalOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setJoinModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [joinModalOpen]);

  const handleUploadCardClick = () => {
    if (isAuth) {
      const el = document.getElementById('upload-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      navigate('/login');
    }
  };

  const handlePrivateRoomsCardClick = () => {
    const el = document.getElementById('my-rooms-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const openCreateRoomModal = () => {
    if (!isAuth) {
      navigate('/login');
      return;
    }
    setRoomError(null);
    setRoomName('');
    setIsRoomPublic(false);
    setRoomPickMode('library');
    setSelectedMovieId('');
    setYoutubeUrl('');
    setModalUploadVideo(null);
    setModalUploadPoster(null);
    setModalDropActive(false);
    if (modalVideoInputRef.current) modalVideoInputRef.current.value = '';
    if (modalPosterInputRef.current) modalPosterInputRef.current.value = '';
    setCreateRoomModalOpen(true);
    void fetchMoviesList();
  };

  const submitCreateRoomModal = async () => {
    setRoomError(null);
    if (!isAuth) {
      navigate('/login');
      return;
    }

    if (roomPickMode === 'library') {
      if (!selectedMovieId.trim()) {
        setRoomError('Оберіть відео з бібліотеки.');
        return;
      }
      const selectedMovie = movies.find((m) => String(m.id) === selectedMovieId);
      const name = roomName.trim() || selectedMovie?.title?.trim() || 'Кімната';
      setRoomBusy(true);
      try {
        const room = (await createRoom({
          name,
          movie_id: movieIdForRoomPayload(selectedMovieId),
          is_public: isRoomPublic,
        })) as CreatedRoom;
        setCreateRoomModalOpen(false);
        navigate(`/room/${room.id}`, { state: { roomName: name } });
        void fetchMyRooms();
        void fetchPublicRooms();
      } catch (err) {
        setRoomError(getErrorMessage(err, 'Не вдалося створити кімнату'));
      } finally {
        setRoomBusy(false);
      }
      return;
    }

    if (roomPickMode === 'youtube') {
      if (!youtubeUrl.trim()) {
        setRoomError('Введіть посилання на YouTube.');
        return;
      }
      const url = youtubeUrl.trim();
      if (!url.toLowerCase().includes('youtube.com') && !url.toLowerCase().includes('youtu.be')) {
        setRoomError('Введіть коректне посилання на YouTube відео.');
        return;
      }
      const name = roomName.trim() || 'YouTube Кімната';
      setRoomBusy(true);
      try {
        const room = (await createRoom({
          name,
          is_public: isRoomPublic,
          video_type: 'YOUTUBE',
          youtube_url: url,
        })) as CreatedRoom;
        setCreateRoomModalOpen(false);
        navigate(`/room/${room.id}`, { state: { roomName: name } });
        void fetchMyRooms();
        void fetchPublicRooms();
      } catch (err) {
        setRoomError(getErrorMessage(err, 'Не вдалося створити кімнату'));
      } finally {
        setRoomBusy(false);
      }
      return;
    }

    if (!modalUploadVideo) {
      setRoomError('Оберіть відеофайл або перетягніть його в область.');
      return;
    }

    const stem = modalUploadVideo.name.replace(/\.[^/.]+$/, '');
    setRoomBusy(true);
    try {
      const newMovie = await createMovie({
        title: stem,
        videoFile: modalUploadVideo,
        posterFile: modalUploadPoster ?? undefined,
      });
      await fetchMoviesList();
      const roomDisplayName = roomName.trim() || newMovie.title?.trim() || stem || 'Кімната';
      const room = (await createRoom({
        name: roomDisplayName,
        movie_id: movieIdForRoomPayload(String(newMovie.id)),
        is_public: isRoomPublic,
      })) as CreatedRoom;
      setCreateRoomModalOpen(false);
      navigate(`/room/${room.id}`, { state: { roomName: roomDisplayName } });
      void fetchMyRooms();
      void fetchPublicRooms();
    } catch (err) {
      setRoomError(getErrorMessage(err, 'Не вдалося завантажити відео або створити кімнату'));
    } finally {
      setRoomBusy(false);
    }
  };

  const onModalVideoSelected = (file: File | null) => {
    setModalUploadVideo(file);
    setRoomError(null);
  };

  const onModalVideoInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    onModalVideoSelected(f);
  };

  const onModalPosterChange = (e: ChangeEvent<HTMLInputElement>) => {
    setModalUploadPoster(e.target.files?.[0] ?? null);
  };

  const onModalDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setModalDropActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onModalVideoSelected(f);
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-50">
      {/* background */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-violet-700/20 blur-3xl" />
        <div className="absolute -top-20 left-10 h-[380px] w-[380px] rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="absolute right-0 top-24 h-[420px] w-[420px] rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.15] [background-image:linear-gradient(to_right,rgba(255,255,255,0.12)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.12)_1px,transparent_1px)] [background-size:80px_80px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/40 to-black" />
      </div>

      <header className="relative z-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div className="flex flex-1 items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/10 backdrop-blur">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="text-violet-200"
                />
                <path
                  d="M9 8h.01M12 8h.01M15 8h.01"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  className="text-violet-300"
                />
              </svg>
            </div>
            <span className="text-sm font-semibold tracking-wide text-slate-100">Online Cinema</span>
          </div>

          <nav className="hidden flex-shrink-0 items-center justify-center gap-6 text-sm text-slate-300 md:flex">
            <a href="#features" className="hover:text-slate-100">
              Можливості
            </a>
            <a href="#how" className="hover:text-slate-100">
              Як це працює
            </a>
            <a href="#rooms" className="hover:text-slate-100">
              Кімнати
            </a>
          </nav>

          <div className="flex flex-1 items-center justify-end gap-3">
            {isAuth ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-slate-200 hover:bg-white/10 md:inline-flex hover:border-violet-500/50 hover:bg-violet-950/20"
                >
                  <svg className="h-4 w-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <span>{user?.username || 'Профіль'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="hidden rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-slate-200 hover:bg-white/10 md:inline-flex"
                >
                  Вийти
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="hidden rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-slate-200 hover:bg-white/10 md:inline-flex"
              >
                Увійти
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateRoomModal()}
              className="rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-violet-700/20 hover:from-violet-500 hover:to-indigo-500"
            >
              Створити кімнату
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-10 md:pb-24 md:pt-16">
          <div className="mx-auto max-w-4xl text-center">
            <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300 backdrop-blur">
              <span className="inline-flex h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_0_4px_rgba(139,92,246,0.15)]" />
              <span>
                {loadingPublicRooms
                  ? 'Завантажуємо активні кімнати…'
                  : `${publicRooms.length.toLocaleString('uk-UA')} кімнат дивляться фільми просто зараз`}
              </span>
            </div>

            <h1 className="text-balance text-4xl font-semibold leading-tight text-slate-50 md:text-6xl md:leading-[1.05]">
              Дивіться фільми разом,
              <br className="hidden md:block" /> навіть якщо ви далеко
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-pretty text-sm leading-7 text-slate-300 md:text-base">
              Створи кімнату, завантаж улюблений фільм або обери з каталогу — і запроси друзів. Синхронне відтворення,
              живий чат і відчуття, ніби ви на одному дивані.
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => openCreateRoomModal()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-medium text-white shadow-lg shadow-violet-700/20 hover:from-violet-500 hover:to-indigo-500"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="text-white">
                  <path d="M8 5v14l11-7z" />
                </svg>
                Створити кімнату
              </button>
              <button
                type="button"
                onClick={() => openJoinModal()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-medium text-slate-100 backdrop-blur hover:bg-white/10"
              >
                Приєднатись за кодом
                <span aria-hidden="true" className="text-slate-300">
                  →
                </span>
              </button>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-5 text-[11px] uppercase tracking-[0.26em] text-slate-400">
              <span>HD · 4K</span>
              <span className="opacity-50">·</span>
              <span>Синхронне відтворення</span>
              <span className="opacity-50">·</span>
              <span>Чат у реальному часі</span>
              <span className="opacity-50">·</span>
              <span>До 50 глядачів</span>
            </div>
          </div>
        </section>

        {/* Features mock */}
        <section id="features" className="mx-auto max-w-6xl px-6 pb-16 md:pb-24">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* player (ліва широка) */}
            <div className="lg:col-span-8 relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-violet-950/40 via-white/5 to-black/30 p-6 shadow-[0_25px_60px_-35px_rgba(139,92,246,0.45)] backdrop-blur">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 rounded-full bg-black/30 px-3 py-1 text-xs text-slate-300 ring-1 ring-white/10">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  NOW PLAYING
                </span>
                <span className="text-xs text-slate-400">{loadingPublicRooms ? '—' : `${publicRooms.length} у кімнаті`}</span>
              </div>

              <div className="mt-6 aspect-[16/7] w-full rounded-2xl bg-gradient-to-b from-white/5 via-white/5 to-black/40 ring-1 ring-white/10">
                <div className="flex h-full flex-col justify-end p-6">
                  <div className="mb-4 h-1.5 w-full rounded-full bg-white/10">
                    <div className="h-1.5 w-[45%] rounded-full bg-violet-400" />
                  </div>
                  <div className="flex items-end justify-between text-xs text-slate-400">
                    <span>00:48:12</span>
                    <span>01:54:00</span>
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <h3 className="text-2xl font-semibold text-slate-50">Синхронний перегляд</h3>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300">
                  Пауза, перемотка чи плей — діє для всіх одночасно. Ніхто не пропускає сцену.
                </p>
              </div>
            </div>

            {/* right column (заповнює висоту ряду як у макеті) */}
            <div className="lg:col-span-4 lg:col-start-9 flex h-full flex-col gap-6 self-stretch">
              {/* private */}
              <div
                role="button"
                onClick={handlePrivateRoomsCardClick}
                className="flex-1 rounded-3xl border border-white/10 bg-gradient-to-b from-violet-950/30 via-white/5 to-black/30 p-6 backdrop-blur cursor-pointer transition-all duration-300 hover:scale-[1.02] hover:border-violet-500/50 hover:from-violet-950/45 hover:via-white/10 hover:to-black/40 hover:shadow-[0_20px_50px_rgba(139,92,246,0.15)] active:scale-[0.99]"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M16 11c1.66 0 3-1.34 3-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3ZM8 11c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="text-violet-200"
                      />
                      <path
                        d="M2 19c0-2.21 3.58-4 8-4m12 4c0-2.21-3.58-4-8-4"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        className="text-violet-200"
                      />
                    </svg>
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-slate-50">Приватні кімнати</p>
                    <p className="mt-2 text-sm leading-7 text-slate-300">
                      Запроси друзів за посиланням або кодом — ніхто чужий не зайде.
                    </p>
                  </div>
                </div>
              </div>

              {/* secure */}
              <div
                role="button"
                onClick={openCreateRoomModal}
                className="flex-1 rounded-3xl border border-white/10 bg-gradient-to-b from-violet-950/30 via-white/5 to-black/30 p-6 backdrop-blur cursor-pointer transition-all duration-300 hover:scale-[1.02] hover:border-violet-500/50 hover:from-violet-950/45 hover:via-white/10 hover:to-black/40 hover:shadow-[0_20px_50px_rgba(139,92,246,0.15)] active:scale-[0.99]"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M7 11V8a5 5 0 0 1 10 0v3"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        className="text-violet-200"
                      />
                      <path
                        d="M6.5 11h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="text-violet-200"
                      />
                    </svg>
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-slate-50">Захищені сесії</p>
                    <p className="mt-2 text-sm leading-7 text-slate-300">
                      Доступ лише за запрошенням. Твоя кімната — твої правила.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* bottom left: live chat */}
            <div className="lg:col-span-8 rounded-3xl border border-white/10 bg-gradient-to-b from-violet-950/30 via-white/5 to-black/30 p-6 backdrop-blur">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v8Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="text-violet-200"
                      />
                    </svg>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-50">Live chat</p>
                    <p className="text-xs text-slate-400">у реальному часі</p>
                  </div>
                </div>
                <span className="text-xs text-slate-500">Live chat</span>
              </div>

              <div className="mt-5 space-y-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-600/45 to-indigo-600/25 text-xs font-semibold text-slate-100 ring-1 ring-white/10">
                    AN
                  </span>
                  <div className="min-w-0 rounded-2xl bg-black/20 px-4 py-3 ring-1 ring-white/10">
                    <p className="text-sm text-slate-200">
                      <span className="font-medium text-slate-100">anna</span>{' '}
                      <span className="text-slate-400">Цей кадр просто</span> 🔥
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-slate-100 ring-1 ring-white/10">
                    MA
                  </span>
                  <div className="min-w-0 rounded-2xl bg-black/20 px-4 py-3 ring-1 ring-white/10">
                    <p className="text-sm text-slate-200">
                      <span className="font-medium text-slate-100">max</span>{' '}
                      <span className="text-slate-400">Хто це той у плащі?</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-slate-100 ring-1 ring-white/10">
                    LE
                  </span>
                  <div className="min-w-0 rounded-2xl bg-black/20 px-4 py-3 ring-1 ring-white/10">
                    <p className="text-sm text-slate-200">
                      <span className="font-medium text-slate-100">leo</span>{' '}
                      <span className="text-slate-400">Поставте на паузу, я по попкорн!</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* bottom right: upload */}
            <div
              role="button"
              onClick={handleUploadCardClick}
              className="lg:col-span-4 lg:col-start-9 rounded-3xl border border-white/10 bg-gradient-to-b from-violet-950/30 via-white/5 to-black/30 p-6 backdrop-blur cursor-pointer transition-all duration-300 hover:scale-[1.02] hover:border-violet-500/50 hover:from-violet-950/45 hover:via-white/10 hover:to-black/40 hover:shadow-[0_20px_50px_rgba(139,92,246,0.15)] active:scale-[0.99]"
            >
              <div className="flex items-start gap-3">
                <div className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/10">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 3v12"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      className="text-violet-200"
                    />
                    <path
                      d="m7 10 5 5 5-5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      className="text-violet-200"
                    />
                    <path
                      d="M5 21h14"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      className="text-violet-200"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-lg font-semibold text-slate-50">Завантажуй свої фільми</p>
                  <p className="mt-2 text-sm leading-7 text-slate-300">
                    Підтяни відео з диска — і покажи його друзям прямо в кімнаті. Жодних завантажень для них.
                  </p>
                </div>
              </div>
            </div>
          </div>


        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl px-6 pb-16 md:pb-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-medium uppercase tracking-[0.28em] text-slate-400">Як це працює</p>
            <h2 className="mt-3 text-3xl font-semibold text-slate-50 md:text-5xl">Три кроки до спільного сеансу</h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
              <div className="text-5xl font-semibold text-violet-300/70">01</div>
              <div className="mt-3">
                <p className="text-lg font-semibold">Створи кімнату</p>
                <p className="mt-2 text-sm leading-7 text-slate-300">
                  Один клік — і кімната готова. Дай їй назву та обери приватну чи публічну.
                </p>
              </div>
            </div>
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
              <div className="text-5xl font-semibold text-violet-300/70">02</div>
              <div className="mt-3">
                <p className="text-lg font-semibold">Завантаж або обери фільм</p>
                <p className="mt-2 text-sm leading-7 text-slate-300">
                  Підтяни своє відео або візьми щось з каталогу.
                </p>
              </div>
            </div>
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
              <div className="text-5xl font-semibold text-violet-300/70">03</div>
              <div className="mt-3">
                <p className="text-lg font-semibold">Запроси друзів</p>
                <p className="mt-2 text-sm leading-7 text-slate-300">
                  Поділись посиланням чи кодом — і починайте перегляд разом.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Rooms */}
        <section id="rooms" className="mx-auto max-w-6xl px-6 pb-20 md:pb-28">
          <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
            <div>
              <h2 className="text-2xl font-semibold text-slate-50 md:text-3xl">Кімнати</h2>
              <p className="mt-2 text-sm leading-7 text-slate-300">
                Приєднуйся за кодом або створи свою — а далі запрошуй друзів.
              </p>
            </div>
            {!isAuth && (
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="rounded-2xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-slate-100 backdrop-blur hover:bg-white/10"
              >
                Увійти, щоб керувати кімнатами
              </button>
            )}
          </div>



          {/* Lists */}
          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div id="my-rooms-section" className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Мої кімнати</h3>
                {isAuth && (
                  <button
                    type="button"
                    onClick={() => void fetchMyRooms()}
                    className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    Оновити
                  </button>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-300">Кімнати, у яких ви берете участь.</p>

              <div className="mt-5">
                {!isAuth ? (
                  <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-sm text-slate-400">
                    Увійдіть, щоб побачити свої кімнати.
                  </div>
                ) : loadingMyRooms ? (
                  <div className="py-10 text-center text-sm text-slate-400">Завантаження…</div>
                ) : myRoomsError ? (
                  <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                    {myRoomsError}
                  </div>
                ) : myRooms.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-sm text-slate-400">
                    Поки що немає кімнат.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {myRooms.map((r) => (
                      <div
                        key={r.id}
                        className="group overflow-hidden rounded-2xl border border-white/10 bg-black/20 ring-1 ring-white/5 transition hover:border-white/20"
                      >
                        <div className="p-4">
                          <p className="line-clamp-1 font-medium text-slate-50 group-hover:text-violet-200">{r.name}</p>
                          <p className="mt-2 text-xs text-slate-400">
                            Код: <span className="font-mono text-amber-200/90">{r.invite_code}</span>
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider text-slate-500">
                            <span
                              className={
                                r.is_public
                                  ? 'rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300'
                                  : 'rounded bg-slate-600/40 px-2 py-0.5 text-slate-300'
                              }
                            >
                              {r.is_public ? 'публічна' : 'приватна'}
                            </span>
                            <span>учасників: {r.members_count ?? '—'}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/room/${r.id}`, { state: { roomName: r.name } })}
                            className="mt-4 w-full rounded-xl border border-white/15 bg-white/5 py-2 text-sm text-slate-100 hover:bg-white/10"
                          >
                            Відкрити
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Публічні кімнати</h3>
                <button
                  type="button"
                  onClick={() => void fetchPublicRooms()}
                  className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                >
                  Оновити
                </button>
              </div>
              <p className="mt-2 text-sm text-slate-300">Активні публічні кімнати з контентом.</p>

              <div className="mt-5">
                {loadingPublicRooms ? (
                  <div className="py-10 text-center text-sm text-slate-400">Завантаження…</div>
                ) : publicRoomsError ? (
                  <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                    {publicRoomsError}
                  </div>
                ) : publicRooms.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-sm text-slate-400">
                    Немає публічних кімнат.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {publicRooms.slice(0, 4).map((r) => (
                      <div
                        key={r.room_id}
                        className="group overflow-hidden rounded-2xl border border-white/10 bg-black/20 ring-1 ring-white/5 transition hover:border-white/20"
                      >
                        <div className="aspect-[16/10] w-full bg-black/40">
                          {r.movie_details.poster ? (
                            <img
                              src={r.movie_details.poster}
                              alt={r.movie_details.title}
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-slate-500">Немає постера</div>
                          )}
                        </div>
                        <div className="p-4">
                          <p className="line-clamp-2 font-medium text-slate-50 group-hover:text-violet-200">
                            {r.movie_details.title}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/room/${r.room_id}`, { state: { roomName: r.movie_details.title } })
                            }
                            className="mt-4 w-full rounded-xl border border-white/15 bg-white/5 py-2 text-sm text-slate-100 hover:bg-white/10"
                          >
                            Відкрити
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Upload + library (auth only) */}
          {isAuth && (
            <div id="upload-section" className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
                <h3 className="text-lg font-semibold">Завантажити нове відео</h3>
                <p className="mt-2 text-sm text-slate-300">Додайте відео у форматі MP4, MKV або AVI.</p>

                <div className="mt-5 flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-slate-400">Назва</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="За замовчуванням — ім’я файлу"
                        className="rounded-2xl border border-white/15 bg-black/30 px-4 py-3 text-white outline-none focus:border-violet-400"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      <span className="text-slate-400">Опис (необов’язково)</span>
                      <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={1}
                        className="resize-none rounded-2xl border border-white/15 bg-black/30 px-4 py-3 text-white outline-none focus:border-violet-400"
                      />
                    </label>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/x-matroska,video/x-msvideo,.mp4,.mkv,.avi"
                    className="hidden"
                    onChange={onVideoChange}
                  />

                  <input
                    ref={posterInputRef}
                    type="file"
                    accept="image/*,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={onPosterChange}
                  />

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={pickPoster}
                      className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-slate-100 backdrop-blur hover:bg-white/10 disabled:cursor-wait disabled:opacity-70"
                    >
                      {posterFile ? 'Змінити заставку' : 'Додати заставку (опц.)'}
                    </button>

                    <button
                      type="button"
                      disabled={uploading}
                      onClick={pickFile}
                      className="rounded-2xl bg-sky-600 px-4 py-3 text-sm font-medium text-white hover:bg-sky-500 disabled:cursor-wait disabled:opacity-70"
                    >
                      {uploading ? 'Завантаження на сервер…' : 'Обрати відео та завантажити'}
                    </button>
                  </div>

                  {posterPreviewUrl && (
                    <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/30">
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-slate-300">
                        <span className="truncate">
                          Заставка: <span className="font-medium text-slate-100">{posterFile?.name}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPosterFile(null);
                            if (posterInputRef.current) posterInputRef.current.value = '';
                          }}
                          className="shrink-0 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-100 hover:bg-white/10"
                        >
                          Прибрати
                        </button>
                      </div>
                      <div className="aspect-video w-full bg-black">
                        <img src={posterPreviewUrl} alt="Poster preview" className="h-full w-full object-cover" />
                      </div>
                    </div>
                  )}
                  {message && <p className="text-sm text-emerald-300">{message}</p>}
                  {error && <p className="text-sm text-red-300">{error}</p>}
                </div>
              </div>

              <div className="rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
                <h3 className="text-lg font-semibold">Ваша бібліотека</h3>
                <p className="mt-2 text-sm text-slate-300">Завантажені фільми, доступні для створення кімнат.</p>

                <div className="mt-5">
                  {loadingMovies ? (
                    <div className="py-10 text-center text-sm text-slate-400">Завантаження списку відео…</div>
                  ) : movies.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-sm text-slate-400">
                      У вас ще немає завантажених відео.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {movies.slice(0, 4).map((movie) => (
                        <div
                          key={movie.id}
                          className="group overflow-hidden rounded-2xl border border-white/10 bg-black/20 ring-1 ring-white/5 transition hover:border-white/20"
                        >
                          <div className="aspect-video w-full bg-black">
                            <video
                              src={movie.video_file || undefined}
                              poster={movie.poster || undefined}
                              controls
                              className="h-full w-full object-contain"
                            />
                          </div>
                          <div className="p-4">
                            <p className="line-clamp-1 font-medium text-slate-50 group-hover:text-violet-200">
                              {movie.title}
                            </p>
                            <p className="mt-1 line-clamp-2 text-xs text-slate-400">{movie.description || 'Без опису'}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {createRoomModalOpen && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-room-title"
          >
            <button
              type="button"
              className="absolute inset-0 bg-black/65 backdrop-blur-sm"
              aria-label="Закрити"
              onClick={() => !roomBusy && setCreateRoomModalOpen(false)}
            />
            <div className="relative z-[101] max-h-[min(92vh,900px)] w-full max-w-4xl overflow-y-auto rounded-3xl border border-white/10 bg-[#12121c] shadow-2xl shadow-black/50 ring-1 ring-white/5">
              <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/10 bg-[#12121c]/95 px-6 py-5 backdrop-blur">
                <div>
                  <h2 id="create-room-title" className="text-xl font-semibold text-white">
                    Створити кімнату
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Налаштуй кімнату та обери, що дивитесь разом.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={roomBusy}
                  onClick={() => setCreateRoomModalOpen(false)}
                  className="rounded-full p-2 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                  aria-label="Закрити"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>

              <div className="space-y-6 px-6 py-6">
                <label className="flex flex-col gap-2 text-sm">
                  <span className="text-slate-400">Назва кімнати</span>
                  <input
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Наприклад, Friday Night Movie"
                    autoComplete="off"
                    className="rounded-2xl border border-violet-500/30 bg-black/40 px-4 py-3 text-white placeholder:text-slate-500 outline-none focus:border-violet-400"
                  />
                </label>

                <div>
                  <p className="mb-3 text-sm text-slate-400">Що дивитимемось?</p>
                  <div className="flex rounded-2xl border border-white/10 bg-black/30 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRoomPickMode('library');
                        setRoomError(null);
                      }}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${roomPickMode === 'library'
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                        : 'text-slate-300 hover:text-white'
                        }`}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path
                          d="M4 6h16M4 12h16M4 18h16"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                        />
                      </svg>
                      Бібліотека
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRoomPickMode('upload');
                        setRoomError(null);
                        setSelectedMovieId('');
                      }}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${roomPickMode === 'upload'
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                        : 'text-slate-300 hover:text-white'
                        }`}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path
                          d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      Завантажити
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRoomPickMode('youtube');
                        setRoomError(null);
                        setSelectedMovieId('');
                      }}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${roomPickMode === 'youtube'
                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                        : 'text-slate-300 hover:text-white'
                        }`}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46a2.78 2.78 0 0 0-1.95 1.96A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.59-.46a2.78 2.78 0 0 0 1.95-1.96 29 29 0 0 0 .46-5.33 29 29 0 0 0-.46-5.33z" />
                        <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
                      </svg>
                      YouTube
                    </button>
                  </div>
                </div>

                {roomPickMode === 'library' && (
                  <div>
                    {loadingMovies ? (
                      <div className="flex justify-center py-12 text-sm text-slate-400">Завантаження бібліотеки…</div>
                    ) : movies.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-sm text-slate-400">
                        У бібліотеці ще немає відео. Перемкніться на «Завантажити» або спочатку додайте фільми нижче на
                        сторінці.
                      </div>
                    ) : (
                      <div className="max-h-[280px] overflow-y-auto pr-1">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          {movies.map((m, i) => {
                            const posterUrl = mediaSrc(m.poster);
                            const selected = selectedMovieId === String(m.id);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setSelectedMovieId(String(m.id));
                                  setRoomError(null);
                                }}
                                className={`rounded-2xl text-left ring-offset-2 ring-offset-[#12121c] transition ${selected ? 'ring-2 ring-violet-500' : 'ring-1 ring-white/10 hover:ring-white/25'
                                  }`}
                              >
                                <div
                                  className={`relative aspect-video overflow-hidden rounded-xl bg-gradient-to-br ${LIBRARY_CARD_GRADIENTS[i % LIBRARY_CARD_GRADIENTS.length]
                                    }`}
                                >
                                  {posterUrl ? (
                                    <img
                                      src={posterUrl}
                                      alt=""
                                      className="absolute inset-0 h-full w-full object-cover"
                                    />
                                  ) : null}
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                      <path
                                        d="M9.5 7.5v9l7.5-4.5-7.5-4.5Z"
                                        fill="white"
                                        className="opacity-90 drop-shadow"
                                      />
                                    </svg>
                                  </div>
                                </div>
                                <p className="mt-2 line-clamp-1 px-0.5 text-xs font-medium text-slate-100">{m.title}</p>
                                <p className="px-0.5 text-[11px] text-slate-500">—</p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {roomPickMode === 'upload' && (
                  <div className="space-y-4">
                    <input
                      ref={modalVideoInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/x-matroska,video/x-msvideo,.mp4,.webm,.mkv,.avi"
                      className="hidden"
                      onChange={onModalVideoInputChange}
                    />
                    <input
                      ref={modalPosterInputRef}
                      type="file"
                      accept="image/*,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={onModalPosterChange}
                    />
                    <div
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          modalVideoInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setModalDropActive(true);
                      }}
                      onDragLeave={() => setModalDropActive(false)}
                      onDrop={onModalDrop}
                      onClick={() => modalVideoInputRef.current?.click()}
                      className={`cursor-pointer rounded-2xl border-2 border-dashed px-4 py-10 text-center transition ${modalDropActive
                        ? 'border-violet-400 bg-violet-500/10'
                        : 'border-violet-500/35 bg-black/25 hover:border-violet-400/60'
                        }`}
                    >
                      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M12 4v12m0 0l-4-4m4 4l4-4"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            className="text-violet-300"
                          />
                          <path
                            d="M5 20h14"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            className="text-violet-300"
                          />
                        </svg>
                      </div>
                      <p className="font-medium text-slate-100">Перетягни відео сюди</p>
                      <p className="mt-1 text-sm text-slate-400">або клікни, щоб обрати файл (MP4, WebM, MKV)</p>
                      {modalUploadVideo && (
                        <p className="mt-4 truncate text-xs text-violet-200/90">Обрано: {modalUploadVideo.name}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => modalPosterInputRef.current?.click()}
                        className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm text-slate-200 hover:bg-white/10"
                      >
                        {modalUploadPoster ? 'Змінити заставку' : 'Заставка (опційно)'}
                      </button>
                      {modalUploadPoster && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalUploadPoster(null);
                            if (modalPosterInputRef.current) modalPosterInputRef.current.value = '';
                          }}
                          className="text-sm text-slate-400 hover:text-slate-200"
                        >
                          Прибрати
                        </button>
                      )}
                    </div>
                    {modalPosterPreviewUrl && (
                      <div className="overflow-hidden rounded-xl border border-white/10">
                        <img
                          src={modalPosterPreviewUrl}
                          alt="Прев’ю заставки"
                          className="aspect-video w-full object-cover"
                        />
                      </div>
                    )}
                  </div>
                )}

                {roomPickMode === 'youtube' && (
                  <div className="space-y-4">
                    <label className="flex flex-col gap-2 text-sm">
                      <span className="text-slate-400">Посилання на YouTube відео</span>
                      <input
                        type="text"
                        value={youtubeUrl}
                        onChange={(e) => {
                          setYoutubeUrl(e.target.value);
                          setRoomError(null);
                        }}
                        placeholder="Наприклад, https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                        className="rounded-2xl border border-violet-500/30 bg-black/40 px-4 py-3 text-white placeholder:text-slate-500 outline-none focus:border-violet-400"
                      />
                    </label>
                    <p className="text-xs text-slate-500">
                      Синхронізація відтворення працюватиме автоматично для всіх учасників кімнати.
                    </p>
                  </div>
                )}

                <div>
                  <p className="mb-3 text-sm text-slate-400">Доступ</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setIsRoomPublic(false)}
                      className={`rounded-2xl border px-4 py-4 text-left transition ${!isRoomPublic
                        ? 'border-violet-500 bg-violet-500/10 shadow-[0_0_0_1px_rgba(139,92,246,0.35)]'
                        : 'border-white/10 bg-black/20 hover:border-white/20'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-white/10 p-2">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path
                              d="M7 11V8a5 5 0 0 1 10 0v3"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              className="text-violet-300"
                            />
                            <path
                              d="M6.5 11h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              className="text-violet-300"
                            />
                          </svg>
                        </span>
                        <span className="font-medium text-slate-100">Приватна</span>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">Лише за посиланням або кодом.</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRoomPublic(true)}
                      className={`rounded-2xl border px-4 py-4 text-left transition ${isRoomPublic
                        ? 'border-violet-500 bg-violet-500/10 shadow-[0_0_0_1px_rgba(139,92,246,0.35)]'
                        : 'border-white/10 bg-black/20 hover:border-white/20'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-white/10 p-2">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path
                              d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Z"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              className="text-violet-300"
                            />
                            <path
                              d="M2 12h20"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              className="text-violet-300"
                            />
                          </svg>
                        </span>
                        <span className="font-medium text-slate-100">Публічна</span>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">Видно у списку відкритих кімнат.</p>
                    </button>
                  </div>
                </div>

                {roomError && <p className="text-sm text-red-300">{roomError}</p>}

                <div className="flex flex-col-reverse gap-3 border-t border-white/10 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={roomBusy}
                    onClick={() => setCreateRoomModalOpen(false)}
                    className="rounded-2xl px-5 py-3 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white disabled:opacity-50"
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    disabled={
                      roomBusy ||
                      (roomPickMode === 'library' && (!selectedMovieId || loadingMovies || movies.length === 0)) ||
                      (roomPickMode === 'upload' && !modalUploadVideo) ||
                      (roomPickMode === 'youtube' && !youtubeUrl.trim())
                    }
                    onClick={() => void submitCreateRoomModal()}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-medium text-white shadow-lg shadow-violet-900/30 hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M10 8.5v7l6-3.5-6-3.5Z" fill="currentColor" />
                    </svg>
                    {roomBusy ? 'Створення…' : 'Створити кімнату'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {joinModalOpen && (
          <div
            className="fixed inset-0 z-[102] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-room-title"
          >
            <button
              type="button"
              className="absolute inset-0 bg-black/65 backdrop-blur-sm"
              aria-label="Закрити"
              onClick={() => !joinBusy && setJoinModalOpen(false)}
            />
            <div className="relative z-[103] max-h-[min(92vh,760px)] w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-[#12121c] shadow-2xl shadow-black/50 ring-1 ring-white/5">
              <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/10 bg-[#12121c]/95 px-6 py-5 backdrop-blur">
                <div>
                  <h2 id="join-room-title" className="text-xl font-semibold text-white">
                    Приєднатись до кімнати
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Введи код від друга або обери публічну кімнату нижче.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={joinBusy}
                  onClick={() => setJoinModalOpen(false)}
                  className="rounded-full p-2 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                  aria-label="Закрити"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>

              <div className="px-6 py-6">
                <div className="flex rounded-2xl border border-white/10 bg-black/30 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setJoinTab('code');
                      setJoinError(null);
                    }}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${joinTab === 'code'
                      ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                      : 'text-slate-300 hover:text-white'
                      }`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M10 13a5 5 0 0 1 7.54 4.28l.74 3.7a1 1 0 0 1-1.18 1.18l-3.7-.74A5 5 0 1 1 10 13Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                    </svg>
                    За кодом
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setJoinTab('public');
                      setJoinError(null);
                    }}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${joinTab === 'public'
                      ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                      : 'text-slate-300 hover:text-white'
                      }`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                      <path d="M2 12h20" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                    Публічні
                  </button>
                </div>

                {joinTab === 'code' ? (
                  <div className="mt-6 space-y-6">
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-5">
                      <p className="text-center text-[11px] font-medium uppercase tracking-[0.2em] text-slate-500">
                        Введи {INVITE_CODE_LEN}-значний код кімнати
                      </p>
                      <div
                        className="mt-4 flex justify-center gap-2 sm:gap-3"
                        onPaste={onDigitsPaste}
                      >
                        {Array.from({ length: INVITE_CODE_LEN }).map((_, i) => (
                          <input
                            key={i}
                            ref={(el) => {
                              digitRefs.current[i] = el;
                            }}
                            type="text"
                            inputMode="text"
                            autoComplete="one-time-code"
                            maxLength={1}
                            value={codeDigits[i]}
                            onChange={(e) => setDigitAt(i, e.target.value)}
                            onKeyDown={(e) => onDigitKeyDown(i, e)}
                            className="h-12 w-10 rounded-xl border border-violet-500/30 bg-black/40 text-center text-lg font-semibold uppercase text-white outline-none focus:border-violet-400 sm:h-14 sm:w-12"
                            aria-label={`Символ ${i + 1}`}
                          />
                        ))}
                      </div>
                      <p className="mt-4 text-center text-xs text-slate-500">Код видно у запрошенні від хоста кімнати</p>
                    </div>

                    <div className="relative">
                      <div className="absolute inset-0 flex items-center" aria-hidden="true">
                        <div className="w-full border-t border-white/10" />
                      </div>
                      <div className="relative flex justify-center">
                        <span className="bg-[#12121c] px-3 text-xs uppercase tracking-wider text-slate-500">або</span>
                      </div>
                    </div>

                    <label className="block">
                      <span className="sr-only">Посилання-запрошення</span>
                      <input
                        type="url"
                        value={inviteLink}
                        onChange={(e) => {
                          setInviteLink(e.target.value);
                          setJoinError(null);
                        }}
                        placeholder="Встав посилання-запрошення (https://...)"
                        className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-violet-400"
                      />
                    </label>

                    {joinError && <p className="text-sm text-red-300">{joinError}</p>}

                    <button
                      type="button"
                      disabled={
                        joinBusy ||
                        (!inviteLink.trim() &&
                          !(codeDigits.every((d) => d.length === 1) && codeDigits.join('').length === INVITE_CODE_LEN))
                      }
                      onClick={() => void submitJoinModal()}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-700 to-indigo-700 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-900/30 hover:from-violet-600 hover:to-indigo-600 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Приєднатись
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-6 space-y-4">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M21 21l-4.35-4.35M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                        </svg>
                      </span>
                      <input
                        type="search"
                        value={publicSearch}
                        onChange={(e) => setPublicSearch(e.target.value)}
                        placeholder="Пошук кімнати або фільму..."
                        className="w-full rounded-full border border-white/15 bg-black/40 py-3 pl-11 pr-4 text-sm text-white placeholder:text-slate-500 outline-none focus:border-violet-400"
                      />
                    </div>

                    {loadingPublicRooms ? (
                      <div className="py-10 text-center text-sm text-slate-400">Завантаження…</div>
                    ) : publicRoomsError ? (
                      <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                        {publicRoomsError}
                      </div>
                    ) : filteredPublicRooms.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/15 py-10 text-center text-sm text-slate-400">
                        Немає кімнат за запитом.
                      </div>
                    ) : (
                      <ul className="max-h-72 space-y-3 overflow-y-auto pr-1">
                        {filteredPublicRooms.map((r) => (
                          <li key={r.room_id}>
                            <button
                              type="button"
                              onClick={() => {
                                if (!isAuth) {
                                  navigate('/login');
                                  return;
                                }
                                setJoinModalOpen(false);
                                navigate(`/room/${r.room_id}`, {
                                  state: { roomName: r.movie_details.title },
                                });
                              }}
                              className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-left transition hover:border-white/25 hover:bg-white/5"
                            >
                              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600/50 to-indigo-600/40 ring-1 ring-white/10">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                  <path
                                    d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Z"
                                    stroke="white"
                                    strokeWidth="1.4"
                                  />
                                  <path d="M2 12h20" stroke="white" strokeWidth="1.4" />
                                </svg>
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate font-semibold text-slate-100">{r.movie_details.title}</span>
                                  <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-200">
                                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                                    LIVE
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate text-xs text-slate-400">
                                  🎬 {r.movie_details.title}
                                </p>
                              </div>
                              <span className="flex shrink-0 flex-col items-end gap-1 text-slate-400">
                                <span className="flex items-center gap-1 text-xs">
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                    <path
                                      d="M16 11c1.66 0 3-1.34 3-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3ZM8 11c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3Z"
                                      stroke="currentColor"
                                      strokeWidth="1.4"
                                    />
                                  </svg>
                                  —
                                </span>
                                <span aria-hidden="true">→</span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <footer className="mx-auto max-w-6xl px-6 pb-10">
          <div className="flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-8 text-sm text-slate-400 md:flex-row md:items-center">
            <span>© {new Date().getFullYear()} Online Cinema</span>
            <div className="flex items-center gap-4">
              <a className="hover:text-slate-200" href="#features">
                Можливості
              </a>
              <a className="hover:text-slate-200" href="#how">
                Як це працює
              </a>
              <a className="hover:text-slate-200" href="#rooms">
                Кімнати
              </a>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}