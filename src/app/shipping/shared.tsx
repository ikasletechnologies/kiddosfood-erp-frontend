import { S } from "@/app/sales/eway-bill/ewaybill-ui";
import { shipmentStatusText } from "@/lib/shipment-status";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffect, useState, useRef } from "react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Address, Parcel, Shipment, SizeRow } from "@/lib/api/shipping.api";
export const panel =
  "space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1c1c1e]";
export const input = S.input + " min-w-0";
export const grid = "grid gap-3 grid-cols-2 md:grid-cols-4";
export const link = "text-[#f58220] font-semibold hover:underline";
export const warn = "rounded-lg bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200 p-3";
export const money = (n?: number | null) => (n == null ? "—" : "₹" + Number(n).toFixed(2));
export const addressLabels = {
  name: "Name",
  phone: "Mobile",
  email: "Email",
  address: "Address",
  address2: "Address line 2",
  city: "City",
  state: "State",
  pincode: "PIN",
};
export const dimensions = {
  weightGrams: "Weight (g)",
  lengthCm: "Length (cm)",
  breadthCm: "Breadth (cm)",
  heightCm: "Height (cm)",
};
export const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
export const parcelOf = (p: Partial<Parcel> | SizeRow | null) => ({
  weightGrams: p?.weightGrams || 0,
  lengthCm: p?.lengthCm || 0,
  breadthCm: p?.breadthCm || 0,
  heightCm: p?.heightCm || 0,
});

export function destination(s: Shipment): Address {
  return {
    name: s.toName,
    phone: s.toPhone,
    email: s.toEmail,
    address: s.toAddress,
    address2: s.toAddress2,
    city: s.toCity,
    state: s.toState,
    pincode: s.toPincode,
  };
}

export function ParcelFields({ value, onChange }: { value: Parcel; onChange: (p: Parcel) => void }) {
  return (
    <>
      <div className={grid}>
        {keys(dimensions).map((k) => (
          <label key={k}>
            {dimensions[k]}
            <input
              required
              className={input}
              type="number"
              step={k === "weightGrams" ? 1 : "any"}
              min={k === "weightGrams" ? 1 : 0.5}
              value={value[k] || ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  [k]: Number(e.target.value),
                })
              }
            />
          </label>
        ))}
      </div>
      <strong>{value.weightGrams / 1000} kg</strong>
    </>
  );
}

export function Pager({ page, total, set }: { page: number; total: number; set: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between">
      <Button variant="outline" disabled={page <= 1} onClick={() => set(page - 1)}>
        Previous
      </Button>
      {page} / {Math.max(1, Math.ceil(total / 25))}
      <Button variant="outline" disabled={page * 25 >= total} onClick={() => set(page + 1)}>
        Next
      </Button>
    </div>
  );
}

export function fail(e: any) {
  toast.error(e?.response?.data?.message || "Could not finish. Please try again.");
}

export function useJob() {
  const lock = useRef(false);
  const [busy, set] = useState(false);
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    set(true);
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      lock.current = false;
      set(false);
    }
  }
  return {
    busy,
    run,
  };
}

export function useData<T>(
  load: () => Promise<{
    data: T;
  }>,
  deps: unknown[] = [],
) {
  const [data, set] = useState<T>();
  const [version, refresh] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    set(undefined);
    setError(false);
    load()
      .then((r) => {
        if (active) set(r.data);
      })
      .catch((e) => {
        if (active) {
          fail(e);
          setError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [...deps, version]);
  const reload = () => refresh((v) => v + 1);
  return {
    data,
    reload,
    pending: error ? (
      <Button variant="outline" onClick={reload}>
        Retry
      </Button>
    ) : (
      <p>Loading...</p>
    ),
  };
}

export const primary = S.btnPrimary;
export const title = S.pageTitle + " !whitespace-normal !overflow-visible";

export function TestNotice() {
  return <p className={warn}>Test mode: no courier is booked and no money is charged.</p>;
}

export function TestBadge() {
  return <StatusBadge label="TEST" type="warning" />;
}

export function charge(s: Shipment) {
  if (!("chargedAmount" in s || "quotedCharge" in s)) return null;
  if (!s.courierName && !s.awb && s.chargedAmount == null) return "Not booked yet";
  return money(s.chargedAmount ?? s.quotedCharge);
}

export function ShipmentStatus({ status }: { status: string }) {
  const label = shipmentStatusText(status);
  const type =
    status === "DELIVERED"
      ? "success"
      : ["FAILED", "LOST", "DAMAGED", "DELIVERY_FAILED"].includes(status)
        ? "error"
        : ["DRAFT", "CANCELLED"].includes(status)
          ? "neutral"
          : status.startsWith("RTO_") || ["NEEDS_CHECK", "CANCEL_REQUESTED"].includes(status)
            ? "warning"
            : "info";
  return <StatusBadge label={label} type={type} className="!normal-case tracking-normal text-xs" />;
}
