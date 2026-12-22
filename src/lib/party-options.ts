import { useState } from "react";
import type { PartyType } from "@/lib/lot-pricing";

// The party types offered on sales screens. Upcountry Franchise and White
// Label are a Franchise / Customer record carrying a mark, not types of their
// own: documents, ledgers and GST keep the base type, and the mark selects the
// price. The server reads the mark from the record itself; this only decides
// what is listed and shown.

export type PartyOption = PartyType | "UPCOUNTRY_FRANCHISE" | "WHITE_LABEL";

export const PARTY_OPTION_LABEL: Record<PartyOption, string> = {
  CUSTOMER: "Customer",
  DEALER: "Dealer",
  FRANCHISE: "Franchise",
  UPCOUNTRY_FRANCHISE: "Upcountry Franchise",
  WHITE_LABEL: "White Label",
};

const option = (value: PartyOption) => ({ value, label: PARTY_OPTION_LABEL[value] });
const HQ_OPTIONS = (["CUSTOMER", "DEALER", "FRANCHISE", "UPCOUNTRY_FRANCHISE", "WHITE_LABEL"] as PartyOption[]).map(option);
const BRANCH_OPTIONS = (["CUSTOMER", "DEALER"] as PartyOption[]).map(option);

/** A branch sells to its own customers and dealers only; the rest are HQ's. */
export const partyOptions = (isFranchiseUser: boolean) => (isFranchiseUser ? BRANCH_OPTIONS : HQ_OPTIONS);

/** The type a document is saved with. */
export const basePartyType = (o: PartyOption): PartyType =>
  o === "UPCOUNTRY_FRANCHISE" ? "FRANCHISE" : o === "WHITE_LABEL" ? "CUSTOMER" : o;

export const optionOfParty = (type: PartyType, record: any): PartyOption =>
  type === "FRANCHISE" && record?.isUpcountry ? "UPCOUNTRY_FRANCHISE"
    : type === "CUSTOMER" && record?.isWhiteLabel ? "WHITE_LABEL"
    : type;

export const partyInOption = (o: PartyOption, record: any) => optionOfParty(basePartyType(o), record) === o;

/** Upcountry Franchise / White Label price; 0 when not set (never another price). Null for the other options. */
export function markedPrice(p: any, o: PartyOption): number | null {
  if (o !== "UPCOUNTRY_FRANCHISE" && o !== "WHITE_LABEL") return null;
  const v = Number(p?.sellingPrices?.[o]);
  return v > 0 ? v : 0;
}

/**
 * The option in effect on a sales form: the selected party's own mark, or the
 * button picked while no party is selected. `records` are the loaded master
 * rows, so a party restored from a saved document is recognised too.
 */
export function usePartyOption(type: PartyType, party: any, records: any[] = []) {
  const [picked, setPicked] = useState<PartyOption>("CUSTOMER");
  const record = party?.id ? records.find((r) => r.id === party.id) ?? party.raw ?? party : null;
  const current: PartyOption = record ? optionOfParty(type, record) : basePartyType(picked) === type ? picked : type;
  return [current, setPicked] as const;
}
