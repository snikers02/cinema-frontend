import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { getRoomWebSocketUrl } from '../config/api';
import { getUserIdFromAccessToken } from '../lib/jwt';
import {
  parsePlaybackWsMessage,
  parsePresenceWsMessage,
  parseReactionWsMessage,
  sendPlaybackJson,
} from '../lib/roomWsPlayback';
import { getErrorMessage } from '../services/auth.service';
import { getChatHistory, type ChatHistoryItem } from '../services/chat.service';
import { getRoomMovieData, type RoomMovieData } from '../services/movies.service';
import { getRoomById } from '../services/rooms.service';
import { recordActivity } from '../services/activity.service';
import { useAuthStore } from '../store/useAuthStore';
import { isUserRoomOwner, type RoomDetailResponse } from '../types/room';
import {
  getRoomPlaybackRules,
  updateRoomPlaybackRules,
  grantPlaybackControl,
  revokePlaybackControl,
  type AuthorizedUserController,
} from '../services/sync.service';

type WsStatus = 'connecting' | 'open' | 'closed' | 'error';

type ChatMessage = {
  id: number | string;
  username: string;
  text: string;
  created_at: string;
};

/**
 * Декодування payload WS у рядок.
 * Спочатку синхронні шляхи (string / ArrayBuffer) — щоб не змішувати порядок кадрів з Blob.
 */
async function webSocketDataAsString(data: MessageEvent['data']): Promise<string | null> {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) {
    return new TextDecoder('utf-8', { fatal: false }).decode(data);
  }
  if (ArrayBuffer.isView(data)) {
    const v = data as ArrayBufferView;
    return new TextDecoder('utf-8', { fatal: false }).decode(
      new Uint8Array(v.buffer, v.byteOffset, v.byteLength),
    );
  }
  if (data instanceof Blob) {
    try {
      return await data.text();
    } catch {
      return null;
    }
  }
  return null;
}

/** Поріг «час збігся» — менший = точніша синхронізація з сервером (секунди). */
const PLAYBACK_SYNC_EPS = 0.012;

function clampPlaybackSeconds(el: HTMLVideoElement, timeSec: number): number {
  if (!Number.isFinite(timeSec)) return 0;
  const dur = el.duration;
  if (Number.isFinite(dur) && dur > 0) {
    return Math.max(0, Math.min(timeSec, Math.max(0, dur - 0.0001)));
  }
  return Math.max(0, timeSec);
}

const REACTION_EMOJI_PRESETS = ['❤️', '🔥', '😂', '👏', '🎉'] as const;

type FlyingReaction = { id: string; emoji: string; rightPct: number };

function parseChatWsMessage(raw: string): ChatMessage | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || o.type !== 'chat.message') return null;
    if (typeof o.text !== 'string') return null;
    const username = typeof o.username === 'string' ? o.username : 'User';
    const created_at =
      typeof o.created_at === 'string' ? o.created_at : new Date().toISOString();
    const id = typeof o.id === 'number' || typeof o.id === 'string' ? o.id : `ws-${created_at}`;
    return { id, username, text: o.text, created_at };
  } catch {
    return null;
  }
}

function extractYoutubeId(url: string): string | null {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
}

class YTPlayerContainer extends React.Component {
  shouldComponentUpdate() {
    return false;
  }
  render() {
    return (
      <div id="yt-player-container" className="absolute inset-0 h-full w-full">
        <div id="yt-player-iframe"></div>
      </div>
    );
  }
}

