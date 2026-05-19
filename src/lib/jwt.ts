/** Дістає id користувача з access JWT (SimpleJWT / кастомні клейми) */
export function getUserIdFromAccessToken(accessToken: string): number | null {
  try {
    const part = accessToken.split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(json) as Record<string, unknown>;
    const raw = payload.user_id ?? payload.id ?? payload.sub;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && /^\d+$/.test(raw)) return Number(raw);
    return null;
  } catch {
    return null;
  }
}
