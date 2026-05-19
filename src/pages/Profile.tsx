import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { getUserProfile, updateUserProfile, type UserProfile } from '../services/profile.service';
import { getFriends, addFriend, removeFriend, type Friend } from '../services/social.service';
import { getMyRooms } from '../services/rooms.service';
import { getErrorMessage } from '../services/auth.service';
import { API_BASE_URL } from '../config/api';
import type { MyRoomListItem } from '../types/room';

function mediaSrc(urlOrPath: string | null): string | undefined {
  if (!urlOrPath) return undefined;
  const t = urlOrPath.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (t.startsWith('/')) return `${API_BASE_URL.replace(/\/$/, '')}${t}`;
  return t;
}

export default function Profile() {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);

  // Core profile state
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tab State
  const [activeTab, setActiveTab] = useState<'overview' | 'rooms' | 'friends' | 'settings'>('overview');

  // Friends & Rooms sub-state
  const [friends, setFriends] = useState<Friend[]>([]);
  const [myRooms, setMyRooms] = useState<MyRoomListItem[]>([]);
  const [loadingSocial, setLoadingSocial] = useState(false);
  const [friendUsername, setFriendUsername] = useState('');
  const [friendError, setFriendError] = useState<string | null>(null);
  const [friendSuccess, setFriendSuccess] = useState<string | null>(null);

  // Settings form state
  const [displayName, setDisplayName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Toast / Share notification
  const [shareSuccess, setShareSuccess] = useState(false);

  // Fetch core profile
  const fetchProfile = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getUserProfile();
      setProfile(data);
      // Seed form fields
      setDisplayName(data.display_name || '');
      setFirstName(data.first_name || '');
      setLastName(data.last_name || '');
      setBio(data.bio || '');
    } catch (err) {
      setError(getErrorMessage(err, 'Не вдалося завантажити профіль'));
    } finally {
      setLoading(false);
    }
  };

  // Fetch social and rooms data
  const fetchSocialData = async () => {
    setLoadingSocial(true);
    try {
      const [friendsList, roomsList] = await Promise.all([getFriends(), getMyRooms()]);
      setFriends(friendsList);
      setMyRooms(roomsList);
    } catch (err) {
      console.error('Помилка при завантаженні соціальних даних:', err);
    } finally {
      setLoadingSocial(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchSocialData();
  }, []);

  // Update avatar preview
  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return;
    }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  // Handle Profile Update Submission
  const handleUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingProfile(true);
    setUpdateError(null);
    setUpdateSuccess(null);

    try {
      const formData = new FormData();
      formData.append('display_name', displayName);
      formData.append('first_name', firstName);
      formData.append('last_name', lastName);
      formData.append('bio', bio);
      if (avatarFile) {
        formData.append('avatar', avatarFile);
      }

      const updated = await updateUserProfile(formData);
      setProfile(updated);
      setUpdateSuccess('Профіль успішно оновлено!');
      setAvatarFile(null);
    } catch (err) {
      setUpdateError(getErrorMessage(err, 'Не вдалося оновити профіль'));
    } finally {
      setUpdatingProfile(false);
    }
  };

  // Handle Add Friend Submission
  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendUsername.trim()) return;
    setFriendError(null);
    setFriendSuccess(null);

    try {
      const res = await addFriend(friendUsername.trim());
      setFriendSuccess(res.message || 'Запит на дружбу надіслано!');
      setFriendUsername('');
      fetchSocialData();
      fetchProfile();
    } catch (err) {
      setFriendError(getErrorMessage(err, 'Не вдалося надіслати запит'));
    }
  };

  // Handle Remove Friend
  const handleRemoveFriend = async (id: number) => {
    if (!window.confirm('Ви впевнені, що хочете видалити цього друга?')) return;
    try {
      await removeFriend(id);
      fetchSocialData();
      fetchProfile();
    } catch (err) {
      alert(getErrorMessage(err, 'Не вдалося видалити друга'));
    }
  };

  // Handle Share Button click
  const handleShareProfile = () => {
    const shareUrl = window.location.href;
    navigator.clipboard.writeText(shareUrl);
    setShareSuccess(true);
    setTimeout(() => setShareSuccess(false), 3000);
  };

  // Date joined format helper
  const formatDateJoined = (isoString: string) => {
    if (!isoString) return 'May 2025';
    const date = new Date(isoString);
    const months = [
      'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
      'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'
    ];
    return `${months[date.getMonth()]} ${date.getFullYear()}`;
  };

  // Helper to format watched duration
  const formatDuration = (seconds: number) => {
    const hours = seconds / 3600;
    return hours.toFixed(1);
  };

  // Helper to get achievement icons and classes matching the screenshots
  const getAchievementStyle = (key: string) => {
    switch (key) {
      case 'first_room':
        return {
          icon: (
            <svg className="h-6 w-6 text-amber-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M2 22h20V10h-2V6h-2V2h-4v4h-2V2H8v4H6v4H4v12H2zm8-10h4v2h-4v-2zm-2 4h8v2H8v-2z" />
            </svg>
          ),
          bgColor: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
        };
      case 'first_friend':
      case 'streak_7':
        return {
          icon: (
            <svg className="h-6 w-6 text-rose-500" fill="currentColor" viewBox="0 0 24 24">
              <path d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          ),
          bgColor: 'bg-rose-500/10 border-rose-500/30 text-rose-200',
        };
      case 'movies_100':
        return {
          icon: (
            <svg className="h-6 w-6 text-violet-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v3c0 2.44 1.72 4.48 4 4.9L9 19v3h6v-3l2-2.1c2.28-.42 4-2.46 4-4.9V7c0-1.1-.9-2-2-2zM5 10V7h2v3H5zm14 0h-2V7h2v3z" />
            </svg>
          ),
          bgColor: 'bg-violet-500/10 border-violet-500/30 text-violet-200',
        };
      case 'friend_50':
        return {
          icon: (
            <svg className="h-6 w-6 text-sky-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
            </svg>
          ),
          bgColor: 'bg-sky-500/10 border-sky-500/30 text-sky-200',
        };
      default: // cinema_buff / movie_buff
        return {
          icon: (
            <svg className="h-6 w-6 text-emerald-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z" />
            </svg>
          ),
          bgColor: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
        };
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100">
        <div className="flex flex-col items-center gap-4">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-violet-500 border-t-transparent" />
          <span className="text-sm text-slate-400">Завантажуємо профіль…</span>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100 px-6">
        <div className="w-full max-w-md rounded-3xl border border-red-500/20 bg-red-500/5 p-6 text-center backdrop-blur">
          <svg className="mx-auto h-12 w-12 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h3 className="mt-4 text-lg font-medium text-slate-100">Помилка</h3>
          <p className="mt-2 text-sm text-slate-400">{error || 'Не вдалося знайти користувача.'}</p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-6 inline-flex rounded-xl bg-white/10 px-4 py-2 text-sm font-medium hover:bg-white/15"
          >
            На головну
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-50">
      {/* Background glow effects */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-violet-700/15 blur-3xl" />
        <div className="absolute -top-20 left-10 h-[380px] w-[380px] rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="absolute right-0 top-24 h-[420px] w-[420px] rounded-full bg-fuchsia-500/5 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.1] [background-image:linear-gradient(to_right,rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:80px_80px]" />
      </div>

      {/* Main Header */}
      <header className="relative z-10 border-b border-white/5 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600/20 ring-1 ring-violet-500/30 backdrop-blur">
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

          <nav className="flex items-center gap-6 text-sm text-slate-300">
            <button type="button" onClick={() => navigate('/')} className="hover:text-slate-100 transition-colors">
              Головна
            </button>
            <button type="button" onClick={() => { navigate('/'); setTimeout(() => document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' }), 100); }} className="hover:text-slate-100 transition-colors">
              Кімнати
            </button>
            <span className="text-sm font-semibold text-violet-400 border-b-2 border-violet-500/60 pb-1">Профіль</span>
          </nav>

          <button
            type="button"
            onClick={() => { logout(); navigate('/'); }}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-300 hover:bg-white/10 transition-all active:scale-[0.98]"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            <span>Вийти</span>
          </button>
        </div>
      </header>

      {/* Main Section */}
      <main className="relative z-10 mx-auto max-w-6xl px-6 py-8">
        
        {/* Banner with user info */}
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-r from-slate-900 via-violet-950/20 to-slate-950 p-6 md:p-8">
          {/* Subtle colored glow banner header */}
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600" />
          
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {/* Profile Avatar Card */}
              <div className="relative h-28 w-28 shrink-0 rounded-2xl border-2 border-violet-500/30 bg-slate-800 p-0.5 shadow-2xl">
                {profile.avatar ? (
                  <img
                    src={mediaSrc(profile.avatar)}
                    alt={profile.display_name || profile.username}
                    className="h-full w-full rounded-[14px] object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-gradient-to-br from-violet-600 to-indigo-700 text-3xl font-bold text-slate-100">
                    {profile.display_name ? profile.display_name[0].toUpperCase() : profile.username[0].toUpperCase()}
                  </div>
                )}
                <span className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 ring-2 ring-slate-950 shadow-md" />
              </div>

              {/* Name Details */}
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-50 md:text-3xl">
                    {profile.display_name || `${profile.first_name} ${profile.last_name}` || profile.username}
                  </h1>
                  {profile.is_pro && (
                    <span className="rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase shadow-sm shadow-amber-500/20">
                      PRO
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-400 font-medium">
                  @{profile.username} · <span className="text-slate-500">{profile.email}</span>
                </p>
                
                {profile.bio && (
                  <p className="mt-2 text-xs text-slate-300 max-w-md italic leading-relaxed">
                    "{profile.bio}"
                  </p>
                )}

                <div className="mt-3 flex items-center gap-2 text-xs text-slate-400 font-medium">
                  <svg className="h-4 w-4 text-violet-400/80" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span>З нами з {formatDateJoined(profile.date_joined)}</span>
                </div>
              </div>
            </div>

            {/* Header Actions */}
            <div className="flex items-center gap-3 self-start md:self-center">
              <button
                type="button"
                onClick={handleShareProfile}
                className="flex items-center justify-center gap-2.5 rounded-2xl border border-white/10 bg-white/5 px-5 py-3 text-xs font-semibold text-slate-300 backdrop-blur transition-all duration-200 hover:bg-white/10 hover:text-slate-100 active:scale-[0.98]"
              >
                {shareSuccess ? (
                  <>
                    <svg className="h-4 w-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="text-emerald-400">Скопійовано!</span>
                  </>
                ) : (
                  <>
                    <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                    </svg>
                    <span>Поділитися</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-violet-500/10 transition-all duration-200 hover:from-violet-500 hover:to-fuchsia-500 hover:shadow-violet-500/25 active:scale-[0.98]"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
                <span>Редагувати</span>
              </button>
            </div>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-white/5 bg-gradient-to-b from-white/5 to-transparent p-5 backdrop-blur">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Переглянуто</span>
              <svg className="h-5 w-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
              </svg>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-50 tracking-tight">
              {profile.stats.watched_count}
            </p>
          </div>

          <div className="rounded-2xl border border-white/5 bg-gradient-to-b from-white/5 to-transparent p-5 backdrop-blur">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Годин</span>
              <svg className="h-5 w-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-50 tracking-tight">
              {profile.stats.watched_hours.toFixed(1)}
            </p>
          </div>

          <div className="rounded-2xl border border-white/5 bg-gradient-to-b from-white/5 to-transparent p-5 backdrop-blur">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Кімнат</span>
              <svg className="h-5 w-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-50 tracking-tight">
              {profile.stats.rooms_count}
            </p>
          </div>

          <div className="rounded-2xl border border-white/5 bg-gradient-to-b from-white/5 to-transparent p-5 backdrop-blur">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-semibold uppercase tracking-wider">Друзів</span>
              <svg className="h-5 w-5 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-50 tracking-tight">
              {profile.stats.friends_count}
            </p>
          </div>
        </div>

        {/* Dynamic Tab Selector */}
        <div className="mt-10 border-b border-white/5">
          <div className="flex items-center gap-8 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`pb-4 transition-colors relative ${activeTab === 'overview' ? 'text-violet-400' : 'text-slate-400 hover:text-slate-100'}`}
            >
              <span>Огляд</span>
              {activeTab === 'overview' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-violet-500 rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rooms')}
              className={`pb-4 transition-colors relative ${activeTab === 'rooms' ? 'text-violet-400' : 'text-slate-400 hover:text-slate-100'}`}
            >
              <span>Кімнати</span>
              {activeTab === 'rooms' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-violet-500 rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('friends')}
              className={`pb-4 transition-colors relative ${activeTab === 'friends' ? 'text-violet-400' : 'text-slate-400 hover:text-slate-100'}`}
            >
              <span>Друзі ({friends.length})</span>
              {activeTab === 'friends' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-violet-500 rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`pb-4 transition-colors relative ${activeTab === 'settings' ? 'text-violet-400' : 'text-slate-400 hover:text-slate-100'}`}
            >
              <span>Налаштування</span>
              {activeTab === 'settings' && (
                <span className="absolute bottom-0 inset-x-0 h-0.5 bg-violet-500 rounded-full" />
              )}
            </button>
          </div>
        </div>

        {/* Tab Contents */}
        <div className="mt-8">
          
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              
              {/* Recent watching activity (col-span-8) */}
              <div className="lg:col-span-8 rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur">
                <h3 className="text-base font-semibold tracking-wide text-slate-100">
                  Нещодавня активність
                </h3>
                
                <div className="mt-5 space-y-4">
                  {profile.recent_activity.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center text-xs text-slate-400">
                      Ви ще не дивилися фільмів. Створіть кімнату та почніть спільний перегляд!
                    </div>
                  ) : (
                    profile.recent_activity.map((act) => (
                      <div
                        key={act.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-white/5 bg-slate-950/40 p-4 transition-all hover:bg-slate-950/70"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          {/* Movie Poster Placeholder */}
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-950/30 text-violet-400 ring-1 ring-violet-500/20 font-bold text-xs uppercase">
                            M
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-50 truncate">
                              {act.movie_title}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400 font-medium">
                              Код кімнати: <span className="text-violet-300 font-mono select-all uppercase">{act.room_id || 'LOCAL'}</span> · {formatDuration(act.watched_seconds)} год
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[10px] font-semibold text-slate-500">
                            {new Date(act.watched_at).toLocaleDateString('uk-UA', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {act.room_id && (
                            <button
                              type="button"
                              onClick={() => navigate(`/room/${act.room_id}`)}
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-600/20 text-violet-300 hover:bg-violet-600/40 hover:text-white transition-colors"
                              title="Приєднатися знову"
                            >
                              <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M8 5v14l11-7z" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Achievements & Gamification column (col-span-4) */}
              <div className="lg:col-span-4 flex flex-col gap-6">
                
                {/* Achievements Box */}
                <div className="rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur">
                  <h3 className="text-base font-semibold tracking-wide text-slate-100">
                    Досягнення
                  </h3>
                  
                  <div className="mt-5 grid grid-cols-3 gap-4">
                    {profile.achievements.length === 0 ? (
                      <div className="col-span-3 rounded-2xl border border-dashed border-white/10 py-10 text-center text-xs text-slate-500">
                        Поки немає досягнень. Виконуйте активності для їх відкриття!
                      </div>
                    ) : (
                      profile.achievements.map((ach) => {
                        const style = getAchievementStyle(ach.key);
                        const isEarned = ach.earned !== false; // handle backward compatibility
                        return (
                          <div
                            key={ach.id}
                            className="group relative flex flex-col items-center justify-center text-center cursor-help"
                          >
                            <div className={`flex h-14 w-14 items-center justify-center rounded-2xl border transition-all duration-300 ${isEarned ? 'group-hover:scale-110' : 'opacity-30 grayscale'} ${style.bgColor}`}>
                              {style.icon}
                            </div>
                            <span className="mt-2 text-[10px] font-bold text-slate-300 leading-tight block line-clamp-1 w-full">
                              {ach.name}
                            </span>
                            
                            {/* Hover Tooltip */}
                            <div className="pointer-events-none absolute bottom-full mb-2.5 z-30 w-48 rounded-xl border border-white/10 bg-slate-950 p-3 text-left text-[11px] leading-relaxed shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                              <p className="font-bold text-slate-100">{ach.name}</p>
                              <p className="mt-1 text-slate-300">{ach.description}</p>
                              {isEarned && ach.earned_at ? (
                                <p className="mt-2 text-[9px] text-violet-400 font-semibold">
                                  Отримано: {new Date(ach.earned_at).toLocaleDateString('uk-UA')}
                                </p>
                              ) : (
                                <p className="mt-2 text-[9px] text-slate-500 font-semibold">
                                  🔒 Ще не отримано
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Statistics of the week table */}
                <div className="rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur">
                  <h3 className="text-base font-semibold tracking-wide text-slate-100">
                    Цього тижня
                  </h3>

                  <div className="mt-4 space-y-3.5 text-xs">
                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                      <span className="text-slate-400">Переглянуто фільмів</span>
                      <span className="font-bold text-slate-50">{profile.stats.watched_count}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                      <span className="text-slate-400">Годин разом</span>
                      <span className="font-bold text-slate-50">{profile.stats.watched_hours.toFixed(1)}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-white/5">
                      <span className="text-slate-400">Створено кімнат</span>
                      <span className="font-bold text-slate-50">{profile.stats.rooms_count}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-slate-400">Усіх друзів</span>
                      <span className="font-bold text-slate-50">{profile.stats.friends_count}</span>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* ROOMS TAB */}
          {activeTab === 'rooms' && (
            <div className="rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur">
              <h3 className="text-base font-semibold tracking-wide text-slate-100">
                Мої кімнати для перегляду
              </h3>
              
              <div className="mt-6">
                {loadingSocial ? (
                  <div className="py-12 text-center text-xs text-slate-400">Завантаження кімнат…</div>
                ) : myRooms.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 py-16 text-center text-xs text-slate-400">
                    Ви ще не берете участь у кімнатах.
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      className="mt-4 block mx-auto rounded-xl bg-violet-600 px-4 py-2 font-bold text-white hover:bg-violet-500"
                    >
                      Створити або приєднатися
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {myRooms.map((rm) => (
                      <div
                        key={rm.id}
                        onClick={() => navigate(`/room/${rm.id}`, { state: { roomName: rm.name } })}
                        className="group flex flex-col justify-between rounded-2xl border border-white/5 bg-slate-950/40 p-5 cursor-pointer transition-all duration-300 hover:scale-[1.02] hover:border-violet-500/40 hover:bg-slate-950/80"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-violet-300 ring-1 ring-violet-500/20">
                              Кімната
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">
                              {rm.invite_code}
                            </span>
                          </div>
                          <h4 className="mt-3 text-sm font-bold text-slate-100 group-hover:text-violet-300 transition-colors">
                            {rm.name}
                          </h4>
                        </div>

                        <div className="mt-5 flex items-center justify-between text-[11px] text-slate-400 border-t border-white/5 pt-3">
                          <span>Адмін: @{rm.creator_name}</span>
                          <span className="font-semibold text-violet-400 group-hover:translate-x-1 transition-transform">
                            Вхід →
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* FRIENDS TAB */}
          {activeTab === 'friends' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              
              {/* Friends list (col-span-8) */}
              <div className="lg:col-span-8 rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur">
                <h3 className="text-base font-semibold tracking-wide text-slate-100">
                  Ваші друзі
                </h3>

                <div className="mt-5 space-y-4">
                  {loadingSocial ? (
                    <div className="py-12 text-center text-xs text-slate-400">Оновлюємо друзів…</div>
                  ) : friends.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 py-16 text-center text-xs text-slate-400">
                      У вас ще немає друзів. Надішліть свій перший запит праворуч!
                    </div>
                  ) : (
                    friends.map((fr) => (
                      <div
                        key={fr.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-white/5 bg-slate-950/40 p-4"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-800 ring-1 ring-white/10 flex items-center justify-center font-bold text-xs uppercase text-violet-200">
                            {fr.avatar ? (
                              <img src={mediaSrc(fr.avatar)} alt={fr.username} className="h-full w-full rounded-xl object-cover" />
                            ) : (
                              fr.display_name ? fr.display_name[0] : fr.username[0]
                            )}
                          </div>
                          
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-bold text-slate-100 truncate">
                                {fr.display_name || fr.username}
                              </p>
                              {fr.is_pro && (
                                <span className="rounded bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 text-[8px] font-extrabold tracking-wide text-amber-200 uppercase">
                                  PRO
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400">@{fr.username}</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveFriend(fr.id)}
                          className="rounded-xl border border-red-500/20 bg-red-500/5 px-3 py-1.5 text-[10px] font-semibold text-red-400 hover:bg-red-500/15 transition-all"
                        >
                          Видалити
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Add friend panel (col-span-4) */}
              <div className="lg:col-span-4">
                <div className="rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur">
                  <h3 className="text-base font-semibold tracking-wide text-slate-100">
                    Додати друга
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Введіть нікнейм користувача, щоб надіслати запит на дружбу.
                  </p>

                  <form onSubmit={handleAddFriend} className="mt-5 space-y-4">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Нікнейм (@username)
                      </label>
                      <input
                        type="text"
                        required
                        value={friendUsername}
                        onChange={(e) => setFriendUsername(e.target.value)}
                        placeholder="ihor"
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:border-violet-500 focus:outline-none"
                      />
                    </div>

                    {friendError && (
                      <p className="text-xs font-semibold text-red-400">{friendError}</p>
                    )}
                    {friendSuccess && (
                      <p className="text-xs font-semibold text-emerald-400">{friendSuccess}</p>
                    )}

                    <button
                      type="submit"
                      className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3 text-sm font-bold text-white shadow-lg transition-all hover:from-violet-500 active:scale-[0.98]"
                    >
                      Надіслати запит
                    </button>
                  </form>
                </div>
              </div>

            </div>
          )}

          {/* SETTINGS TAB */}
          {activeTab === 'settings' && (
            <div className="rounded-3xl border border-white/5 bg-slate-900/25 p-6 backdrop-blur max-w-2xl mx-auto">
              <h3 className="text-base font-semibold tracking-wide text-slate-100">
                Налаштування профілю
              </h3>
              
              <form onSubmit={handleUpdateSubmit} className="mt-6 space-y-6">
                
                {/* Avatar upload */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="relative h-20 w-20 shrink-0 rounded-2xl border border-white/10 bg-slate-800 overflow-hidden">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Preview" className="h-full w-full object-cover" />
                    ) : profile.avatar ? (
                      <img src={mediaSrc(profile.avatar)} alt="Avatar" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-violet-600 to-indigo-700 text-2xl font-bold">
                        {profile.username[0].toUpperCase()}
                      </div>
                    )}
                  </div>
                  
                  <div>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold hover:bg-white/10 transition-colors"
                    >
                      Змінити аватар
                    </button>
                    <p className="mt-2 text-[10px] text-slate-400">
                      Рекомендовано: квадратне зображення JPG, PNG розміром до 2MB.
                    </p>
                  </div>
                </div>

                {/* Display Name */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Публічне Ім'я (Display Name)
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ігор Коваленко"
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                {/* Names block */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Ім'я
                    </label>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ігор"
                      className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Прізвище
                    </label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Коваленко"
                      className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Biography */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Про Себе (Bio)
                  </label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Люблю дивитись кіно з друзями вечорами..."
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:border-violet-500 focus:outline-none resize-none"
                  />
                </div>

                {updateError && (
                  <p className="text-xs font-semibold text-red-400">{updateError}</p>
                )}
                {updateSuccess && (
                  <p className="text-xs font-semibold text-emerald-400">{updateSuccess}</p>
                )}

                <button
                  type="submit"
                  disabled={updatingProfile}
                  className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 py-3.5 text-sm font-bold text-white shadow-lg transition-all hover:from-violet-500 disabled:opacity-50 active:scale-[0.98]"
                >
                  {updatingProfile ? 'Зберігаємо...' : 'Зберегти зміни'}
                </button>
              </form>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}
