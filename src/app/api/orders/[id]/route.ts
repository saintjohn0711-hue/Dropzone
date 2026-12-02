import { NextResponse } from "next/server";
import { getWriteClient } from "@/lib/supabase/write-client";

export const runtime = "nodejs";

/** GET — order status for the customer tracking page, with a public-safe driver card. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const client = getWriteClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  }

  const { data: order, error } = await client
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  if (!order) return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });

  let driver: Record<string, unknown> | null = null;
  if (order.driver_id) {
    const { data } = await client
      .from("drivers")
      .select("name, vehicle_type, vehicle_detail, license_plate, rating_avg, drives_completed")
      .eq("id", order.driver_id)
      .maybeSingle();
    if (data) {
      const [first, ...rest] = String(data.name || "").trim().split(/\s+/);
      driver = {
        display_name: rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first,
        vehicle_type: data.vehicle_type,
        vehicle_detail: data.vehicle_detail,
        license_plate: data.license_plate,
        rating_avg: data.rating_avg,
        drives_completed: data.drives_completed,
      };
    }
  }

  const { data: events } = await client
    .from("order_events")
    .select("status, created_at")
    .eq("order_id", id)
    .order("created_at", { ascending: true });

  return NextResponse.json({
    ok: true,
    order: {
      id: order.id,
      status: order.status,
      total_cents: order.total_cents,
      delivery_address: order.delivery_address,
      contact_name: order.contact_name,
      created_at: order.created_at,
      accepted_at: order.accepted_at,
      picked_up_at: order.picked_up_at,
      en_route_at: order.en_route_at,
      delivered_at: order.delivered_at,
    },
    driver,
    events: events ?? [],
  });
}
