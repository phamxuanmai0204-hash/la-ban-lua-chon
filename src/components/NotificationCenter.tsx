import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Loader2,
  Send,
  X,
} from "lucide-react";
import type { AppNotification, AuthSession } from "../types";
import {
  deletePushSubscription,
  dispatchNotificationRoute,
  getNotifications,
  getVapidPublicKey,
  markAllNotificationsRead,
  markNotificationRead,
  runNotificationChecks,
  savePushSubscription,
  sendTestNotification,
} from "../services/notifications";
import { PWAInstallButton } from "./PWAInstallButton";

interface NotificationCenterProps {
  session: AuthSession | null;
  offline: boolean;
}

interface NotificationState {
  notifications: AppNotification[];
  unreadCount: number;
  pushEnabled: boolean;
  subscriptionIds: string[];
  vapidConfigured: boolean;
}

const EMPTY_STATE: NotificationState = {
  notifications: [],
  unreadCount: 0,
  pushEnabled: false,
  subscriptionIds: [],
  vapidConfigured: false,
};

function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

function decodeBase64Url(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

async function subscriptionId(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(endpoint)
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function isInstalledOnIOS(): boolean {
  const browserNavigator = navigator as Navigator & { standalone?: boolean };
  return (
    browserNavigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

function permissionText(): string {
  if (!isPushSupported()) return "Thiết bị hoặc trình duyệt chưa hỗ trợ Web Push.";
  if (Notification.permission === "denied") {
    return "Thông báo đang bị chặn trong cài đặt trình duyệt.";
  }
  if (Notification.permission === "default") {
    return "Chưa cấp quyền thông báo cho trình duyệt.";
  }
  return "Trình duyệt đã cấp quyền thông báo.";
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  session,
  offline,
}) => {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(EMPTY_STATE);
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const roleLabel = useMemo(() => {
    switch (session?.user.role) {
      case "teacher":
        return "Giáo viên";
      case "parent":
        return "Phụ huynh";
      case "student":
        return "Học sinh";
      default:
        return "";
    }
  }, [session?.user.role]);

  const refresh = useCallback(async () => {
    if (!session || offline) return;
    setLoading(true);
    try {
      let localSubscription: PushSubscription | null = null;
      if (isPushSupported()) {
        const registration = await navigator.serviceWorker.ready;
        localSubscription = await registration.pushManager.getSubscription();
      }
      const next = await getNotifications(session);
      setState(next);
      setDeviceSubscribed(
        Boolean(
          localSubscription &&
            next.subscriptionIds.includes(
              await subscriptionId(localSubscription.endpoint)
            )
        )
      );
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Không tải được thông báo."
      );
    } finally {
      setLoading(false);
    }
  }, [offline, session]);

  useEffect(() => {
    if (!session || offline) {
      setState(EMPTY_STATE);
      setDeviceSubscribed(false);
      return;
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 60_000);
    const handleFocus = () => void refresh();
    window.addEventListener("focus", handleFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [offline, refresh, session]);

  const handleEnable = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (offline) {
        throw new Error("Hãy kết nối mạng và đồng bộ tài khoản trước khi bật thông báo.");
      }
      if (!isPushSupported()) {
        throw new Error("Web Push cần HTTPS và trình duyệt hỗ trợ Service Worker.");
      }
      if (
        /iPhone|iPad|iPod/i.test(navigator.userAgent) &&
        !isInstalledOnIOS()
      ) {
        throw new Error(
          "Trên iPhone/iPad, hãy thêm ứng dụng vào Màn hình chính rồi mở ứng dụng đó để bật thông báo."
        );
      }
      if (!state.vapidConfigured) {
        throw new Error("Máy chủ chưa cấu hình khóa Web Push VAPID.");
      }
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Bạn chưa cấp quyền thông báo cho trình duyệt.");
      }
      const publicKey = await getVapidPublicKey();
      if (!publicKey) {
        throw new Error("Máy chủ chưa cung cấp khóa Web Push.");
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeBase64Url(publicKey),
        }));
      await savePushSubscription(session, subscription.toJSON());
      setDeviceSubscribed(true);
      setMessage("Đã bật thông báo trên thiết bị này.");
      await refresh();
    } catch (enableError) {
      setError(
        enableError instanceof Error
          ? enableError.message
          : "Không bật được thông báo trên thiết bị."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (!isPushSupported()) return;
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await deletePushSubscription(session, subscription.endpoint);
        await subscription.unsubscribe();
      }
      setDeviceSubscribed(false);
      setMessage("Đã tắt thông báo trên thiết bị này.");
      await refresh();
    } catch (disableError) {
      setError(
        disableError instanceof Error
          ? disableError.message
          : "Không tắt được thông báo trên thiết bị."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleNotificationClick = async (item: AppNotification) => {
    if (!session) return;
    if (!item.readAt) {
      try {
        await markNotificationRead(session, item.id);
        setState((current) => ({
          ...current,
          unreadCount: Math.max(0, current.unreadCount - 1),
          notifications: current.notifications.map((notification) =>
            notification.id === item.id
              ? { ...notification, readAt: new Date().toISOString() }
              : notification
          ),
        }));
      } catch (readError) {
        setError(
          readError instanceof Error
            ? readError.message
            : "Không cập nhật được trạng thái đã đọc."
        );
      }
    }
    setOpen(false);
    dispatchNotificationRoute(item.route);
  };

  const handleReadAll = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      await markAllNotificationsRead(session);
      const readAt = new Date().toISOString();
      setState((current) => ({
        ...current,
        unreadCount: 0,
        notifications: current.notifications.map((item) => ({
          ...item,
          readAt: item.readAt ?? readAt,
        })),
      }));
    } catch (readError) {
      setError(
        readError instanceof Error
          ? readError.message
          : "Không cập nhật được trạng thái đã đọc."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      await sendTestNotification(session);
      setMessage("Đã gửi thông báo thử.");
      await refresh();
    } catch (testError) {
      setError(
        testError instanceof Error
          ? testError.message
          : "Không gửi được thông báo thử."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRunChecks = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const created = await runNotificationChecks(session);
      setMessage(`Đã kiểm tra xong, tạo ${created} thông báo mới.`);
      await refresh();
    } catch (runError) {
      setError(
        runError instanceof Error
          ? runError.message
          : "Không chạy được lượt kiểm tra thông báo."
      );
    } finally {
      setBusy(false);
    }
  };

  if (!session) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {open && (
        <section
          aria-label="Trung tâm thông báo"
          className="absolute bottom-14 right-0 flex max-h-[calc(100dvh-6rem)] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#17222C]"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <div>
              <h2 className="font-bold">Trung tâm thông báo</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tài khoản {roleLabel} · giờ Việt Nam (UTC+7)
              </p>
            </div>
            <button
              type="button"
              aria-label="Đóng trung tâm thông báo"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-start gap-2 text-xs">
              {deviceSubscribed ? (
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {deviceSubscribed
                    ? "Thông báo đã bật trên thiết bị này"
                    : "Thông báo chưa bật trên thiết bị này"}
                </p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                  {permissionText()}
                </p>
              </div>
            </div>
            {!deviceSubscribed && state.pushEnabled && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tài khoản này đã bật thông báo trên một thiết bị khác.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {deviceSubscribed ? (
                <button
                  type="button"
                  disabled={busy || offline}
                  onClick={() => void handleDisable()}
                  className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold disabled:opacity-50 dark:border-slate-700"
                >
                  Tắt trên thiết bị này
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || offline || !state.vapidConfigured}
                  onClick={() => void handleEnable()}
                  className="min-h-9 rounded-lg bg-[#133C42] px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "Đang thiết lập…" : "Bật thông báo trên thiết bị này"}
                </button>
              )}
              <PWAInstallButton compact />
            </div>
            {offline && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Cần kết nối máy chủ để đăng ký thiết bị nhận thông báo.
              </p>
            )}
            {!state.vapidConfigured && !offline && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Máy chủ chưa cấu hình VAPID; thông báo trong ứng dụng vẫn hoạt
                động, còn gửi ra điện thoại cần khóa này.
              </p>
            )}
            {/iPhone|iPad|iPod/i.test(navigator.userAgent) && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                iPhone/iPad: cần iOS/iPadOS 16.4+, mở bằng Safari, thêm vào Màn
                hình chính rồi cấp quyền trong ứng dụng đã cài.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || offline}
                onClick={() => void handleTest()}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold disabled:opacity-50 dark:border-slate-700"
              >
                <Send className="h-3.5 w-3.5" />
                Gửi thông báo thử
              </button>
              {session.user.role === "teacher" && (
                <button
                  type="button"
                  disabled={busy || offline}
                  onClick={() => void handleRunChecks()}
                  className="min-h-8 rounded-lg border border-slate-300 px-2.5 text-xs font-semibold disabled:opacity-50 dark:border-slate-700"
                >
                  Kiểm tra thông báo hôm nay
                </button>
              )}
            </div>
          </div>

          {(error || message) && (
            <p
              role={error ? "alert" : "status"}
              className={`px-4 pt-3 text-xs ${
                error
                  ? "text-rose-700 dark:text-rose-300"
                  : "text-emerald-700 dark:text-emerald-300"
              }`}
            >
              {error || message}
            </p>
          )}

          <div className="flex items-center justify-between px-4 pt-3">
            <h3 className="text-sm font-bold">
              Gần đây {state.unreadCount > 0 ? `(${state.unreadCount} chưa đọc)` : ""}
            </h3>
            {state.unreadCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReadAll()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#9D2950] disabled:opacity-50 dark:text-[#EA9AB2]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Đọc tất cả
              </button>
            )}
          </div>
          <div className="min-h-20 overflow-y-auto p-2">
            {loading && state.notifications.length === 0 ? (
              <div className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải…
              </div>
            ) : state.notifications.length === 0 ? (
              <p className="p-5 text-center text-sm text-slate-500">
                Chưa có thông báo nào.
              </p>
            ) : (
              state.notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleNotificationClick(item)}
                  className={`mb-1 w-full rounded-xl p-3 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${
                    item.readAt ? "" : "bg-[#B3DEE2]/15"
                  }`}
                >
                  <span className="flex items-start gap-2">
                    {item.readAt ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#E27396]" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[10px] text-slate-500">
                        {formatTime(item.createdAt)}
                      </span>
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
      )}

      <button
        type="button"
        aria-label={`Mở trung tâm thông báo${state.unreadCount ? `, ${state.unreadCount} chưa đọc` : ""}`}
        aria-expanded={open}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void refresh();
        }}
        className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[#133C42] text-white shadow-lg transition-transform hover:scale-105"
      >
        {open ? <X className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
        {state.unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#E27396] px-1 text-[10px] font-bold text-[#1D1519]">
            {state.unreadCount > 99 ? "99+" : state.unreadCount}
          </span>
        )}
      </button>
    </div>
  );
};
