import { createContext, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";

export const origin = (
  process.env.EXPO_PUBLIC_API_URL ??
  (__DEV__
    ? Platform.OS === "android"
      ? "http://10.0.2.2:3001"
      : "http://127.0.0.1:3001"
    : "")
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface Api {
  <T>(
    path: string,
    options?: { body?: unknown; signal?: AbortSignal },
  ): Promise<T>;
}

export function client(token?: string, unauthorized?: () => void): Api {
  return async <T>(
    path: string,
    options?: { body?: unknown; signal?: AbortSignal },
  ) => {
    if (!origin || (!__DEV__ && !origin.startsWith("https://"))) {
      throw new Error("Configure an HTTPS GramSupply server for this build.");
    }
    const url = new URL(path, origin);
    if (url.origin !== new URL(origin).origin)
      throw new Error("Invalid GramSupply endpoint.");
    if (options?.signal?.aborted) throw new Error("Request cancelled.");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    options?.signal?.addEventListener("abort", cancel, { once: true });
    const deadline = setTimeout(cancel, 20_000);
    let response;
    let payload;
    try {
      response = await fetch(url.toString(), {
        method: options?.body === undefined ? "GET" : "POST",
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options?.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body:
          options?.body === undefined
            ? undefined
            : JSON.stringify(options.body),
        credentials: "omit",
        signal: controller.signal,
      });
      payload = await response.json().catch(() => null);
    } catch (error) {
      if (options?.signal?.aborted) throw error;
      throw new Error(
        "Could not reach GramSupply. Check your connection and server address.",
      );
    } finally {
      clearTimeout(deadline);
      options?.signal?.removeEventListener("abort", cancel);
    }
    if (response.status === 401 && token) unauthorized?.();
    if (!response.ok || !payload?.success) {
      throw new ApiError(
        payload?.error?.message ?? "GramSupply could not complete the request.",
        response.status,
      );
    }
    return payload.data as T;
  };
}

export type Role = "SHOPKEEPER" | "WHOLESALER" | "DELIVERY_PERSON" | "ADMIN";
export type Account = {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: Role;
  };
  methods: { cash: boolean; simulator: boolean; webOnline?: boolean };
};
export const Session = createContext<{
  api: Api;
  account: Account;
  token: string;
} | null>(null);
export function useSession() {
  const session = useContext(Session);
  if (!session) throw new Error("Sign-in is required.");
  return session;
}

export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export function useData<T>(path: string | null) {
  const { api } = useSession();
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  const key = `${path}:${version}`;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, data });
      },
      (error) => {
        if (!controller.signal.aborted)
          setState({ key, error: errorText(error) });
      },
    );
    return () => controller.abort();
  }, [api, key, path]);
  return {
    data: state?.key === key ? state.data : undefined,
    error: state?.key === key ? state.error : undefined,
    loading: !!path && state?.key !== key,
    reload: () => setVersion((value) => value + 1),
  };
}
