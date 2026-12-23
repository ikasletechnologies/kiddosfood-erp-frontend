"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { shippingApi, SourceType, Shipment } from "@/lib/api";

export function useShipments(sourceType: SourceType) {
  const [rows, setRows] = useState<Shipment[]>();
  useEffect(() => {
    let active = true;
    async function load() {
      const { data } = await shippingApi.meta();
      if (data.mode === "off" || !data.canBook) return;
      const result = await shippingApi.list({
        sourceType,
        pageSize: 100,
      });
      if (active) setRows(result.data.items);
    }
    load().catch(() => {});
    return () => {
      active = false;
    };
  }, [sourceType]);
  return {
    sourceType,
    rows,
  };
}

export function ShipmentLink({
  sourceType,
  rows,
  sourceId,
}: ReturnType<typeof useShipments> & {
  sourceId: string;
}) {
  if (!rows) return null;
  const row = rows.find(
    (s) =>
      s.sourceId === sourceId &&
      s.direction !== "RETURN" &&
      !["CANCELLED", "LOST", "DAMAGED", "RTO_DELIVERED"].includes(s.status),
  );
  return (
    <Link
      onClick={(e) => e.stopPropagation()}
      className="text-xs font-semibold text-[#f58220] hover:underline"
      href={
        row
          ? "/shipping/" + row.id
          : "/shipping/new?" +
            new URLSearchParams({
              sourceType,
              sourceId,
            })
      }
    >
      {row ? "View" : "Create"} Shipment
    </Link>
  );
}
