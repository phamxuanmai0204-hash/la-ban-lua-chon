self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data?.text() ?? "" };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || "La Bàn Lựa Chọn", {
      body: payload.body || "Bạn có thông báo mới.",
      icon: payload.icon || "/pwa-192x192.png",
      badge: payload.badge || "/pwa-192x192.png",
      tag: payload.tag,
      data: payload.data || { url: "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification.data?.url || "/";
  const targetUrl = new URL(rawUrl, self.location.origin);
  if (targetUrl.origin !== self.location.origin) {
    targetUrl.href = self.location.origin;
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(
      async (windowClients) => {
        const existing = windowClients.find(
          (client) => new URL(client.url).origin === self.location.origin
        );
        if (existing) {
          const navigated = await existing.navigate(targetUrl.href);
          await (navigated || existing).focus();
          return;
        }
        await self.clients.openWindow(targetUrl.href);
      }
    )
  );
});
