"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { BrandHeader } from "@/components/BrandHeader";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { STATUS_FLOW, statusIndex } from "@/lib/order-status";

type TrackedOrder = {
  id: string;
  status: string;
  total_cents: number | null;
  delivery_address: string | null;
  contact_name: string | null;
};
type TrackedDriver = {
  display_name: string;
  vehicle_type: string;
  vehicle_detail: string | null;
  license_plate: string | null;
  rating_avg: number | null;
  drives_completed: number | null;
} | null;

function TrackingView() {
  const { t } = useLocale();
  const params = useSearchParams();
  const [orderId, setOrderId] = useState<string | null>(params.get("order"));
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [driver, setDriver] = useState<TrackedDriver>(null);
  const [error, setError] = useState<string | null>(null);
  const [tip, setTip] = useState<number | null>(null);

  useEffect(() => {
    if (orderId) return;
    try {
      const raw = localStorage.getItem("dz-last-order");
      const last = raw ? JSON.parse(raw) : null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (last?.id) setOrderId(last.id);
    } catch {
      /* ignore */
    }
  }, [orderId]);

  useEffect(() => {
    if (!orderId) return;
    let stop = false;
    async function poll() {
      try {
        const res = await fetch(`/api/orders/${orderId}`, { cache: "no-store" });
        const json = await res.json();
        if (stop) return;
        if (res.ok && json.ok) {
          setOrder(json.order);
          setDriver(json.driver);
          setError(null);
        } else {
          setError(json.error || t.orderNotFound);
        }
      } catch {
        if (!stop) setError(t.orderNotFound);
      }
    }
    void poll();
    const timer = setInterval(poll, 4000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [orderId, t.orderNotFound]);

  if (!orderId || error) {
    return (
      <div className="tracking">
        <div className="map-placeholder">{t.mapStub}</div>
        <p className="driver-reviews-empty">{error || t.trackNoOrder}</p>
        <Link href="/" className="add-btn">
          {t.newOrder}
        </Link>
      </div>
    );
  }
  if (!order) return <p className="empty-state">{t.orderLoading}</p>;

  const idx = statusIndex(order.status);
  const delivered = order.status === "delivered";
  const stepLabels = [
    t.confirmed,
    t.driverAssigned,
    t.pickedUp,
    t.enRoute,
    t.delivered,
  ];
  const title = [
    t.trackWaitingTitle,
    t.trackAcceptedTitle,
    t.trackPickedUpTitle,
    t.trackEnRouteTitle,
    t.trackDeliveredTitle,
  ][idx];

  return (
    <div className="tracking">
      <div className="map-placeholder">{t.mapStub}</div>
      <h2 style={{ marginBottom: 6, fontSize: 20 }}>{title}</h2>
      <p style={{ color: "var(--muted)", marginBottom: 16, fontSize: 13 }}>
        {t.trackOrderLabel} #{order.id.slice(0, 8)} ·{" "}
        <span style={{ color: "var(--live)" }}>{t.live}</span>
      </p>

      <div className="status-steps">
        {STATUS_FLOW.map((s, i) => (
          <div
            key={s}
            className={`step${i < idx || delivered ? " done" : i === idx ? " current" : ""}`}
          >
            <div className="step-dot">{i < idx || delivered ? "✓" : i === idx ? "→" : "●"}</div>
            {stepLabels[i]}
          </div>
        ))}
      </div>

      {driver ? (
        <div className="driver-card">
          <div className="driver-avatar">🚐</div>
          <div style={{ flex: 1 }}>
            <strong>{driver.display_name}</strong>
            <br />
            <span style={{ color: "var(--muted)", fontSize: 13 }}>
              {driver.rating_avg ? `${Number(driver.rating_avg).toFixed(1)} ★ • ` : ""}
              {driver.drives_completed ?? 0} drops
            </span>
            <br />
            <span style={{ fontSize: 12, color: "var(--orange)" }}>{t.verified}</span>
          </div>
        </div>
      ) : null}

      {driver ? (
        <div className="soft-card" style={{ margin: "12px 0" }}>
          <strong>{t.vehicle}</strong>
          <br />
          {driver.vehicle_detail || driver.vehicle_type}
          <br />
          <span style={{ color: "var(--muted)", fontSize: 13 }}>
            {driver.license_plate ? `${t.license.split(":")[0]}: ${driver.license_plate}` : ""}
          </span>
        </div>
      ) : null}

      <div className="soft-card" style={{ margin: "12px 0" }}>
        <strong>{t.deliveringTo}</strong> {order.delivery_address || "—"}
        {order.contact_name ? (
          <>
            <br />
            <span style={{ color: "var(--muted)" }}>{order.contact_name}</span>
          </>
        ) : null}
      </div>

      {delivered ? (
        <div style={{ marginBottom: 12 }}>
          <strong style={{ fontSize: 14 }}>{t.tipDriver}</strong>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            {[5, 10, 15, 20].map((n) => (
              <button
                key={n}
                type="button"
                className={`tip-btn${tip === n ? " selected" : ""}`}
                onClick={() => setTip(n)}
              >
                ${n}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 8, fontSize: 13, color: "var(--muted)" }}>
            {tip == null ? t.noTip : `${t.tipSelected} $${tip}`}
          </div>
        </div>
      ) : null}

      <div style={{ marginTop: 12, fontSize: 13, color: "var(--muted)" }}>{t.liveUpdates}</div>
      <Link href="/" className="add-btn">
        {t.newOrder}
      </Link>
    </div>
  );
}

export default function TrackingPage() {
  return (
    <AppShell>
      <BrandHeader titleKey="liveDrop" />
      <Suspense fallback={<p className="empty-state">…</p>}>
        <TrackingView />
      </Suspense>
    </AppShell>
  );
}
