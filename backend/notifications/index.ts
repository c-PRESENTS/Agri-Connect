import type { Order, Shipment, SupportTicket } from "@shared/schema";
import { deliverNotification } from "./delivery";

type NotifyChannel = "email" | "whatsapp" | "console";

interface NotifyParams {
  to: { email?: string; whatsapp?: string };
  subject: string;
  body: string;
  /** Optional short body (≤320 chars) used for SMS-style channels (WhatsApp). */
  shortBody?: string;
  shipment?: Shipment;
  whatsappPolicy?: { optedIn: boolean; lastInboundAt: string };
}

export async function notify(params: NotifyParams): Promise<{ channels: NotifyChannel[] }> {
  return deliverNotification(params);
}

export function buildShipmentBookedEmail(s: Shipment, publicTrackUrl: string): { subject: string; body: string; shortBody: string } {
  const itemsText = s.items.map((i) => `• ${i.quantity}× ${i.name} (${i.weightKg}kg)`).join("\n");
  const carrierLine = s.externalTrackingNumber
    ? `Carrier ref: ${s.externalTrackingNumber}${s.externalTrackingUrl ? ` (${s.externalTrackingUrl})` : ""}`
    : "";
  return {
    subject: `Shipment booked · Tracking ${s.trackingId}`,
    body: [
      `Hi ${s.drop.name},`,
      ``,
      `Your shipment has been booked with ${s.partnerName}.`,
      ``,
      `Tracking ID: ${s.trackingId}`,
      carrierLine,
      `Service: ${s.service.replace("_", " ")}`,
      `From: ${s.pickup.city}, ${s.pickup.postcode}`,
      `To:   ${s.drop.city}, ${s.drop.postcode}`,
      `Weight: ${s.weightKg.toFixed(1)} kg · Distance: ${s.distanceKm} km`,
      `Total: ${s.currency} ${s.price.toFixed(2)}`,
      ``,
      `Items:`,
      itemsText,
      ``,
      `Track your shipment live:`,
      publicTrackUrl,
      ``,
      `— AgriConnect Ship`,
    ].filter(Boolean).join("\n"),
    shortBody: `📦 ${s.partnerName} booked! Tracking ${s.trackingId}. Follow it live: ${publicTrackUrl}`,
  };
}

export function buildOrderConfirmationEmail(order: Order, ordersUrl: string): { subject: string; body: string; shortBody: string } {
  const items = order.items.map((item) => `• ${item.quantity}× ${item.productName}`).join("\n");
  const total = `${order.currency} ${order.total.toFixed(2)}`;
  return {
    subject: `Order confirmed · ${order.orderNumber}`,
    body: [`Hi ${order.buyerName || "there"},`, "", `We received your order ${order.orderNumber}.`, "", "Items:", items, "", `Total: ${total}`, `Payment status: ${order.paymentStatus}`, "", `View your order: ${ordersUrl}`, "", "— AgriConnect"].join("\n"),
    shortBody: `Order ${order.orderNumber} received. Total ${total}. View it: ${ordersUrl}`,
  };
}

/** Best-effort only: notification failures must never affect order creation. */
export function queueOrderConfirmation(order: Order, origin: string): void {
  if (!order.buyerEmail) return;
  const { subject, body, shortBody } = buildOrderConfirmationEmail(order, `${origin}/orders/${order.id}`);
  notify({ to: { email: order.buyerEmail }, subject, body, shortBody })
    .catch((error) => console.warn("[order-confirmation-email] failed", (error as Error).message));
}

/** Sends a receipt to the requester and forwards a minimal ticket summary when configured. */
export function queueSupportTicketEmails(ticket: SupportTicket): void {
  notify({
    to: { email: ticket.email },
    subject: `Support request received · ${ticket.id}`,
    body: `Hi ${ticket.name},\n\nWe received your ${ticket.topic} support request and will reply as soon as possible.\n\n— AgriConnect Support`,
  }).catch((error) => console.warn("[support-email] acknowledgement failed", (error as Error).message));

  const supportInbox = process.env.SUPPORT_INBOX_EMAIL;
  if (!supportInbox) return;
  notify({
    to: { email: supportInbox },
    subject: `New support request · ${ticket.topic}`,
    body: ticket.encryptedMessage
      ? `Ticket: ${ticket.id}\nFrom: ${ticket.name}\nTopic: ${ticket.topic}\n\nThis ticket is end-to-end encrypted. Retrieve its ciphertext from the authenticated support inbox and decrypt it using the externally managed private key (${ticket.encryptedMessage.keyId}).`
      : `Ticket: ${ticket.id}\nFrom: ${ticket.name}\nTopic: ${ticket.topic}\n\n${ticket.message}`,
  }).catch((error) => console.warn("[support-email] forwarding failed", (error as Error).message));
}
