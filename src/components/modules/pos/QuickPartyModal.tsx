"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, UserCheck } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { GSTIN_RE, phoneFormatError, stateFromGstin } from "@/lib/party-form";

export interface QuickPartyData {
  name: string;
  phone: string;
  gstNumber?: string;
  gstType: string;
  state?: string;
  address?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** "Customer", "Dealer" or "White Label". */
  label: string;
  seed?: { name?: string; phone?: string };
  /** The saved party with this exact phone number, if there is one. */
  findByPhone: (phone: string) => Promise<any | null>;
  /** Why that saved party can't be billed here; "" when it can. */
  cannotUse: (party: any) => string;
  onUseExisting: (party: any) => void;
  /** Rejects when the save failed, so the typed details stay. */
  onSave: (data: QuickPartyData) => Promise<void>;
}

const input = "w-full border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-orange-400 bg-white dark:bg-[#13151f] text-gray-800 dark:text-white";
const labelClass = "block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1.5";

/** Counter Billing's own short form: name and phone are enough to bill someone. */
export default function QuickPartyModal({ isOpen, onClose, label, seed, findByPhone, cannotUse, onUseExisting, onSave }: Props) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [gst, setGst] = useState("");
  const [address, setAddress] = useState("");
  const [existing, setExisting] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const findRef = useRef(findByPhone);
  findRef.current = findByPhone;

  useEffect(() => {
    if (!isOpen) return;
    setName(seed?.name || "");
    setPhone((seed?.phone || "").replace(/\D/g, "").slice(-10));
    setGst(""); setAddress(""); setExisting(null); setError("");
  }, [isOpen, seed]);

  // Someone who is already saved is offered at once instead of failing on save.
  useEffect(() => {
    setExisting(null);
    if (!isOpen || phone.length !== 10) return;
    let stale = false;
    const t = setTimeout(() => {
      findRef.current(phone).then(p => { if (!stale) setExisting(p); }).catch(() => { /* the server checks again on save */ });
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [isOpen, phone]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || existing) return;
    const cleanGst = gst.trim().toUpperCase();
    if (!name.trim()) return setError("Enter the name.");
    if (!/^[A-Za-z0-9\s&.,\-()]+$/.test(name.trim())) return setError("Name can have only English letters, numbers, spaces and & . , - ( ).");
    if (!phone) return setError("Enter the phone number.");
    if (phoneFormatError(phone)) return setError(phoneFormatError(phone));
    if (cleanGst && !GSTIN_RE.test(cleanGst)) return setError("GST number is not valid. Leave it empty if there is none.");
    setError("");
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        phone,
        gstType: cleanGst ? "Registered Business" : "Unregistered/Consumer",
        ...(cleanGst ? { gstNumber: cleanGst, state: stateFromGstin(cleanGst) || undefined } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
      });
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.response?.data?.message || "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const blocked = existing ? cannotUse(existing) : "";

  return (
    <Modal isOpen={isOpen} onClose={() => !saving && onClose()} title={`New ${label}`} size="sm">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="quick-party-phone" className={labelClass}>Phone Number *</label>
          <input id="quick-party-phone" autoFocus inputMode="numeric" autoComplete="off" placeholder="10 digit number" value={phone}
            onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} className={input} />
        </div>

        {existing ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-3 space-y-2.5">
            <p className="text-sm text-gray-800 dark:text-white">Already saved: <b>{existing.name}</b></p>
            {blocked
              ? <p className="text-xs text-red-600 dark:text-red-400">{blocked}</p>
              : (
                <button type="button" onClick={() => onUseExisting(existing)}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold py-2.5">
                  <UserCheck size={15} /> Use {existing.name}
                </button>
              )}
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="quick-party-name" className={labelClass}>Name *</label>
              <input id="quick-party-name" autoComplete="off" placeholder="Name" value={name} onChange={e => setName(e.target.value)} className={input} />
            </div>
            <div>
              <label htmlFor="quick-party-gst" className={labelClass}>GST Number (optional)</label>
              <input id="quick-party-gst" autoComplete="off" maxLength={15} placeholder="Only for GST customers" value={gst} onChange={e => setGst(e.target.value.toUpperCase())} className={input} />
            </div>
            <div>
              <label htmlFor="quick-party-address" className={labelClass}>Address (optional)</label>
              <input id="quick-party-address" autoComplete="off" placeholder="Address" value={address} onChange={e => setAddress(e.target.value)} className={input} />
            </div>
            {error && <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
            <button type="submit" disabled={saving}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#f58220] hover:bg-[#e8740e] text-white text-sm font-bold py-3 disabled:opacity-50">
              {saving && <Loader2 size={15} className="animate-spin" />} Save & Select
            </button>
          </>
        )}
      </form>
    </Modal>
  );
}
