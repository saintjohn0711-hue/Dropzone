export type OrderStatus =
  | "pending"
  | "accepted"
  | "picked_up"
  | "en_route"
  | "delivered"
  | "cancelled";

/** Customer-facing progress, in order. "pending" means placed / waiting for a driver. */
export const STATUS_FLOW: OrderStatus[] = [
  "pending",
  "accepted",
  "picked_up",
  "en_route",
  "delivered",
];

export type DriverAction = "accept" | "pickup" | "enroute" | "deliver";

export const ACTION_TRANSITIONS: Record<
  DriverAction,
  { from: OrderStatus[]; to: OrderStatus; stamp: string }
> = {
  accept: { from: ["pending"], to: "accepted", stamp: "accepted_at" },
  pickup: { from: ["accepted"], to: "picked_up", stamp: "picked_up_at" },
  enroute: { from: ["picked_up"], to: "en_route", stamp: "en_route_at" },
  deliver: { from: ["en_route"], to: "delivered", stamp: "delivered_at" },
};

/** The next button a driver should see for an order they own. */
export function nextDriverAction(status: string): DriverAction | null {
  if (status === "accepted") return "pickup";
  if (status === "picked_up") return "enroute";
  if (status === "en_route") return "deliver";
  return null;
}

export function statusIndex(status: string): number {
  const i = STATUS_FLOW.indexOf(status as OrderStatus);
  // legacy "dispatched" reads as accepted
  if (status === "dispatched") return 1;
  return i < 0 ? 0 : i;
}
