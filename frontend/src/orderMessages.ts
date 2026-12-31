import { formatDateDDMMYYYY } from "./api";

/** The fields the customer messages need from an order (saved or about to be saved). */
export type MessageOrder = {
  customer_name: string;
  product_name: string;
  flavour?: string | null;
  quantity: string;
  price: number;
  order_date?: string | null;
  delivery_date?: string | null;
  delivery_time?: string | null;
  status: string;
  payment_status: string;
  advance_amount?: number | null;
};

/** The bakery name of whoever is logged in (or the bakery an admin switched to). */
export function getBakeryName(): string {
  try {
    return JSON.parse(localStorage.getItem("brio_bakery_profile") || "{}").bakery_name || "Brio Delights";
  } catch {
    return "Brio Delights";
  }
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "16:30" → "4:30 PM". Leaves anything unexpected as typed. */
export function formatTime12h(time?: string | null): string {
  const m = /^(\d{1,2}):(\d{2})/.exec((time || "").trim());
  if (!m) return (time || "").trim();
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** "31-12-2026 at 4:30 PM", "31-12-2026", or "" when there is no date. */
export function formatDelivery(date?: string | null, time?: string | null): string {
  if (!date) return "";
  const t = formatTime12h(time);
  return `${formatDateDDMMYYYY(date)}${t ? ` at ${t}` : ""}`;
}

function amountLines(o: MessageOrder): string[] {
  const adv = o.advance_amount ?? 0;
  const bal = Math.max(0, o.price - adv);
  return [
    `Total: ${rupees(o.price)}`,
    ...(adv > 0 ? [`Advance Paid: ${rupees(adv)}`] : []),
    o.payment_status !== "Paid" ? `Balance Due: ${rupees(bal)}` : `Payment: Paid`,
  ];
}

export type ConfirmationItem = { product_name: string; flavour?: string | null; quantity: string; price: number };

/**
 * The order confirmation: every item, dates and amounts. Sent when an order is
 * created, and again with the edited details when an Order Confirmed order is edited.
 */
export function buildConfirmationMessage(
  o: Omit<MessageOrder, "product_name" | "flavour" | "quantity" | "price">,
  items: ConfirmationItem[],
  bakery = getBakeryName()
): string {
  const total = items.reduce((acc, it) => acc + (Number.isFinite(it.price) ? it.price : 0), 0);
  const adv = o.advance_amount ?? 0;
  const bal = Math.max(0, total - adv);
  const itemNames = items
    .map((it) => `${it.product_name}${it.flavour ? ` - ${it.flavour}` : ""} (${it.quantity})`)
    .join(", ");
  const when = formatDelivery(o.delivery_date, o.delivery_time);
  return [
    `Hello ${o.customer_name}! ✅`,
    `Your order is *${o.status}* in *${bakery}*.`,
    `Items: ${itemNames}`,
    ...(o.order_date ? [`Order Date: ${formatDateDDMMYYYY(o.order_date)}`] : []),
    ...(when ? [`Delivery: ${when}`] : []),
    `Total: ${rupees(total)}`,
    adv > 0 ? `Advance Paid: ${rupees(adv)}` : `Advance: Not Paid`,
    o.payment_status !== "Paid" ? `Balance Due: ${rupees(bal)}` : `Payment: Paid`,
    `Thank you for your order! ${when ? `Your order will be completed on *${when}*.` : "Your order will be completed as soon as possible."}`,
  ].join("\n");
}

/** Message sent after editing an order: chosen by the order's current status. */
export function buildStatusMessage(o: MessageOrder, bakery = getBakeryName()): string {
  const item = `${o.product_name} · ${o.quantity}`;
  const bal = Math.max(0, o.price - (o.advance_amount ?? 0));
  let lines: string[];

  switch (o.status) {
    case "Order Confirmed":
      // Same confirmation the customer got when the order was created, with the edited details.
      return buildConfirmationMessage(o, [o], bakery);
    case "Completed":
      lines = [
        `Hello ${o.customer_name}! ✨`,
        `Your order (${item}) is *Completed* at *${bakery}*!`,
        `Please come and pick up your order. Thank you!${o.payment_status !== "Paid" ? ` Balance due: *${rupees(bal)}*.` : ""} 🎂`,
      ];
      break;
    case "Delivered":
      lines =
        o.payment_status === "Paid"
          ? [
              `Thank you so much for ordering from *${bakery}*, ${o.customer_name}! 🎂`,
              `Your order (${item}) has been *Delivered* and payment (*${rupees(o.price)}*) is complete.`,
              `We hope you love every bite and look forward to serving you again!`,
            ]
          : [
              `Thank you for ordering from *${bakery}*, ${o.customer_name}!`,
              `Your order (${item}) has been *Delivered*.`,
              `Your payment is still pending — please pay the balance of *${rupees(bal)}* at your convenience. Thank you!`,
            ];
      break;
    case "Cancelled": {
      const adv = o.advance_amount ?? 0;
      lines = [
        `Hello ${o.customer_name},`,
        `Your order (${item}) at *${bakery}* has been *Cancelled*.`,
        ...(adv > 0 ? [`Advance paid: ${rupees(adv)}`] : []),
        `If you have any questions, please reply to this message. We hope to bake for you again soon!`,
      ];
      break;
    }
    default:
      lines = [
        `*${bakery} — Order Update*`,
        `Customer: ${o.customer_name}`,
        `Item: ${o.product_name} (${o.quantity})`,
        ...amountLines(o),
        `Status: ${o.status}`,
      ];
  }
  return lines.join("\n");
}
