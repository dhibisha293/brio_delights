import { getVapidPublicKey, subscribePush, isOpenOrder, Order } from "./api";
import { formatTime12h } from "./orderMessages";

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

const MAX_LINES = 5;
const OVERDUE_DAYS = 14;

function localKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ddmm(key: string): string {
  return `${key.slice(8, 10)}-${key.slice(5, 7)}`;
}

/**
 * Reminder naming each open order: who it is for, what, and when it is due.
 * Same wording as the server's push reminder (backend _reminder_message).
 */
export function buildOrderReminder(orders: Order[], now = new Date()): { title: string; body: string } | null {
  const today = localKey(now);
  const tom = new Date(now);
  tom.setDate(tom.getDate() + 1);
  const tomorrow = localKey(tom);
  const oldest = new Date(now);
  oldest.setDate(oldest.getDate() - OVERDUE_DAYS);
  const oldestKey = localKey(oldest);

  const open = orders.filter(isOpenOrder);
  const due = (o: Order) => (o.delivery_date || "").slice(0, 10);
  const overdue = open.filter((o) => due(o) && due(o) < today && due(o) >= oldestKey).sort((a, b) => due(a).localeCompare(due(b)));
  const dueToday = open
    .filter((o) => due(o) === today)
    .sort((a, b) => (a.delivery_time || "99").localeCompare(b.delivery_time || "99"));
  const at = (o: Order) => (o.delivery_time ? ` ${formatTime12h(o.delivery_time)}` : "");
  const dueTomorrow = open.filter((o) => due(o) === tomorrow);
  if (overdue.length + dueToday.length + dueTomorrow.length === 0) return null;

  const describe = (o: Order) => {
    const extra = [o.flavour, o.quantity].map((x) => (x || "").trim()).filter(Boolean).join(", ");
    return `${(o.customer_name || "Customer").trim()} — ${(o.product_name || "Order").trim()}${extra ? ` (${extra})` : ""}`;
  };

  let lines = [
    ...overdue.map((o) => `⚠ Overdue since ${ddmm(due(o))}: ${describe(o)}`),
    ...dueToday.map((o) => `Today${at(o)}: ${describe(o)}`),
    ...dueTomorrow.map((o) => `Tomorrow (${ddmm(tomorrow)})${at(o)}: ${describe(o)}`),
  ];
  if (lines.length > MAX_LINES) {
    const more = lines.length - (MAX_LINES - 1);
    lines = [...lines.slice(0, MAX_LINES - 1), `+${more} more — open the app to see all`];
  }

  const counts = [
    overdue.length ? `${overdue.length} overdue` : "",
    dueToday.length ? `${dueToday.length} due today` : "",
    dueTomorrow.length ? `${dueTomorrow.length} due tomorrow` : "",
  ].filter(Boolean);
  return { title: `Pending orders: ${counts.join(", ")}`, body: lines.join("\n") };
}
