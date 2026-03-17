export type DevUser = {
  id: string;
  email: string;
  username: string;
};

const DEV_USER_STORAGE_KEY = "dev_user";

export function getCurrentUser(): DevUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(DEV_USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DevUser;
  } catch {
    window.localStorage.removeItem(DEV_USER_STORAGE_KEY);
    return null;
  }
}

export function requireUser(): DevUser {
  const user = getCurrentUser();
  if (user) return user;
  if (typeof window !== "undefined") {
    window.location.replace("/account");
  }
  throw new Error("Missing development user.");
}

export function logout() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DEV_USER_STORAGE_KEY);
  window.location.replace("/account");
}
