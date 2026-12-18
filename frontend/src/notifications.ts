import { getVapidPublicKey, subscribePush } from "./api";

const ENABLED_KEY = "brio_notifications_enabled";

/** Mirrors the "Enable order notifications" setting so pages can check it without a request. */
export function setNotificationsEnabledFlag(enabled: boolean) {
  localStorage.setItem(ENABLED_KEY, enabled ? "true" : "false");
}

export function notificationsEnabled(): boolean {
  return localStorage.getItem(ENABLED_KEY) !== "false";
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) await navigator.serviceWorker.register("/sw.js");
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

/**
 * Shows a notification. Android Chrome and installed PWAs throw
 * "Illegal constructor" for `new Notification()`, so go through the
 * service worker first and only fall back to the constructor on desktop.
 */
export async function showLocalNotification(title: string, options: NotificationOptions = {}) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const opts: NotificationOptions = { icon: "/logo-192.jpg", badge: "/logo-192.jpg", ...options };
  const reg = await getRegistration();
  if (reg) {
    try {
      await reg.showNotification(title, opts);
      return;
    } catch {
      // fall through to the constructor
    }
  }
  try {
    new Notification(title, opts);
  } catch {
    // not supported here
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * Asks for permission, subscribes this device to Web Push and registers the
 * subscription with the backend so /push/send-reminders can reach it.
 */
export async function enablePushNotifications(): Promise<void> {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    throw new Error("Notifications are not supported on this browser.");
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    throw new Error("Notification permission was denied. Allow it in your browser's site settings.");
  }

  const reg = await getRegistration();
  if (!reg || !("pushManager" in reg)) {
    throw new Error("Push is not supported here. On iPhone, add the app to your Home Screen first.");
  }

  const { public_key } = await getVapidPublicKey();
  if (!public_key) {
    throw new Error("The server has no VAPID_PUBLIC_KEY configured.");
  }
  const appKey = urlBase64ToUint8Array(public_key);

  let sub = await reg.pushManager.getSubscription();
  // A subscription made with a different key can't be reused.
  if (sub) {
    const existingKey = sub.options.applicationServerKey;
    const same =
      existingKey &&
      new Uint8Array(existingKey).length === appKey.length &&
      new Uint8Array(existingKey).every((b, i) => b === appKey[i]);
    if (!same) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appKey as BufferSource,
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error("The browser returned an incomplete push subscription.");
  }
  await subscribePush({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
  setNotificationsEnabledFlag(true);

  await showLocalNotification("Brio Delights", {
    body: "Order & delivery notifications are now active!",
  });
}
