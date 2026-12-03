import type {
  AppNotification,
  AuthSession,
  NotificationRoute,
} from "../types";

const API_BASE = "/api/notifications";

interface NotificationResponse {
  notifications: AppNotification[];
  unreadCount: number;
  pushEnabled: boolean;
  subscriptionIds: string[];
  vapidConfigured: boolean;
}

async function request<T>(
  path: string,
  session: AuthSession,
  method: "GET" | "POST" | "DELETE" = "GET",
  body?: unknown
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${session.token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as
    | { error?: string }
    | T
    | null;
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String(payload.error)
        : "Không thực hiện được thao tác thông báo.";
    throw new Error(message);
  }
  return payload as T;
}

export async function getNotifications(
  session: AuthSession
): Promise<NotificationResponse> {
  return request<NotificationResponse>("", session);
}

export async function getVapidPublicKey(): Promise<string | null> {
  const response = await fetch(`${API_BASE}/vapid-public-key`);
  const payload = (await response.json()) as { publicKey?: unknown };
  if (!response.ok) {
    throw new Error("Không tải được khóa đăng ký thông báo.");
  }
  return typeof payload.publicKey === "string" ? payload.publicKey : null;
}

export async function savePushSubscription(
  session: AuthSession,
  subscription: PushSubscriptionJSON
): Promise<void> {
  await request("/subscriptions", session, "POST", { subscription });
}

export async function deletePushSubscription(
  session: AuthSession,
  endpoint: string
): Promise<void> {
  await request("/subscriptions", session, "DELETE", { endpoint });
}

export async function markNotificationRead(
  session: AuthSession,
  id: string
): Promise<void> {
  await request(`/${encodeURIComponent(id)}/read`, session, "POST", {});
}

export async function markAllNotificationsRead(
  session: AuthSession
): Promise<void> {
  await request("/read-all", session, "POST", {});
}

export async function sendTestNotification(session: AuthSession): Promise<void> {
  await request("/test", session, "POST", {});
}

export async function runNotificationChecks(session: AuthSession): Promise<number> {
  const result = await request<{ created: number }>("/run", session, "POST", {});
  return result.created;
}

export function dispatchNotificationRoute(route: NotificationRoute): void {
  window.dispatchEvent(
    new CustomEvent<NotificationRoute>("la-ban:open-notification", {
      detail: route,
    })
  );
}
