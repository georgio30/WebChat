import axios from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { API_URL } from "../config";
import { endSession, hasSession, refreshSession } from "./session";

const api = axios.create({
  baseURL: `${API_URL}/api`,
  // Send the httpOnly auth cookies with every request
  withCredentials: true,
});

// A 401 from these means a wrong password etc., not an expired session
const AUTH_ROUTES = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

// The access token expired: refresh it once and replay the request.
// If the session itself is over, log out.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config as RetriableConfig | undefined;

    if (
      !axios.isAxiosError(error) ||
      error.response?.status !== 401 ||
      !config ||
      config._retried ||
      AUTH_ROUTES.some((route) => config.url?.startsWith(route)) ||
      !hasSession()
    ) {
      return Promise.reject(error);
    }

    const result = await refreshSession();

    if (result === "ok") {
      config._retried = true;
      return api(config);
    }

    if (result === "ended") {
      endSession("expired");
    }

    return Promise.reject(error);
  }
);

export default api;