export default function RoomView() {
  const { roomId } = useParams<{ roomId: string }>();
  const location = useLocation() as { state?: { roomName?: string } };
  const token = useAuthStore((s) => s.token);
  const currentUserId =
    useAuthStore((s) => s.user?.id) ?? (token ? getUserIdFromAccessToken(token) ?? undefined : undefined);

  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  /** Останні сирі рядки з WS (для дебагу) */
  const [lastWsMessages, setLastWsMessages] = useState<string[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  
  // YouTube Player refs and states
  const ytPlayerRef = useRef<any>(null);
  const [, setYtReady] = useState(false);

  /** true під час застосування initial_sync / pause / play з сервера (не шлемо play/pause назад) */
  const remoteSyncRef = useRef(false);
  /** true поки триває seek від сервера (`applyTimeAndPlaying` змінив currentTime) — не реагуємо seeking/play/pause/seeked для відправки назад */
  const remoteSeekRef = useRef(false);
  /** true під час перемотки відео (seeking) — ігноруємо pause події */
  const seekingRef = useRef(false);
  /** Таймер для debounce pause/play подій */
  const eventDebounceRef = useRef<number | null>(null);
  const seekingTimeoutRef = useRef<number | null>(null);
  const remoteSyncTimeoutRef = useRef<number | null>(null);
  /** Скасувати слухач seeked + fallback-таймер попереднього виклику applyTimeAndPlaying */
  const playbackSeekCleanupRef = useRef<(() => void) | null>(null);
  /** Покоління seek — новіший виклик applyTimeAndPlaying робить попередній застарілим */
  const seekGenerationRef = useRef(0);
  const pendingInitialRef = useRef<{ time: number; is_playing: boolean } | null>(null);
  const [roomDetail, setRoomDetail] = useState<RoomDetailResponse | null>(null);
  const [roomLoading, setRoomLoading] = useState(true);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [roomMovie, setRoomMovie] = useState<RoomMovieData | null>(null);
  const [movieLoading, setMovieLoading] = useState(true);
  const [movieError, setMovieError] = useState<string | null>(null);

  /** Глядачі, що зайшли по WebSocket (user_joined / user_left) */
  const [liveViewers, setLiveViewers] = useState<{ userId: number; username: string }[]>([]);

  // Чат: історія (REST) + live (WS)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const [flyingReactions, setFlyingReactions] = useState<FlyingReaction[]>([]);

  const [anyoneCanControl, setAnyoneCanControl] = useState(false);
  const [authorizedControllers, setAuthorizedControllers] = useState<AuthorizedUserController[]>([]);
  const [rulesLoading, setRulesLoading] = useState(true);

  const fallbackName = location.state?.roomName;
  const displayName = roomDetail?.name ?? fallbackName ?? 'Кімната';
  const isOwner = isUserRoomOwner(roomDetail, currentUserId);
  const canControl = isOwner || anyoneCanControl || authorizedControllers.some((u) => u.userId === currentUserId);

  const canControlRef = useRef(canControl);
  useEffect(() => {
    canControlRef.current = canControl;
  }, [canControl]);

  // 1) Ядро: GET /api/rooms/<uuid>/
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    void getRoomById(roomId)
      .then((r) => {
        if (!cancelled) setRoomDetail(r);
      })
      .catch((e) => {
        if (!cancelled) setRoomError(getErrorMessage(e, 'Не вдалося завантажити кімнату'));
      })
      .finally(() => {
        if (!cancelled) setRoomLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  // 2.5) Історія чату: GET /api/chat/history/<uuid>/
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    void getChatHistory(roomId)
      .then((items) => {
        if (cancelled) return;
        const mapped: ChatMessage[] = items.map((m: ChatHistoryItem) => ({
          id: m.id,
          username: m.username,
          text: m.text,
          created_at: m.created_at,
        }));
        setChatMessages(mapped);
      })
      .catch((e) => {
        if (!cancelled) setChatError(getErrorMessage(e, 'Не вдалося завантажити історію чату'));
      })
      .finally(() => {
        if (!cancelled) setChatLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  useEffect(() => {
    setLastWsMessages([]);
  }, [roomId]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatMessages.length]);

  // 2) Плагін фільмів: GET /api/movies/room/<uuid>/
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    void getRoomMovieData(roomId)
      .then((m) => {
        if (cancelled) return;
        setRoomMovie(m);
        if (!m) {
          setMovieError('Плагін не повернув посилання на відео (перевір JSON від /api/movies/room/…/ ).');
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setRoomMovie(null);
          setMovieError(getErrorMessage(e, 'Не вдалося завантажити відео'));
        }
      })
      .finally(() => {
        if (!cancelled) setMovieLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  // 2.7) Правила синхронізації: GET /api/sync/rules/<uuid>/
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    void getRoomPlaybackRules(roomId)
      .then((data) => {
        if (cancelled) return;
        setAnyoneCanControl(data.anyone_can_control);
        setAuthorizedControllers(data.authorized_users);
      })
      .catch((e) => {
        console.error('Помилка завантаження правил відтворення:', e);
      })
      .finally(() => {
        if (!cancelled) setRulesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const handleToggleAnyoneCanControl = async (checked: boolean) => {
    if (!roomId) return;
    try {
      setRulesLoading(true);
      await updateRoomPlaybackRules(roomId, checked);
      setAnyoneCanControl(checked);
    } catch (e) {
      console.error('Помилка оновлення правил:', e);
    } finally {
      setRulesLoading(false);
    }
  };

  const handleGrantControl = async (userId: number) => {
    if (!roomId) return;
    try {
      const data = await grantPlaybackControl(roomId, { userId });
      setAuthorizedControllers(data.authorized_users);
    } catch (e) {
      console.error('Помилка надання доступу:', e);
    }
  };

  const handleRevokeControl = async (userId: number) => {
    if (!roomId) return;
    try {
      const data = await revokePlaybackControl(roomId, userId);
      setAuthorizedControllers(data.authorized_users);
    } catch (e) {
      console.error('Помилка відкликання доступу:', e);
    }
  };

  /**
   * Застосувати позицію на шкалі відео (секунди від початку ролика, як у протоколі WS) + play/pause.
   * Це не «годинник» події — лише значення для `video.currentTime`.
   */
  const applyTimeAndPlaying = (el: HTMLVideoElement, time: number, playing: boolean) => {
    console.log(
      `[SYNC] apply time=${time.toFixed(3)} playing=${playing} currentTime=${el.currentTime.toFixed(3)} readyState=${el.readyState}`,
    );

    if (el.readyState < HTMLMediaElement.HAVE_METADATA) {
      pendingInitialRef.current = { time, is_playing: playing };
      return;
    }

    playbackSeekCleanupRef.current?.();
    playbackSeekCleanupRef.current = null;

    if (remoteSyncTimeoutRef.current) {
      window.clearTimeout(remoteSyncTimeoutRef.current);
      remoteSyncTimeoutRef.current = null;
    }

    seekGenerationRef.current += 1;
    const myGeneration = seekGenerationRef.current;

    remoteSyncRef.current = true;
    remoteSeekRef.current = true;

    const finishRemoteSyncWindow = () => {
      remoteSyncTimeoutRef.current = window.setTimeout(() => {
        remoteSyncRef.current = false;
        remoteSeekRef.current = false;
        remoteSyncTimeoutRef.current = null;
      }, 300);
    };

    const applyPlaybackState = () => {
      if (playing) {
        void el.play().catch(() => {});
      } else {
        el.pause();
      }
      finishRemoteSyncWindow();
    };

    const t = clampPlaybackSeconds(el, Number.isFinite(time) ? time : el.currentTime);
    const needSeek = Math.abs(el.currentTime - t) > PLAYBACK_SYNC_EPS;

    if (!needSeek) {
      applyPlaybackState();
      return;
    }

    let settled = false;
    let fallbackTimer: number | null = null;

    const settle = () => {
      if (seekGenerationRef.current !== myGeneration) return;
      if (settled) return;
      settled = true;
      el.removeEventListener('seeked', onSeeked);
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      playbackSeekCleanupRef.current = null;
      console.log(
        `[SETTLE] gen=${myGeneration} current=${seekGenerationRef.current} currentTime=${el.currentTime.toFixed(3)} target=${t.toFixed(3)}`,
      );
      applyPlaybackState();
    };

    const onSeeked = () => settle();

    const abortSeek = () => {
      el.removeEventListener('seeked', onSeeked);
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    playbackSeekCleanupRef.current = abortSeek;

    el.addEventListener('seeked', onSeeked);
    try {
      el.currentTime = t;
    } catch {
      settle();
      return;
    }

    fallbackTimer = window.setTimeout(() => settle(), 1200);
  };

  const applyTimeAndPlayingYT = (player: any, time: number, playing: boolean) => {
    if (!player || typeof player.getPlayerState !== 'function') {
      pendingInitialRef.current = { time, is_playing: playing };
      return;
    }

    console.log(
      `[YT-SYNC] apply time=${time.toFixed(3)} playing=${playing} currentTime=${player.getCurrentTime()?.toFixed(3)}`,
    );

    // Safety duration check
    const duration = player.getDuration();
    if (duration > 0 && time > duration) {
      console.warn('[YT-DEBUG] Attempted to seek beyond video duration. resetting seek time to 0. Target:', time, 'Duration:', duration);
      time = 0;
      if (canControlRef.current) {
        sendPlaybackJson(wsRef.current, { type: 'pause', time: 0 });
      }
    }

    remoteSyncRef.current = true;
    remoteSeekRef.current = true;

    const ytTime = player.getCurrentTime() || 0;
    const needSeek = Math.abs(ytTime - time) > 1.5;

    if (needSeek) {
      player.seekTo(time, true);
    }

    if (playing) {
      player.playVideo();
    } else {
      player.pauseVideo();
    }

    if (remoteSyncTimeoutRef.current) {
      window.clearTimeout(remoteSyncTimeoutRef.current);
    }
    remoteSyncTimeoutRef.current = window.setTimeout(() => {
      remoteSyncRef.current = false;
      remoteSeekRef.current = false;
      remoteSyncTimeoutRef.current = null;
    }, 600);
  };

  // YouTube API initialization and lifecycle
  useEffect(() => {
    if (roomMovie?.video_type !== 'YOUTUBE' || !roomMovie.youtube_url) return;

    const ytId = extractYoutubeId(roomMovie.youtube_url);
    if (!ytId) {
      setMovieError('Не вдалося виділити ID з YouTube-посилання.');
      return;
    }

    let playerInstance: any = null;
    let checkInterval: any = null;
    let initTimeout: any = null;

    const initPlayer = () => {
      console.log('[YT-DEBUG] initPlayer called. ytId:', ytId);
      const container = document.getElementById('yt-player-container');
      if (!container) {
        console.error('[YT-DEBUG] initPlayer: #yt-player-container not found!');
        return;
      }

      const rect = container.getBoundingClientRect();
      console.log('[YT-DEBUG] initPlayer: container found. Size:', rect.width, 'x', rect.height);
      console.log('[YT-DEBUG] Container CSS classes:', container.className);

      container.innerHTML = '<div id="yt-player-iframe"></div>';
      console.log('[YT-DEBUG] initPlayer: innerHTML set to placeholder.');

      try {
        console.log('[YT-DEBUG] Constructing new YT.Player...');
        playerInstance = new (window as any).YT.Player('yt-player-iframe', {
          height: '100%',
          width: '100%',
          videoId: ytId,
          playerVars: {
            controls: 1,
            disablekb: 0,
            modestbranding: 1,
            rel: 0,
            fs: 1,
          },
          events: {
            onReady: (event: any) => {
              ytPlayerRef.current = event.target;
              setYtReady(true);
              console.log('[YT] Player is ready');
              console.log('[YT-DEBUG] onReady: Target state:', event.target.getPlayerState?.());
              console.log('[YT-DEBUG] onReady: Video URL:', event.target.getVideoUrl?.());
              
              const p = pendingInitialRef.current;
              if (p) {
                console.log('[YT-DEBUG] onReady: applying pending initial sync:', p);
                pendingInitialRef.current = null;
                applyTimeAndPlayingYT(event.target, p.time, p.is_playing);
              }
            },
            onStateChange: (event: any) => {
              console.log('[YT-DEBUG] onStateChange. New state:', event.data);
              
              const player = event.target;
              if (player && typeof player.getDuration === 'function') {
                const duration = player.getDuration();
                const curTime = player.getCurrentTime() || 0;
                if (duration > 0 && curTime > duration) {
                  console.warn('[YT-DEBUG] StateChange: Current time beyond duration. Resetting to 0. Time:', curTime, 'Duration:', duration);
                  player.seekTo(0, true);
                  if (canControlRef.current) {
                    sendPlaybackJson(wsRef.current, { type: 'pause', time: 0 });
                  }
                  return;
                }
              }

              if (remoteSyncRef.current || remoteSeekRef.current) return;

              const state = event.data;
              const currentTime = event.target.getCurrentTime();

              if (state === (window as any).YT.PlayerState.PLAYING) {
                console.log('[YT] State PLAYING');
                sendPlaybackJson(wsRef.current, { type: 'play', time: currentTime });
              } else if (state === (window as any).YT.PlayerState.PAUSED) {
                console.log('[YT] State PAUSED');
                sendPlaybackJson(wsRef.current, { type: 'pause', time: currentTime });
              }
            },
            onError: (event: any) => {
              console.error('[YT-DEBUG] onError triggered! Error code:', event.data);
            }
          },
        });
        (window as any).lastPlayerInstance = playerInstance;
        console.log('[YT-DEBUG] YT.Player constructed successfully.');
      } catch (err) {
        console.error('Помилка ініціалізації YouTube Player:', err);
      }
    };

    const checkAndInit = () => {
      const container = document.getElementById('yt-player-container');
      const hasYT = (window as any).YT && (window as any).YT.Player;
      if (container && hasYT) {
        initPlayer();
        return true;
      }
      return false;
    };

    console.log('[YT-DEBUG] Starting initialization hook. Has YT:', !!((window as any).YT && (window as any).YT.Player), 'Has container:', !!document.getElementById('yt-player-container'));

    if (!(window as any).YT || !(window as any).YT.Player || !document.getElementById('yt-player-container')) {
      if (!(window as any).YT || !(window as any).YT.Player) {
        if (!document.getElementById('youtube-iframe-api-script')) {
          console.log('[YT-DEBUG] Injecting iframe API script tag...');
          const tag = document.createElement('script');
          tag.id = 'youtube-iframe-api-script';
          tag.src = 'https://www.youtube.com/iframe_api';
          const firstScriptTag = document.getElementsByTagName('script')[0];
          firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);
        }
      }

      let pollCount = 0;
      checkInterval = setInterval(() => {
        pollCount++;
        if (pollCount % 10 === 0) {
          console.log(`[YT-DEBUG] Polling for ${pollCount / 10}s. Has YT: ${!!((window as any).YT && (window as any).YT.Player)}, Has Container: ${!!document.getElementById('yt-player-container')}`);
        }
        if (checkAndInit()) {
          console.log('[YT-DEBUG] Polling succeeded and cleared after', pollCount, 'attempts.');
          clearInterval(checkInterval);
        }
      }, 100);
    } else {
      console.log('[YT-DEBUG] YT API & container already present. Direct init.');
      initPlayer();
    }

    return () => {
      if (checkInterval) {
        clearInterval(checkInterval);
      }
      if (initTimeout) {
        clearTimeout(initTimeout);
      }
      if (playerInstance && typeof playerInstance.destroy === 'function') {
        try {
          playerInstance.destroy();
        } catch (e) {
          console.warn('Не вдалося знищити інстанс YouTube Player:', e);
        }
      }
      ytPlayerRef.current = null;
      setYtReady(false);
    };
  }, [roomMovie]);

  // YouTube Owner/Controller Poll Timer for Seeking
  useEffect(() => {
    if (roomMovie?.video_type !== 'YOUTUBE' || !canControl) return;

    let lastTime = -1;
    const interval = setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || typeof player.getCurrentTime !== 'function' || typeof player.getPlayerState !== 'function') return;

      const currentTime = player.getCurrentTime();
      const playerState = player.getPlayerState();

      if (lastTime === -1) {
        lastTime = currentTime;
        return;
      }

      if (remoteSyncRef.current || remoteSeekRef.current) {
        lastTime = currentTime;
        return;
      }

      const diff = Math.abs(currentTime - lastTime);
      if (diff > 1.5) {
        console.log(`[YT-SEEK] Controller seeked from ${lastTime.toFixed(2)} to ${currentTime.toFixed(2)}`);
        sendPlaybackJson(wsRef.current, {
          type: playerState === 1 ? 'play' : 'pause',
          time: currentTime,
        });
      }
      lastTime = currentTime;
    }, 500);

    return () => {
      clearInterval(interval);
    };
  }, [roomMovie, canControl]);

  const onVideoMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    const p = pendingInitialRef.current;
    if (p) {
      pendingInitialRef.current = null;
      applyTimeAndPlaying(el, p.time, p.is_playing);
    }
  };

  const onVideoPlay = () => {
    console.log(`[EVENT] onVideoPlay remoteSync=${remoteSyncRef.current} remoteSeek=${remoteSeekRef.current}`);
    if (!canControl) return;
    if (remoteSyncRef.current) return;
    if (remoteSeekRef.current) return;

    const el = videoRef.current;
    if (!el) return;

    // Якщо seeking активний, ігноруємо
    if (el.seeking || seekingRef.current) return;

    // Debounce — чекаємо 150ms перед відправкою
    if (eventDebounceRef.current) {
      window.clearTimeout(eventDebounceRef.current);
    }

    eventDebounceRef.current = window.setTimeout(() => {
      if (!el.seeking && !seekingRef.current) {
        sendPlaybackJson(wsRef.current, { type: 'play', time: el.currentTime });
      }
      eventDebounceRef.current = null;
    }, 150);
  };

  const onVideoPause = () => {
    console.log(`[EVENT] onVideoPause remoteSync=${remoteSyncRef.current} remoteSeek=${remoteSeekRef.current}`);
    if (!canControl) return;
    if (remoteSyncRef.current) return;
    if (remoteSeekRef.current) return;

    const el = videoRef.current;
    if (!el) return;

    // Якщо seeking активний, ігноруємо
    if (el.seeking || seekingRef.current) return;

    // Debounce — чекаємо 150ms перед відправкою
    if (eventDebounceRef.current) {
      window.clearTimeout(eventDebounceRef.current);
    }

    eventDebounceRef.current = window.setTimeout(() => {
      if (!el.seeking && !seekingRef.current) {
        sendPlaybackJson(wsRef.current, { type: 'pause', time: el.currentTime });
      }
      eventDebounceRef.current = null;
    }, 150);
  };

  const onVideoSeeking = () => {
    if (!canControl) return;
    if (remoteSyncRef.current) return;
    if (remoteSeekRef.current) return;
    seekingRef.current = true;
    if (seekingTimeoutRef.current) {
      window.clearTimeout(seekingTimeoutRef.current);
      seekingTimeoutRef.current = null;
    }
    // Скасовуємо всі pending debounce таймери
    if (eventDebounceRef.current) {
      window.clearTimeout(eventDebounceRef.current);
      eventDebounceRef.current = null;
    }
  };

  const onVideoSeeked = () => {
    const el = videoRef.current;
    console.log(`[EVENT] onVideoSeeked remoteSync=${remoteSyncRef.current} remoteSeek=${remoteSeekRef.current}`);
    if (!canControl) return;
    if (remoteSyncRef.current) return;
    if (remoteSeekRef.current) return;
    if (!el) return;

    // Відправляємо фінальну позицію після перемотки
    sendPlaybackJson(wsRef.current, {
      type: el.paused ? 'pause' : 'play',
      time: el.currentTime,
    });

    if (seekingTimeoutRef.current) {
      window.clearTimeout(seekingTimeoutRef.current);
    }
    seekingTimeoutRef.current = window.setTimeout(() => {
      seekingRef.current = false;
      seekingTimeoutRef.current = null;
    }, 1000);
  };

  const sendChat = () => {
    if (!chatText.trim()) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setChatError('WebSocket не підключений — не можу надіслати повідомлення.');
      return;
    }
    const text = chatText.trim();
    ws.send(JSON.stringify({ type: 'chat.message', text }));
    setChatText('');
  };

  const sendReaction = (emoji: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'reaction.send', emoji }));
  };

  // 3) WebSocket — присутність (user_joined / user_left) + відтворення (initial_sync, pause, play)
  useEffect(() => {
    if (!roomId) return;

    const url = getRoomWebSocketUrl(roomId);
    const ws = new WebSocket(url);
    /** Binary кадри як ArrayBuffer — синхронний UTF-8 decode без перестановки черги з текстовими кадрами */
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    /** Строго FIFO: async Blob.decode не повинен випереджати наступний текстовий JSON */
    let inboundFifo: Promise<void> = Promise.resolve();

    ws.onopen = () => setWsStatus('open');
    ws.onclose = () => {
      if (wsRef.current === ws) wsRef.current = null;
      setWsStatus('closed');
      setLiveViewers([]);
    };
    ws.onerror = () => setWsStatus('error');
    ws.onmessage = (ev) => {
      inboundFifo = inboundFifo
        .then(async () => {
          const raw = await webSocketDataAsString(ev.data);
          if (raw == null) return;

          setLastWsMessages((prev) => [...prev.slice(-19), raw]);

          try {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.type === 'sync_rules_updated') {
              setAnyoneCanControl(parsed.anyone_can_control);
              setAuthorizedControllers(parsed.authorized_users);
              return;
            }
          } catch {
            // Ignore JSON parse errors
          }

          const chat = parseChatWsMessage(raw);
          if (chat) {
            setChatMessages((prev) => {
              if (prev.some((p) => p.id === chat.id)) return prev;
              return [...prev, chat];
            });
            return;
          }

          const presence = parsePresenceWsMessage(raw);
          if (presence) {
            if (presence.type === 'user_joined') {
              setLiveViewers((prev) => {
                if (prev.some((p) => p.userId === presence.user_id)) return prev;
                return [...prev, { userId: presence.user_id, username: presence.username }];
              });
            } else {
              setLiveViewers((prev) => prev.filter((p) => p.username !== presence.username));
            }
            return;
          }

          const reactionEmoji = parseReactionWsMessage(raw);
          if (reactionEmoji != null) {
            const id = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
            const rightPct = 4 + Math.random() * 12;
            setFlyingReactions((prev) => [...prev, { id, emoji: reactionEmoji, rightPct }]);
            window.setTimeout(() => {
              setFlyingReactions((prev) => prev.filter((r) => r.id !== id));
            }, 2800);
            return;
          }

          const msg = parsePlaybackWsMessage(raw);
          if (msg == null) return;

          const ytPlayer = ytPlayerRef.current;
          if (ytPlayer && typeof ytPlayer.getPlayerState === 'function') {
            if (msg.type === 'initial_sync') {
              applyTimeAndPlayingYT(ytPlayer, msg.time, msg.is_playing);
              return;
            }
            if (msg.type === 'pause') {
              applyTimeAndPlayingYT(ytPlayer, msg.time, false);
              return;
            }
            if (msg.type === 'play') {
              applyTimeAndPlayingYT(ytPlayer, msg.time, true);
            }
            return;
          }

          const el = videoRef.current;
          if (msg.type === 'initial_sync') {
            if (!el) {
              pendingInitialRef.current = { time: msg.time, is_playing: msg.is_playing };
            } else {
              applyTimeAndPlaying(el, msg.time, msg.is_playing);
            }
            return;
          }
          if (!el) return;

          if (msg.type === 'pause') {
            applyTimeAndPlaying(el, msg.time, false);
            return;
          }
          if (msg.type === 'play') {
            applyTimeAndPlaying(el, msg.time, true);
          }
        })
        .catch(() => {});
    };

    return () => {
      inboundFifo = Promise.resolve();
      playbackSeekCleanupRef.current?.();
      playbackSeekCleanupRef.current = null;
      wsRef.current = null;
      pendingInitialRef.current = null;
      remoteSeekRef.current = false;
      setLiveViewers([]);
      ws.onopen = null;
      ws.onclose = null;
      ws.onerror = null;
      ws.onmessage = null;
      ws.close();
    };
  }, [roomId]);

  // 4) Відстеження перегляду (плагін activity)
  useEffect(() => {
    if (!roomId || !roomMovie || !token) return;

    let lastActiveTime = Date.now();
    const interval = setInterval(() => {
      const el = videoRef.current;
      const isPlaying = roomMovie.video_type === 'YOUTUBE'
        ? (ytPlayerRef.current && typeof ytPlayerRef.current.getPlayerState === 'function' && ytPlayerRef.current.getPlayerState() === 1)
        : !!(el && !el.paused && !el.ended && el.readyState >= 2);

      if (isPlaying) {
        const now = Date.now();
        const deltaSeconds = Math.round((now - lastActiveTime) / 1000);
        if (deltaSeconds >= 5 && deltaSeconds <= 20) {
          recordActivity(roomMovie.id || roomId, roomId, deltaSeconds)
            .catch((e) => console.error('Помилка запису активності:', e));
        }
        lastActiveTime = now;
      } else {
        lastActiveTime = Date.now();
      }
    }, 10000);

    return () => {
      clearInterval(interval);
    };
  }, [roomId, roomMovie, token]);

  if (!roomId) {
    return (
      <div className="min-h-screen bg-slate-950 p-6 text-slate-100">
        <p>Некоректне посилання кімнати.</p>
        <Link to="/" className="text-sky-400 underline">
          На головну
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
        <div className="min-w-0">
          <p className="text-sm text-slate-400">Кімната</p>
          {roomLoading ? (
            <p className="text-slate-500">Завантаження…</p>
          ) : roomError ? (
            <p className="text-amber-300/90">Назву з ядра не взято</p>
          ) : (
            <p className="truncate font-semibold">{displayName}</p>
          )}
          <p className="mt-0.5 font-mono text-xs text-slate-500">{roomId}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {roomDetail != null && !roomLoading && (
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${
              canControl
                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
            }`}>
              {isOwner 
                ? 'Пульт: власник' 
                : canControl 
                  ? 'Пульт: співавтор' 
                  : 'Режим глядача'
              }
            </span>
          )}
          <span
            className={
              wsStatus === 'open'
                ? 'text-sm text-emerald-400'
                : wsStatus === 'connecting'
                  ? 'text-sm text-amber-300'
                  : 'text-sm text-slate-500'
            }
          >
            {wsStatus === 'open' && 'WebSocket: з’єднано'}
            {wsStatus === 'connecting' && 'WebSocket: з’єднання…'}
            {wsStatus === 'closed' && 'WebSocket: закрито'}
            {wsStatus === 'error' && 'WebSocket: помилка'}
          </span>
          <Link
            to="/"
            className="rounded-full border border-white/15 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"
          >
            На головну
          </Link>
        </div>
      </header>

      {roomError && (
        <div className="border-b border-red-500/20 bg-red-500/10 px-6 py-3 text-sm text-red-200">
          {roomError}
        </div>
      )}

      <div className="mx-auto max-w-6xl gap-6 px-6 py-6 lg:grid lg:grid-cols-3">
        <div className="mb-6 space-y-3 lg:col-span-2">
          {movieLoading ? (
            <div className="flex aspect-video w-full items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/30 text-slate-500">
              Завантаження відео (плагін)…
            </div>
          ) : movieError && !roomMovie ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-center text-amber-100/90">
              <p>{movieError}</p>
            </div>
          ) : roomMovie ? (
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black shadow-xl">
              {!canControl && (
                <div 
                  className="absolute inset-0 z-20 bg-transparent cursor-not-allowed pointer-events-auto"
                  title="Керування відтворенням обмежено"
                />
              )}
              {roomMovie.video_type === 'YOUTUBE' ? (
                <div className="relative aspect-video w-full bg-black">
                  <YTPlayerContainer />
                </div>
              ) : (
                <video
                  key={roomMovie.video_file ?? undefined}
                  ref={videoRef}
                  src={roomMovie.video_file ?? undefined}
                  poster={roomMovie.poster ?? undefined}
                  controls={canControl}
                  className="aspect-video w-full object-contain"
                  playsInline
                  onLoadedMetadata={onVideoMetadata}
                  onPlay={onVideoPlay}
                  onPause={onVideoPause}
                  onSeeking={onVideoSeeking}
                  onSeeked={onVideoSeeked}
                />
              )}
              {/* Flying reactions container */}
              <div
                className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
                aria-hidden
              >
                {flyingReactions.map((r) => (
                  <span
                    key={r.id}
                    className="room-reaction-fly absolute bottom-16 select-none text-2xl drop-shadow-lg md:text-3xl"
                    style={{ right: `${r.rightPct}%` }}
                  >
                    {r.emoji}
                  </span>
                ))}
              </div>
              <p className="border-t border-white/10 px-4 py-2 text-sm text-slate-400">
                {roomMovie.title}
              </p>
            </div>
          ) : null}
        </div>

        <aside className="space-y-4 lg:col-span-1">
          {isOwner && (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <h2 className="text-xs font-medium uppercase tracking-wide text-slate-500 mb-3">Налаштування відтворення</h2>
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={anyoneCanControl}
                  onChange={(e) => void handleToggleAnyoneCanControl(e.target.checked)}
                  disabled={rulesLoading}
                  className="mt-1 h-4 w-4 rounded border-white/15 bg-black/30 text-sky-600 focus:ring-sky-500 focus:ring-offset-slate-950"
                />
                <div className="text-sm">
                  <p className="font-medium text-slate-200">Спільне керування</p>
                  <p className="text-xs text-slate-400">Дозволити всім учасникам ставити на паузу та перемотувати відео</p>
                </div>
              </label>
            </div>
          )}

          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <h2 className="text-xs font-medium uppercase tracking-wide text-slate-500">Глядачі онлайн (WS)</h2>
            {wsStatus === 'open' && liveViewers.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">Ніхто ще не зайшов або очікуйте user_joined…</p>
            )}
            {liveViewers.length > 0 && (
              <div className="mt-3 space-y-2">
                {liveViewers.map((v) => {
                  const isViewerOwner = v.userId === roomDetail?.creator;
                  const hasIndividualControl = authorizedControllers.some((c) => c.userId === v.userId);
                  return (
                    <div key={v.userId} className="flex items-center justify-between rounded-xl bg-black/25 p-2 transition hover:bg-black/40">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-inner"
                          style={{ background: `hsl(${(v.userId * 47) % 360} 50% 42%)` }}
                        >
                          {(v.username.trim().charAt(0) || '?').toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-200">{v.username}</p>
                          <p className="text-[10px] text-slate-500">
                            {isViewerOwner ? 'Власник' : hasIndividualControl ? 'Має пульт' : 'Глядач'}
                          </p>
                        </div>
                      </div>
                      
                      {isOwner && !isViewerOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            if (hasIndividualControl) {
                              void handleRevokeControl(v.userId);
                            } else {
                              void handleGrantControl(v.userId);
                            }
                          }}
                          className={`rounded-lg px-2 py-1 text-xs font-medium transition ${
                            hasIndividualControl
                              ? 'bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                              : 'bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                          }`}
                        >
                          {hasIndividualControl ? '🚫 Забрати' : '🎮 Дозволити'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {wsStatus !== 'open' && (
              <p className="mt-2 text-sm text-slate-500">Підключіть WebSocket — список оновлюватиметься в реальному часі.</p>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <h2 className="text-xs font-medium uppercase tracking-wide text-slate-500">Чат</h2>

            {chatLoading ? (
              <div className="py-8 text-center text-sm text-slate-500">Завантаження…</div>
            ) : chatError ? (
              <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {chatError}
              </div>
            ) : (
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-3 lg:max-h-80">
                {chatMessages.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">Поки що повідомлень немає.</p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="flex gap-2">
                      <div
                        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                        style={{ background: `hsl(${(String(m.username).length * 41) % 360} 55% 40%)` }}
                        title={m.username}
                      >
                        {(m.username.trim().charAt(0) || '?').toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-medium text-slate-200">{m.username}</span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(m.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-100/90">{m.text}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatBottomRef} />
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
              <span className="w-full text-[11px] uppercase tracking-wide text-slate-500">Реакції</span>
              {REACTION_EMOJI_PRESETS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  title={emoji}
                  disabled={wsStatus !== 'open'}
                  onClick={() => sendReaction(emoji)}
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xl leading-none transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendChat();
                  }
                }}
                placeholder={wsStatus === 'open' ? 'Напишіть повідомлення…' : 'Немає з’єднання…'}
                disabled={wsStatus !== 'open'}
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="button"
                onClick={sendChat}
                disabled={wsStatus !== 'open' || !chatText.trim()}
                className="shrink-0 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60 sm:px-5"
              >
                Надіслати
              </button>
            </div>
          </div>
        </aside>
      </div>

      <div className="mx-auto max-w-6xl px-6 pb-8">
        <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
          <h2 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Повідомлення з сокета
          </h2>
          {lastWsMessages.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              Поки що не надходило жодного кадру (або сервер шле не UTF-8 / не підтримуваний формат).
            </p>
          ) : (
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto font-mono text-[11px] leading-relaxed text-slate-300 break-all">
              {lastWsMessages.map((m, i) => (
                <li key={`ws-raw-${i}`}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
