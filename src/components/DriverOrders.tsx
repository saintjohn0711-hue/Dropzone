"use client";

import { useCallback, useEffect, useState } from "react";
import { DRIVER_STORAGE_KEY } from "@/lib/drivers";
import { authHeaders } from "@/lib/driver-session-client";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { nextDriverAction, type DriverAction } from "@/lib/order-status";

type DriverOrder = {
  id: string;
  status: string;
  total_cents: number | null;
  delivery_fee_cents: number | null;
  delivery_address: string | null;
  contact_name: string | null;
  created_at: string;
};

type Lists = {
  available: DriverOrder[];
  active: DriverOrder[];
  completed: DriverOrder[];
};

function money(cents: number | null | undefined) {
  return cents == null ? "—" : `$${(cents / 100).toFixed(2)}`;
}

export function DriverOrders({
  driverId,
  isActive,
  onDelivered,
}: {
  driverId: string;
  isActive: boolean;
  onDelivered?: () => void;
}) {
  const { t } = useLocale();
  const [lists, setLists] = useState<Lists>({ available: [], active: [], completed: [] });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const headers = useCallback(
    (): HeadersInit => ({
      "Content-Type": "application/json",
      "X-Driver-Id": driverId || localStorage.getItem(DRIVER_STORAGE_KEY) || "",
      ...authHeaders(),
    }),
    [driverId],
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/driver/orders", { headers: headers() });
      const json = await res.json();
      if (res.ok && json.ok) {
        setLists({
          available: json.available,
          active: json.active,
          completed: json.completed,
        });
        setError(null);
      } else {
        setError(json.hint ? `${json.error}\n${json.hint}` : json.error);
      }
    } catch {
      setError(t.driverLoadError);
    }
  }, [headers, t.driverLoadError]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function act(orderId: string, action: DriverAction) {
    setBusy(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.hint ? `${json.error}\n${json.hint}` : json.error);
      } else if (action === "deliver") {
        onDelivered?.();
      }
      await load();
    } catch {
      setError(t.driverLoadError);
    } finally {
      setBusy(null);
    }
  }

  function actionLabel(a: DriverAction) {
    if (a === "pickup") return t.ordersMarkPickedUp;
    if (a === "enroute") return t.ordersStartRoute;
    if (a === "deliver") return t.ordersMarkDelivered;
    return t.ordersAccept;
  }

  const hasActive = lists.active.length > 0;

  return (
    <section className="driver-orders">
      <div className="driver-reviews-head">
        <h3>{t.ordersTitle}</h3>
      </div>

      {error ? (
        <p className="driver-error" role="alert">
          {error}
        </p>
      ) : null}

      {hasActive ? (
        <>
          <div className="orders-label">{t.ordersActive}</div>
          {lists.active.map((o) => {
            const next = nextDriverAction(o.status);
            return (
              <div key={o.id} className="order-card order-card-active">
                <div className="order-card-top">
                  <span className={`order-status-pill s-${o.status}`}>{o.status.replace("_", " ")}</span>
                  <strong>{money(o.total_cents)}</strong>
                </div>
                <div className="order-card-addr">
                  <span>{t.ordersDeliverTo}</span>
                  {o.delivery_address || "—"}
                </div>
                {o.contact_name ? <div className="order-card-meta">{o.contact_name}</div> : null}
                {next ? (
                  <button
                    type="button"
                    className="order-action-btn"
                    disabled={busy === o.id}
                    onClick={() => act(o.id, next)}
                  >
                    {busy === o.id ? t.ordersWorking : actionLabel(next)}
                  </button>
                ) : null}
              </div>
            );
          })}
        </>
      ) : (
        <>
          <div className="orders-label">{t.ordersAvailable}</div>
          {!isActive ? <p className="driver-note">{t.ordersGoActive}</p> : null}
          {lists.available.length === 0 ? (
            <p className="driver-reviews-empty">{t.ordersNoneAvailable}</p>
          ) : (
            lists.available.map((o) => (
              <div key={o.id} className="order-card">
                <div className="order-card-top">
                  <span className="order-status-pill s-pending">#{o.id.slice(0, 6)}</span>
                  <strong>{money(o.total_cents)}</strong>
                </div>
                <div className="order-card-addr">
                  <span>{t.ordersDeliverTo}</span>
                  {o.delivery_address || "—"}
                </div>
                <button
                  type="button"
                  className="order-action-btn"
                  disabled={busy === o.id || !isActive}
                  onClick={() => act(o.id, "accept")}
                >
                  {busy === o.id ? t.ordersWorking : t.ordersAccept}
                </button>
              </div>
            ))
          )}
        </>
      )}

      {lists.completed.length > 0 ? (
        <>
          <div className="orders-label">{t.ordersCompleted}</div>
          {lists.completed.map((o) => (
            <div key={o.id} className="order-card order-card-done">
              <div className="order-card-top">
                <span className="order-status-pill s-delivered">{t.delivered}</span>
                <strong>{money(o.total_cents)}</strong>
              </div>
              <div className="order-card-meta">{o.delivery_address || "—"}</div>
            </div>
          ))}
        </>
      ) : null}
    </section>
  );
}
