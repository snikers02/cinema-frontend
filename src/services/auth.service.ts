import api from '../api/axios';
import { API_PREFIX } from '../config/api';
import type {
  LoginPayload,
  RegisterPayload,
  RegisterResponse,
  TokenPair,
} from '../types/auth';
import axios, { type AxiosError } from 'axios';

function isAxiosError(e: unknown): e is AxiosError<{ detail?: string; [k: string]: unknown }> {
  return axios.isAxiosError(e);
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error)) {
    const data = error.response?.data;
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object') {
      if ('detail' in data && typeof data.detail === 'string') return data.detail;
      const firstKey = Object.keys(data)[0];
      const val = firstKey ? (data as Record<string, unknown>)[firstKey] : undefined;
      if (Array.isArray(val) && val[0]) return String(val[0]);
      if (typeof val === 'string') return val;
    }
    return error.message || fallback;
  }
  if (error instanceof Error) return error.message;
  return fallback;
}

export async function registerUser(payload: RegisterPayload): Promise<RegisterResponse> {
  const { data } = await api.post<RegisterResponse>(`${API_PREFIX}/register/`, payload);
  return data;
}

export async function loginWithPassword(payload: LoginPayload): Promise<TokenPair> {
  const { data } = await api.post<TokenPair>(`${API_PREFIX}/login/`, payload);
  return data;
}
