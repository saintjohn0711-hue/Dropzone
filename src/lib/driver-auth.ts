import type { Driver } from "@/lib/drivers";
import { extractBearer, resolveDriverFromToken } from "@/lib/driver-session";
import { getWriteClient } from "@/lib/supabase/write-client";

export type DriverAuth =
  | { ok: true; driver: Driver }
  | { ok: false; status: number; error: string };

/**
 * Resolve the calling driver. Prefers a real session token. Falls back to the
 * demo "soft" login (local-<id> token or X-Driver-Id header) that the dashboard
 * already supports, so demos keep working without email sessions.
 */
export async function authenticateDriver(request: Request): Promise<DriverAuth> {
  const token = extractBearer(request);
  if (token && !token.startsWith("local-")) {
    const resolved = await resolveDriverFromToken(token);
    if (resolved.ok) return { ok: true, driver: resolved.driver };
    if (resolved.status !== 401) {
      return { ok: false, status: resolved.status, error: resolved.error };
    }
  }

  const id =
    (token?.startsWith("local-") ? token.slice(6) : null) ||
    request.headers.get("x-driver-id");
  if (!id) return { ok: false, status: 401, error: "Not signed in" };

  const client = getWriteClient();
  if (!client) return { ok: false, status: 503, error: "Supabase not configured" };
  const { data } = await client.from("drivers").select("*").eq("id", id).maybeSingle();
  if (!data) return { ok: false, status: 401, error: "Driver not found" };
  return { ok: true, driver: data as Driver };
}
