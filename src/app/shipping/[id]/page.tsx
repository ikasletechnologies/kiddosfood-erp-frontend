"use client";

import { S } from "@/app/sales/eway-bill/ewaybill-ui";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { useAuth } from "@/context/AuthContext";
import { formatDateTime } from "@/lib/utils";
import { shipmentStatusText } from "@/lib/shipment-status";
import { shippingApi as api, ShipmentDetail } from "@/lib/api/shipping.api";
import {
  useJob,
  useData,
  panel,
  link,
  input,
  warn,
  charge,
  ShipmentStatus,
  TestNotice,
  TestBadge,
  primary,
  title,
  parcelOf,
  ParcelFields,
  destination,
  fail,
} from "../shared";

export default function Detail({
  params,
}: {
  params: {
    id: string;
  };
}) {
  const { data, pending, reload } = useData(() => api.detail(params.id), [params.id]);
  return data ? <Shipment s={data} reload={reload} /> : pending;
}
const labels = {
  check: "Check Status",
  label: "Get Label",
  pickup: "Schedule Pickup",
  manifest: "Manifest",
  track: "Refresh Tracking",
  cancel: "Cancel",
  reattempt: "Reattempt Delivery",
  "return-to-origin": "Return to Sender",
  "note-stock-return": "Stock return entered",
  return: "Create Return",
  remove: "Delete draft",
};
type Action = keyof typeof labels;

