// Place of supply and the CGST + SGST / IGST choice on sales screens. Same
// rules as the backend's gst-tax.util, which decides what is finally saved.
import { settingsApi } from "@/lib/api/user.api";
import { matchState, stateFromGstin, STATE_OPTIONS } from "@/lib/party-form";
import { useEffect, useState } from "react";

export const GST_OPTIONS = [
  { label: "NONE", value: 0 },
  ...[0, 0.25, 3, 5, 12, 18, 28, 40].map(value => ({ label: `GST@${value}%`, value })),
];

export const PLACE_OF_SUPPLY_REQUIRED = "Select the Place of Supply. It decides CGST + SGST or IGST.";

/** The official state name, or "" for a city, an address or nothing. */
export function knownState(raw?: string | null): string {
  const text = (raw || "").trim();
  const state = /^\d{2}$/.test(text) ? stateFromGstin(text) : matchState(text);
  return STATE_OPTIONS.includes(state) ? state : "";
}

/** A buyer's state: from the GSTIN, else the saved state. Never from the city or address. */
export function placeOfSupplyOf(party: any): string {
  if (!party) return "";
  const record = party.raw || party;
  const gstin = [party.gstNumber, party.gstin, record.gstNumber, record.gstin].find(v => typeof v === "string" && v.trim());
  return stateFromGstin(gstin?.trim()) || knownState(party.state) || knownState(record.state);
}

/** IGST only when both states are known and differ. */
export function isInterState(place?: string | null, seller?: string | null): boolean {
  const norm = (s?: string | null) => knownState(s) || (s || "").trim().toLowerCase();
  const p = norm(place), s = norm(seller);
  return !!p && !!s && p !== s;
}

/** State of the GSTIN the bill is raised from: the named branch, or the signed-in user's own company. */
export function useSellerState(franchiseId?: string | null): string {
  const id = franchiseId || "";
  const [loaded, setLoaded] = useState({ id: "", state: "" });
  useEffect(() => {
    let cancelled = false;
    settingsApi.getCompanyProfile(id || undefined)
      .then((res: any) => { if (!cancelled) setLoaded({ id, state: res?.data?.state || "" }); })
      .catch(() => { if (!cancelled) setLoaded({ id, state: "" }); });
    return () => { cancelled = true; };
  }, [id]);
  return loaded.id === id ? loaded.state : "";
}

/** "CGST" and "SGST" lines, or one "IGST" line. */
export function gstLines(tax: number, interState: boolean): { label: string; amount: number }[] {
  if (interState) return [{ label: "IGST", amount: tax }];
  const cgst = Math.round((tax / 2) * 100) / 100;
  return [{ label: "CGST", amount: cgst }, { label: "SGST", amount: Math.round((tax - cgst) * 100) / 100 }];
}

export function GstLines({ tax, place, seller }: { tax: number; place: string; seller: string }) {
  if (!(tax > 0)) return null;
  // Until both states are known the split would only be a guess.
  const lines = knownState(place) && seller ? gstLines(tax, isInterState(place, seller)) : [{ label: "Tax (GST)", amount: tax }];
  return (
    <>
      {lines.map(line => (
        <div key={line.label} className="flex items-center justify-between text-xs sm:text-sm">
          <span className="text-gray-500 dark:text-slate-400">{line.label}</span>
          <span className="font-mono text-gray-700 dark:text-slate-300">₹{line.amount.toFixed(2)}</span>
        </div>
      ))}
    </>
  );
}
