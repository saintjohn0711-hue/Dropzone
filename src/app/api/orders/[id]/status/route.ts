import { NextResponse } from "next/server";
import { authenticateDriver } from "@/lib/driver-auth";
import { ACTION_TRANSITIONS, type DriverAction } from "@/lib/order-status";
import { getWriteClient } from "@/lib/supabase/write-client";

export const runtime = "nodejs";

/** POST { action: "accept" | "pickup" | "enroute" | "deliver" } — driver moves an order forward. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = await authenticateDriver(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  let body: { action?: DriverAction } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const action = body.action;
  const rule = action ? ACTION_TRANSITIONS[action] : undefined;
  if (!action || !rule) {
    return NextResponse.json(
      { ok: false, error: "action must be accept, pickup, enroute or deliver" },
      { status: 400 },
    );
  }

  const client = getWriteClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  }
  const driver = auth.driver;

  if (action === "accept") {
    if (driver.status !== "active") {
      return NextResponse.json(
        { ok: false, error: "Go active before accepting orders." },
        { status: 409 },
      );
    }
    const { count } = await client
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("driver_id", driver.id)
      .in("status", ["accepted", "picked_up", "en_route"]);
    if ((count ?? 0) > 0) {
      return NextResponse.json(
        { ok: false, error: "Finish your current delivery before accepting another." },
        { status: 409 },
      );
    }
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: rule.to,
    [rule.stamp]: now,
    updated_at: now,
  };
  if (action === "accept") patch.driver_id = driver.id;

  // Conditional update: only succeeds if the order is still in the expected state,
  // so two drivers can't both accept the same order.
  let q = client.from("orders").update(patch).eq("id", id).in("status", rule.from);
  q = action === "accept" ? q.is("driver_id", null) : q.eq("driver_id", driver.id);
  const { data, error } = await q.select("*");

  if (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error.message,
        hint: "Run supabase/migrations/20261201000001_order_status_flow.sql in the Supabase SQL editor.",
      },
      { status: 400 },
    );
  }
  if (!data || data.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error:
          action === "accept"
            ? "Someone else already took this order."
            : "This order can't move to that step right now.",
      },
      { status: 409 },
    );
  }

  await client
    .from("order_events")
    .insert({ order_id: id, status: rule.to, driver_id: driver.id });

  if (action === "deliver") {
    const { data: d } = await client
      .from("drivers")
      .select("drives_completed")
      .eq("id", driver.id)
      .maybeSingle();
    await client
      .from("drivers")
      .update({ drives_completed: Number(d?.drives_completed ?? 0) + 1 })
      .eq("id", driver.id);
  }

  return NextResponse.json({ ok: true, order: data[0] });
}