function Shipment({ s, reload }: { s: ShipmentDetail; reload: () => void }) {
  const { user } = useAuth(),
    router = useRouter(),
    { busy, run } = useJob();
  const [dialog, set] = useState<Action>();
  const [parcel, change] = useState(parcelOf(s));
  const a = s.actions,
    p = s.pickupSnapshot;
  const doc =
    s.sourceType === "DELIVERY_CHALLAN"
      ? "/sales/delivery-challan?search=" + encodeURIComponent(s.sourceNumber)
      : "/franchise-orders?search=" + encodeURIComponent(s.sourceNumber);
  function act(key: Action | "simulate", fields: Record<string, string> = {}) {
    run(async () => {
      if (key === "remove") {
        await api.remove(s.id);
        router.replace("/shipping");
        return;
      }
      if (key === "return") {
        const items = s.items
          .map((i) => ({
            productId: i.productId,
            quantity: Number(fields[i.productId]),
          }))
          .filter((i) => i.quantity > 0);
        if (!items.length) {
          toast.error("Choose at least one item");
          return;
        }
        const { data } = await api.createReturn(s.id, {
          items,
          parcel,
          reason: fields.reason,
        });
        router.push("/shipping/new?shipmentId=" + data.id);
        return;
      }
      if (key === "pickup" && !fields.date) delete fields.date;
      await api.action(s.id, key, fields);
      if (s.isTest && (key === "label" || key === "manifest")) toast("Test mode has no real document");
      else toast.success("Shipment updated");
      reload();
    });
  }
  const available: [Action, boolean][] = [
    ["check", a.check],
    ["label", a.label],
    ["pickup", a.pickup],
    ["manifest", a.manifest],
    ["track", a.track],
    ["cancel", a.cancel],
    ["reattempt", a.reattempt],
    ["return-to-origin", a.returnToOrigin],
    ["return", a.createReturn],
    ["note-stock-return", a.noteStockReturn],
    ["remove", a.remove],
  ];
  return (
    <>
      {s.isTest && <TestNotice />}
      <section className={panel}>
        <Link href="/shipping" className={link}>
          All shipments
        </Link>

        <header className={S.pageHeader}>
          <h1 className={title}>
            {s.shipmentNumber} {s.isTest && <TestBadge />} <ShipmentStatus status={s.status} />
          </h1>
        </header>

        <p>
          {s.courierName || "Courier pending"} {charge(s) && " · " + charge(s)}
          {s.awb && (
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard
                  .writeText(s.awb!)
                  .then(() => toast.success("AWB copied"))
                  .catch(fail)
              }
            >
              Copy AWB {s.awb}
            </Button>
          )}
        </p>

        <Link className={link} href={doc}>
          {s.sourceNumber}
        </Link>

        {s.status === "NEEDS_CHECK" && (
          <p className={warn}>
            The courier may already have this booking. Do not book again. Check the status first.
          </p>
        )}

        {[s.sourceWarning, s.lastError, s.ndrReason].map(
          (v, i) =>
            v && (
              <p key={i} className={warn}>
                {v}
              </p>
            ),
        )}

        {s.receiverFranchiseId && user?.franchiseId === s.receiverFranchiseId && (
          <p className={warn}>
            Stock is added only when you press Confirm Receipt in{" "}
            <Link className={link} href="/purchases/inward">
              Incoming Stock
            </Link>{" "}
            after counting.
          </p>
        )}

        <div className="flex gap-2 flex-wrap">
          {s.labelUrl && /^https?:\/\//i.test(s.labelUrl) && (
            <Button asChild className={primary}>
              <a href={s.labelUrl} target="_blank" rel="noreferrer">
                Open label
              </a>
            </Button>
          )}
          {a.book && s.status !== "NEEDS_CHECK" && (
            <Button asChild className={primary}>
              <Link href={"/shipping/new?shipmentId=" + s.id}>
                {s.status === "FAILED" ? "Try Again" : "Continue Booking"}
              </Link>
            </Button>
          )}

          {available.map(
            ([k, allowed]) =>
              allowed && (
                <Button
                  key={k}
                  disabled={busy}
                  variant={k === "check" ? "default" : "outline"}
                  className={k === "check" ? primary : undefined}
                  onClick={() => (["check", "label", "manifest", "track"].includes(k) ? act(k) : set(k))}
                >
                  {k === "cancel" && s.status === "CANCEL_REQUESTED" ? "Cancel again" : labels[k]}
                </Button>
              ),
          )}

          {s.isTest &&
            a.simulate &&
            ["NEXT", "DELIVERY_FAILED", "RTO"].map((event) => (
              <Button
                variant="outline"
                key={event}
                disabled={busy}
                onClick={() =>
                  act("simulate", {
                    event,
                  })
                }
              >
                Simulate {event.replaceAll("_", " ").toLowerCase()}
              </Button>
            ))}
        </div>

        {Object.entries({
          "Open manifest": a.manifest && s.manifestUrl,
          "Track parcel": a.track && s.trackingUrl,
        }).map(
          ([name, url]) =>
            url &&
            /^https?:\/\//i.test(url) && (
              <a className={link + " mr-4"} key={name} href={url} target="_blank" rel="noreferrer">
                {name}
              </a>
            ),
        )}
      </section>

      <div className="grid md:grid-cols-2 gap-4">
        <section className={panel}>
          <h2>Timeline</h2>
          {s.statusLabel && !s.events.some((event) => event.label === s.statusLabel) && <p>{s.statusLabel}</p>}
          {s.events.map((e, i) => (
            <p key={i}>
              {formatDateTime(e.occurredAt)} · <b>{e.label === e.status ? shipmentStatusText(e.status) : e.label}</b> {e.location} {e.remarks}
            </p>
          ))}
          {s.returns.map((r) => (
            <Link className={link} href={"/shipping/" + r.id} key={r.id}>
              Return {r.shipmentNumber}
            </Link>
          ))}
        </section>

        <section className={panel}>
          <h2>Parcel · {s.direction.toLowerCase()}</h2>
          <p>
            {s.weightGrams / 1000} kg · {s.lengthCm} × {s.breadthCm} × {s.heightCm} cm
          </p>

          <p>
            <b>From </b>
            {[p.contactName || p.name, p.address, p.address2, p.city, p.state, p.pincode, p.phone]
              .filter(Boolean)
              .join(", ")}
          </p>
          <p>
            <b>To </b>
            {Object.values(destination(s)).filter(Boolean).join(", ")}
          </p>

          <h2>Items</h2>
          {s.items.map((i) => (
            <p key={i.productId}>
              {i.name} · {i.quantity} {i.unit}
            </p>
          ))}
        </section>
      </div>

      <Modal isOpen={!!dialog} title={dialog && labels[dialog]} onClose={() => !busy && set(undefined)}>
        {dialog && (
          <form
            key={dialog}
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              act(dialog, Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
            }}
          >
            {["cancel", "return"].includes(dialog) && (
              <input className={input} name="reason" required placeholder="Reason" />
            )}

            {["reattempt", "return-to-origin"].includes(dialog) && (
              <input required className={input} name="comments" placeholder="Instructions for courier" />
            )}

            {["reattempt", "pickup"].includes(dialog) && (
              <label>
                {dialog === "pickup" ? "Pickup date (optional)" : "Delivery date"}
                <input className={input} name="date" type="date" required={dialog === "reattempt"} />
              </label>
            )}

            {dialog === "return" && (
              <>
                <h2>Quantity to return</h2>
                {s.items.map((i) => (
                  <label className="block" key={i.productId}>
                    {i.name}
                    <input
                      className={input}
                      type="number"
                      name={i.productId}
                      min="0"
                      step={Number.isInteger(i.quantity) ? 1 : "any"}
                      max={i.quantity}
                      defaultValue={i.quantity}
                    />
                  </label>
                ))}
                <ParcelFields value={parcel} onChange={change} />
              </>
            )}

            {dialog === "note-stock-return" && (
              <p>Confirm you already entered the returned stock. This button does not change stock.</p>
            )}

            <Button className={primary} disabled={busy}>
              Confirm {labels[dialog]}
            </Button>
          </form>
        )}
      </Modal>
    </>
  );
}
