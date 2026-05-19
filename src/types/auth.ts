/** Тіло реєстрації (відповідає Django RegisterSerializer) */
export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
}

/** JWT від SimpleJWT (login / refresh) */
export interface TokenPair {
  access: string;
  refresh: string;
}

/** Відповідь після створення користувача */
export interface RegisterResponse {
  id: number;
  username: string;
  email: string;
}

export interface LoginPayload {
  username: string;
  password: string;
}

export interface AuthUser {
  id: number;
  username: string;
  email: string;
}
