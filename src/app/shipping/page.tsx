"use client";

import { Truck } from "lucide-react";
import { S } from "@/app/sales/eway-bill/ewaybill-ui";
import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { shippingApi as api, Shipment } from "@/lib/api/shipping.api";
import { formatDate } from "@/lib/utils";
import { useSearchTerm } from "@/lib/hooks/useSearch";
import {
  useJob,
  useData,
  link,
  panel,
  input,
  charge,
  ShipmentStatus,
  TestBadge,
  TestNotice,
  title,
  primary,
  Pager,
} from "./shared";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";

// Same statuses the server accepts: after pickup the parcel can no longer be cancelled.
const cancellable = ["DRAFT", "FAILED", "AWB_ASSIGNED", "PICKUP_SCHEDULED", "CANCEL_REQUESTED"];

export default function Shipments() {
  const [page, setPage] = useState(1);
  const [filters, set] = useState({
    group: "",
    search: "",
    pickupLocationId: "",
    direction: "",
  });
  function change(key: keyof typeof filters, value: string) {
    set({
      ...filters,
      [key]: value,
    });
    setPage(1);
  }
  const { group, pickupLocationId, direction } = filters,
    search = useSearchTerm(filters.search);
  const { data: meta } = useData(api.meta);
  const { data: stats, reload: reloadStats } = useData(() => api.stats());
  const { data: places } = useData(api.locations);
  const [target, setTarget] = useState<Shipment>();
  const { busy, run } = useJob();
  const { data, pending, reload } = useData(
    () =>
      api.list({
        group: group || undefined,
        search: search || undefined,
        pickupLocationId: pickupLocationId || undefined,
        direction: direction || undefined,
        page,
        pageSize: 25,
      }),
    [page, group, search, pickupLocationId, direction],
  );
  const showCharge = data?.items.some((s) => charge(s) !== null);
  // Charges are sent only to the side that dispatched the parcel, which is also the side that may cancel.
  const canCancel = (s: Shipment) => !!meta?.canBook && charge(s) !== null && cancellable.includes(s.status);
  const showCancel = data?.items.some(canCancel);
  function cancel(s: Shipment, reason: string) {
    run(async () => {
      try {
        const { data: result } = await api.action(s.id, "cancel", { reason });
        if (result.status === "CANCELLED") toast.success("Shipment cancelled");
        else toast("Cancellation requested. Waiting for the courier to confirm.");
      } finally {
        setTarget(undefined);
        reload();
        reloadStats();
      }
    });
  }
  const headers = ["Number", "Document", "To", "Courier / AWB", "Charge", "Status", "Date"];
  return (
    <>
      <div className={S.pageHeader}>
        <div className="flex items-center gap-3">
          <div className={S.iconTile}>
            <Truck className="h-5 w-5" />
          </div>
          <h1 className={title}>Shipments</h1>
        </div>
        {meta?.canBook && meta.mode !== "off" && (
          <Button asChild className={primary}>
            <Link href="/shipping/new">Create Shipment</Link>
          </Button>
        )}
      </div>

      {meta?.mode === "mock" && <TestNotice />}
      {meta?.mode === "off" && (
        <p>
          Shipping is off. You can view past shipments.
          {meta.canManage && (
            <Link className={link} href="/shipping/settings">
              Shipping Settings
            </Link>
          )}
        </p>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {Object.entries(stats || {}).map(([key, n]) => {
          const value = key === "total" ? "" : key;
          return (
            <button
              key={key}
              onClick={() => change("group", value)}
              className={
                "border rounded-lg bg-white dark:bg-card px-2 py-1.5 text-xs leading-tight first-letter:uppercase " +
                (group === value ? "border-orange-500 text-orange-500" : "dark:border-white/20")
              }
            >
              <b className="block text-base">{n}</b>
              {key === "rto" ? "Return to sender" : key.replace(/[A-Z]/g, (c) => " " + c.toLowerCase())}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 items-center min-w-0">
        <input
          className={input + " col-span-2 sm:col-span-1"}
          placeholder="Search shipments"
          value={filters.search}
          onChange={(e) => change("search", e.target.value)}
        />

        <select
          aria-label="Dispatch place"
          className={input}
          onChange={(e) => change("pickupLocationId", e.target.value)}
        >
          <option value="">All dispatch places</option>
          {places?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nickname}
            </option>
          ))}
        </select>

        <select aria-label="Direction" className={input} onChange={(e) => change("direction", e.target.value)}>
          <option value="">Both directions</option>
          <option value="FORWARD">Forward</option>
          <option value="RETURN">Return</option>
        </select>
      </div>

      {!data ? (
        pending
      ) : !data.total ? (
        <p>No shipments found.</p>
      ) : (
        <>
          <div className={S.card + " overflow-x-auto"}>
            <table className="block md:table w-full text-left">
              <thead className="hidden md:table-header-group">
                <tr className={S.theadRow}>
                  {headers
                    .filter((h) => h !== "Charge" || showCharge)
                    .map((h) => (
                      <th className={S.th} key={h}>
                        {h}
                      </th>
                    ))}
                  {showCancel && <th className={S.th}>Action</th>}
                </tr>
              </thead>

              <tbody className={S.tbody + " block md:table-row-group"}>
                {data.items.map((s) => (
                  <tr key={s.id} className={panel + " mb-3 block md:table-row"}>
                    {[
                      <Link key={s.id} className={link} href={"/shipping/" + s.id}>
                        {s.shipmentNumber} {s.isTest && <TestBadge />}
                      </Link>,
                      s.sourceNumber + (s.direction === "RETURN" ? " (Return)" : ""),
                      s.toName,
                      [s.courierName, s.awb].filter(Boolean).join(" · ") || "Pending",
                      charge(s),
                      <ShipmentStatus key="status" status={s.status} />,
                      formatDate(s.createdAt),
                    ].map((v, i) =>
                      v === null && !showCharge ? null : (
                        <td
                          key={headers[i]}
                          className={
                            (v === null ? "hidden" : "flex") +
                            " justify-between gap-2 md:table-cell md:px-4 md:py-3"
                          }
                        >
                          <span className="md:hidden text-gray-500">{headers[i]}</span>
                          {v}
                        </td>
                      ),
                    )}
                    {showCancel && (
                      <td className={(canCancel(s) ? "flex" : "hidden") + " justify-end md:table-cell md:px-4 md:py-3"}>
                        {canCancel(s) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-red-300 text-red-600 hover:text-red-700 dark:border-red-500/40 dark:text-red-400"
                            aria-label={"Cancel " + s.shipmentNumber}
                            onClick={() => setTarget(s)}
                          >
                            {s.status === "CANCEL_REQUESTED" ? "Cancel again" : "Cancel"}
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} set={setPage} />
        </>
      )}

      <Modal isOpen={!!target} title="Cancel shipment" onClose={() => !busy && setTarget(undefined)}>
        {target && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              cancel(target, String(new FormData(e.currentTarget).get("reason")));
            }}
          >
            <p>
              <b>{target.shipmentNumber}</b> · {target.sourceNumber} · {target.toName}
              {target.awb && " · " + [target.courierName, target.awb, charge(target)].filter(Boolean).join(" · ")}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              This cancels only the courier booking. The document and stock stay as they are.
              {target.awb && !target.isTest && " Shiprocket decides the refund to your wallet."}
            </p>
            <input className={input} name="reason" required placeholder="Reason" />
            <Button className={primary} disabled={busy}>
              Confirm Cancel
            </Button>
          </form>
        )}
      </Modal>
    </>
  );
}
