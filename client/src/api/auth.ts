import axios from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import api from "./axios";
import { ME_QUERY_KEY, hasSession, logout, scheduleRefresh, startSession } from "./session";

export interface User {
  id: number;
  username: string;
  email: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

// The tokens themselves arrive as httpOnly cookies, never in the body
interface LoginResponse {
  status: "success";
  message: string;
  accessExpiresAt: string;
  user: User;
}

interface ValidationError {
  msg: string;
  path: string;
}

// Shape of the error bodies sent by authController
interface ApiErrorBody {
  status: "error";
  message?: string;
  errors?: ValidationError[];
}

interface MeResponse {
  status: "success";
  accessExpiresAt: string;
  user: User;
}

// The logged-in user, or null. Restores the session on page load via /me.
export function useCurrentUser() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      // Never logged in here: skip the request
      if (!hasSession()) {
        return null;
      }

      try {
        // An expired access token is refreshed by the axios interceptor
        const { data } = await api.get<MeResponse>("/auth/me");
        scheduleRefresh(data.accessExpiresAt);
        return data.user;
      } catch (error) {
        // The session is over: treat as logged out
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          return null;
        }
        throw error;
      }
    },
    retry: false,
    staleTime: Infinity,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const { data } = await api.post<LoginResponse>("/auth/login", input);
      return data;
    },
    onSuccess: (data) => {
      startSession(data.accessExpiresAt);
      queryClient.setQueryData(ME_QUERY_KEY, data.user);
    },
  });
}

export function useLogout() {
  const navigate = useNavigate();

  return async () => {
    await logout();
    navigate("/login", { replace: true });
  };
}

export function useRegister() {
  return useMutation({
    mutationFn: async (input: RegisterInput) => {
      const { data } = await api.post("/auth/register", input);
      return data;
    },
  });
}

// Turn an axios error into { general message, per-field messages }
export function parseApiError(error: unknown) {
  const fieldErrors: Record<string, string> = {};

  if (!axios.isAxiosError<ApiErrorBody>(error)) {
    return { message: "Something went wrong.", fieldErrors };
  }

  if (!error.response) {
    return { message: "Can't reach the server. Is it running?", fieldErrors };
  }

  const body = error.response.data;

  for (const err of body?.errors ?? []) {
    // Keep the first message for each field
    fieldErrors[err.path] ??= err.msg;
  }

  return { message: body?.message ?? "", fieldErrors };
}
