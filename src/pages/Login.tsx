import { useState, useRef, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import bgCinema from '../assets/bg2.png';
import bgCinemaFg from '../assets/bg2-people.png';
import { useAuthStore } from '../store/useAuthStore';
import { getUserIdFromAccessToken } from '../lib/jwt';
import { getErrorMessage, loginWithPassword, registerUser } from '../services/auth.service';

const TV = {
  top: '7.8%',
  left: '34.9%',
  width: '40.2%',
  height: '40%',
} as const;

const TV_PLAYER = {
  scale: 1.22,
} as const;

const SCREEN_FILTER =
  'brightness(0.62) contrast(1.15) saturate(0.9) sepia(0.05)';


const PEOPLE_LAYER = {
  scale: 1.03,
  x: 0,
  y: 69,
} as const;

type DemoMovie = { id: number; title: string; youtubeId: string; thumb: string };

const DEMO_MOVIES: DemoMovie[] = [
  {
    id: 1,
    title: 'Big Buck Bunny',
    youtubeId: 'aqz-KE-bpKQ',
    thumb: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
  },
  {
    id: 2,
    title: 'Elephant Dream',
    youtubeId: 'eVnG_Rqfgg4',
    thumb: 'https://i.ytimg.com/vi/eVnG_Rqfgg4/hqdefault.jpg',
  },
  {
    id: 3,
    title: 'For Bigger Blazes',
    youtubeId: 'XIMLoLxmTDw',
    thumb: 'https://i.ytimg.com/vi/XIMLoLxmTDw/hqdefault.jpg',
  },
  {
    id: 4,
    title: 'Subaru Outback',
    youtubeId: 'kXYiU_JCYtU',
    thumb: 'https://i.ytimg.com/vi/kXYiU_JCYtU/hqdefault.jpg',
  },
];

function youtubeEmbedUrl(youtubeId: string) {
  return (
    `https://www.youtube-nocookie.com/embed/${youtubeId}` +
    `?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&playsinline=1` +
    `&loop=1&playlist=${youtubeId}`
  );
}

export type LoginPageProps = {
  /** Якщо true — відкриваємо вкладку реєстрації (маршрут /register) */
  initialMode?: 'login' | 'register';
};

export default function Login({ initialMode = 'login' }: LoginPageProps) {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);

  const [isLogin, setIsLogin] = useState(initialMode === 'login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeYoutubeId, setActiveYoutubeId] = useState<string>(DEMO_MOVIES[0].youtubeId);
  const [uploadedVideo, setUploadedVideo] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedVideo(URL.createObjectURL(file));
    }
  };

  const goTab = (login: boolean) => {
    setIsLogin(login);
    setAuthError(null);
    navigate(login ? '/login' : '/register', { replace: true });
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      if (isLogin) {
        const tokens = await loginWithPassword({ username: username.trim(), password });
        const id = getUserIdFromAccessToken(tokens.access) ?? 0;
        setSession({
          accessToken: tokens.access,
          refreshToken: tokens.refresh,
          user: { id, username: username.trim(), email: '' },
        });
      } else {
        const created = await registerUser({
          username: username.trim(),
          email: email.trim(),
          password,
        });
        const tokens = await loginWithPassword({
          username: created.username,
          password,
        });
        setSession({
          accessToken: tokens.access,
          refreshToken: tokens.refresh,
          user: {
            id: created.id,
            username: created.username,
            email: created.email,
          },
        });
      }
      navigate('/');
    } catch (err) {
      setAuthError(getErrorMessage(err, 'Помилка авторизації'));
    } finally {
      setAuthSubmitting(false);
    }
  };

  return (
    <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', position: 'relative', background: '#000' }}>

      {/* ═══════════════════════════════
          ШАР 1 — фото на весь екран
      ═══════════════════════════════ */}
      <img
        src={bgCinema}
        style={{
          position: 'absolute', inset: 0,
          width: '100%', height: '100%',
          objectFit: 'cover', objectPosition: 'center',
          zIndex: 1,
        }}
      />

      {/* ═══════════════════════════════
          ШАР 2 — відео в телевізорі
      ═══════════════════════════════ */}
      <div style={{
        position: 'absolute',
        top: TV.top, left: TV.left, width: TV.width, height: TV.height,
        zIndex: 6,
        borderRadius: '0px',
        overflow: 'hidden',
        background: '#050607',
        padding: '7px',
        boxShadow:
          '0 18px 45px rgba(0,0,0,0.55), 0 0 0 2px rgba(0,0,0,0.55) inset',
      }}>
        <div style={{ width: '100%', height: '100%', borderRadius: '6px', overflow: 'hidden' }}>
        {uploadedVideo ? (
          <video
            key={uploadedVideo}
            src={uploadedVideo}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onCanPlay={(e) => {
              void e.currentTarget.play().catch(() => {});
            }}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: SCREEN_FILTER,
              display: 'block',
            }}
          />
        ) : (
          <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
            <iframe
              title="TV"
              src={youtubeEmbedUrl(activeYoutubeId)}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                border: 0,
                display: 'block',
                transform: `scale(${TV_PLAYER.scale})`,
                transformOrigin: 'center',
                filter: SCREEN_FILTER,
              }}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}
        </div>
      </div>

      {/* ═══════════════════════════════
          ШАР 3 — люди PNG поверх  відео
      ═══════════════════════════════ */}
      <img
        src={bgCinemaFg}
        style={{
          position: 'absolute', inset: 0,
          width: '100%', height: '100%',
          objectFit: 'cover', objectPosition: 'center',
          transform: `translate(${PEOPLE_LAYER.x}px, ${PEOPLE_LAYER.y}px) scale(${PEOPLE_LAYER.scale})`,
          transformOrigin: 'center',
          zIndex: 7, pointerEvents: 'none',
        }}
      />

      {/* ═══════════════════════════════════════════════════════════
          ШАР 4 — скляна рамка (ДЕКОРАТИВНА, прозора)
      ═══════════════════════════════════════════════════════════ */}
      <div style={{
        position: 'absolute', inset: 0, zIndex: 10,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '20px',
      }}>
        <div style={{
          width: '100%', maxWidth: '1320px',
          height: '90vh', maxHeight: '780px',
          position: 'relative',
          borderRadius: '24px',
          background: 'transparent',
          border: '1px solid rgba(255,255,255,0.18)',
          boxShadow: '0 0 0 1px rgba(255,255,255,0.04) inset',
          display: 'flex', flexDirection: 'column',
          padding: '32px',
          backgroundImage: 'linear-gradient(to right, rgba(0,0,5,0.45) 0%, rgba(0,0,5,0.15) 40%, transparent 50%)',
        }}>

          {/* Хедер */}
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ color: '#fff', fontSize: '20px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>🍿</span>
              <span>Online cinema</span>
            </div>
            <nav style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
              <button style={{
                background: '#7c3aed', color: '#fff', border: 'none', cursor: 'pointer',
                padding: '8px 20px', borderRadius: '999px', fontSize: '14px', fontWeight: 500,
              }}>
                Create room
              </button>
            </nav>
          </header>

          {/* Контент */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
            <div style={{ maxWidth: '360px', width: '100%' }}>

              <h1 style={{ fontSize: '40px', fontWeight: 700, color: '#fff', lineHeight: 1.25, marginBottom: '24px' }}>
                Collaborative video-<br />movie viewing
              </h1>

              {/* Tabs */}
              <div style={{ display: 'flex', gap: '16px', marginBottom: '20px' }}>
                {(['Login', 'Register'] as const).map((tab) => {
                  const active = (tab === 'Login') === isLogin;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => goTab(tab === 'Login')}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        color: active ? '#60a5fa' : '#6b7280', fontSize: '14px', fontWeight: 500,
                        borderBottom: active ? '2px solid #60a5fa' : '2px solid transparent',
                        paddingBottom: '4px',
                      }}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>

              {/* Форма */}
              <form
                onSubmit={handleAuthSubmit}
                style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
              >
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  placeholder="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '999px', color: '#fff',
                    padding: '12px 20px', fontSize: '14px', outline: 'none',
                  }}
                  onFocus={(e) => { e.currentTarget.style.borderColor = '#3b82f6'; }}
                  onBlur={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; }}
                />
                {!isLogin && (
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    style={{
                      width: '100%', boxSizing: 'border-box',
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '999px', color: '#fff',
                      padding: '12px 20px', fontSize: '14px', outline: 'none',
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = '#3b82f6'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; }}
                  />
                )}
                <input
                  type="password"
                  name="password"
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '999px', color: '#fff',
                    padding: '12px 20px', fontSize: '14px', outline: 'none',
                  }}
                  onFocus={(e) => { e.currentTarget.style.borderColor = '#3b82f6'; }}
                  onBlur={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; }}
                />

                {authError && (
                  <p style={{ color: '#f87171', fontSize: '13px', margin: 0 }}>{authError}</p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  style={{
                    background: authSubmitting ? '#1d4ed8' : '#2563eb',
                    color: '#fff', border: 'none', cursor: authSubmitting ? 'wait' : 'pointer',
                    borderRadius: '999px', padding: '13px', fontSize: '14px', fontWeight: 600, marginTop: '4px',
                    opacity: authSubmitting ? 0.85 : 1,
                  }}
                >
                  {authSubmitting ? '…' : isLogin ? 'Sign in' : 'Sign up'}
                </button>

                <button type="button" onClick={() => fileInputRef.current?.click()} style={{
                  background: 'rgba(124,58,237,0.85)', color: '#fff', border: 'none', cursor: 'pointer',
                  borderRadius: '999px', padding: '13px', fontSize: '14px', fontWeight: 600,
                }}>
                  Upload your movie
                </button>
                <input ref={fileInputRef} type="file" accept="video/*" style={{ display: 'none' }} onChange={handleUpload} />

                <p style={{ color: '#6b7280', fontSize: '12px', marginTop: '4px' }}>
                  Others can join in the stream
                </p>

                <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                  {['G', 'A', '▶', '⬡'].map((icon, i) => (
                    <button key={i} type="button" style={{
                      width: '32px', height: '32px', borderRadius: '50%',
                      background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)',
                      color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: '12px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      {icon}
                    </button>
                  ))}
                </div>
              </form>
            </div>
          </div>

          {/* Мініатюри під TV */}
          <div style={{
            position: 'absolute', bottom: '4%',
            left: TV.left, width: TV.width,
            display: 'flex', gap: '12px',
          }}>
            {DEMO_MOVIES.map((movie) => {
              const isActive = activeYoutubeId === movie.youtubeId && !uploadedVideo;
              return (
                <button
                  key={movie.id}
                  onClick={() => { setUploadedVideo(null); setActiveYoutubeId(movie.youtubeId); }}
                  title={movie.title}
                  style={{
                    flex: 1, aspectRatio: '16/9', borderRadius: '8px', overflow: 'hidden', cursor: 'pointer',
                    border: isActive ? '2px solid #60a5fa' : '2px solid transparent',
                    opacity: isActive ? 1 : 0.5,
                    background: 'linear-gradient(135deg, #374151, #111827)',
                    transition: 'opacity .2s, border-color .2s',
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <img
                    src={movie.thumb}
                    alt={movie.title}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                      filter: 'brightness(0.8)',
                    }}
                    loading="lazy"
                  />
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background:
                        'linear-gradient(to top, rgba(0,0,0,0.55), rgba(0,0,0,0.05))',
                      opacity: 0.9,
                    }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      left: 8,
                      bottom: 6,
                      color: 'rgba(255,255,255,0.75)',
                      fontSize: '11px',
                      fontWeight: 600,
                      textShadow: '0 1px 6px rgba(0,0,0,0.7)',
                    }}
                  >
                    {movie.title}
                  </span>
                </button>
              );
            })}
          </div>

        </div>
      </div>

    </div>
  );
}