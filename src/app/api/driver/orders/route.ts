import { NextResponse } from "next/server";
import { authenticateDriver } from "@/lib/driver-auth";
import { getWriteClient, isMissingRelation } from "@/lib/supabase/write-client";

export const runtime = "nodejs";

const ACTIVE = ["accepted", "picked_up", "en_route"];

/** GET — open orders to accept, this driver's active order(s), and recent completed drops. */
export async function GET(request: Request) {
  const auth = await authenticateDriver(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const client = getWriteClient();
  if (!client) {
    return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  }

  const [available, active, completed] = await Promise.all([
    client
      .from("orders")
      .select("*")
      .eq("status", "pending")
      .is("driver_id", null)
      .order("created_at", { ascending: true })
      .limit(20),
    client
      .from("orders")
      .select("*")
      .eq("driver_id", auth.driver.id)
      .in("status", ACTIVE)
      .order("created_at", { ascending: true }),
    client
      .from("orders")
      .select("*")
      .eq("driver_id", auth.driver.id)
      .eq("status", "delivered")
      .order("delivered_at", { ascending: false })
      .limit(5),
  ]);

  const err = available.error || active.error || completed.error;
  if (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err.message,
        hint: isMissingRelation(err) || err.message.includes("driver_id")
          ? "Run supabase/migrations/20261201000001_order_status_flow.sql in the Supabase SQL editor."
          : undefined,
      },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    driverStatus: auth.driver.status,
    available: available.data ?? [],
    active: active.data ?? [],
    completed: completed.data ?? [],
  });
}
