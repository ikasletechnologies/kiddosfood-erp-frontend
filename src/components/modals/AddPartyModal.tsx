"use client";

import { useState, useEffect, useRef } from "react";
import { X, Loader2, ArrowLeft, ArrowRight } from "lucide-react";
import { clsx } from "clsx";
import { toast } from "react-hot-toast";
import { vendorsApi, customersApi, gstApi } from "@/lib/api";
import {
  GSTIN_RE, phoneFormatError, emailFormatError, gstinFormatError,
  lookupPincode, matchState, stateFromGstin, StateSelect,
} from "@/lib/party-form";

export interface AddPartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => Promise<void>;
  initialData?: any;
  title?: string;
  partyType?: 'vendor' | 'customer';
  /** Read-only "HQ — X" / "Franchise — Y" indicator, e.g. from the parent
   * page's Super Admin scope selector. Omit to hide the block entirely
   * (e.g. for Vendor, or for a Franchise Admin whose scope is implicit). */
  scopeLabel?: string;
  /** Offer the White Label mark (Super Admin, HQ customers). */
  showWhiteLabel?: boolean;
}

const sectionLabelClass = "block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-3 pb-2 border-b border-gray-100";

const getEmptyForm = (partyType?: 'vendor' | 'customer') => ({
  name: "",
  contact: "",
  email: "",
  category: "",
  paymentTerms: "IMMEDIATE",
  status: "ACTIVE",
  
  // GST & Address Tab
  gstNumber: "",
  gstType: "Unregistered/Consumer",
  state: "",
  district: "",
  city: "",
  pincode: "",
  billingAddress: "",
  shippingAddressEnabled: false,
  shippingAddress: "",
  
  // Credit & Balance Tab
  openingBalance: "",
  openingBalanceType: partyType === 'customer' ? "receive" : "pay", // "pay" or "receive"
  asOfDate: new Date().toISOString().split("T")[0],
  noCreditLimit: true,
  customCreditLimit: "",
  isWhiteLabel: false,
});

export default function AddPartyModal({ isOpen, onClose, onSave, initialData, title, partyType = "vendor", scopeLabel, showWhiteLabel = false }: AddPartyModalProps) {
  const displayTitle = title || (partyType === 'customer' ? 'ADD CUSTOMER' : 'ADD VENDOR');
  const nameLabel = partyType === 'customer' ? 'Customer Name' : 'Vendor Name';
  const saveLabel = partyType === 'customer' ? 'Save Customer' : 'Save';
  const [form, setForm] = useState(getEmptyForm(partyType));
  const [saving, setSaving] = useState(false);
  const [fetchingGst, setFetchingGst] = useState(false);
  const gstRequest = useRef(0);
  const [fetchingPincode, setFetchingPincode] = useState(false);
  const [vendorStep, setVendorStep] = useState<1 | 2>(1);

  const [contactError, setContactError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [gstError, setGstError] = useState("");

  const [existingParties, setExistingParties] = useState<any[]>([]);

  useEffect(() => {
    if (isOpen) {
      if (partyType === 'vendor') {
        vendorsApi.getAll().then(res => setExistingParties(res.data?.vendors || res.data || [])).catch(console.error);
      } else {
        customersApi.getAll().then(res => setExistingParties(res.data?.customers || res.data || [])).catch(console.error);
      }
    } else {
      setExistingParties([]);
    }
  }, [isOpen, partyType]);

  const validateFieldUniqueness = (field: 'contact' | 'email' | 'gstNumber', value: string) => {
    if (!value || !value.trim()) {
      if (field === 'contact') setContactError("");
      if (field === 'email') setEmailError("");
      if (field === 'gstNumber') setGstError("");
      return;
    }

    try {
      const duplicate = existingParties.find((p: any) => {
        if (p.id === initialData?.id) return false;
        if (field === 'contact') {
          const pContact = (p.contact || p.phone || "").trim();
          return pContact === value.trim();
        }
        if (field === 'email') {
          return (p.email || "").trim().toLowerCase() === value.trim().toLowerCase();
        }
        if (field === 'gstNumber') {
          return (p.gstNumber || p.gstin || "").trim().toUpperCase() === value.trim().toUpperCase();
        }
        return false;
      });

      if (duplicate) {
        if (field === 'contact') setContactError("Contact number already registered.");
        if (field === 'email') setEmailError("Email address already registered.");
        if (field === 'gstNumber') setGstError("GST Number already registered.");
      } else {
        if (field === 'contact') setContactError("");
        if (field === 'email') setEmailError("");
        if (field === 'gstNumber') setGstError("");
      }
    } catch (err) {
      console.error(`Unique check failed for ${field}:`, err);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setContactError("");
      return;
    }
    const timer = setTimeout(() => {
      validateFieldUniqueness('contact', form.contact);
    }, 400);
    return () => clearTimeout(timer);
  }, [form.contact, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setEmailError("");
      return;
    }
    const timer = setTimeout(() => {
      validateFieldUniqueness('email', form.email);
    }, 400);
    return () => clearTimeout(timer);
  }, [form.email, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setGstError("");
      return;
    }
    const timer = setTimeout(() => {
      validateFieldUniqueness('gstNumber', form.gstNumber);
    }, 400);
    return () => clearTimeout(timer);
  }, [form.gstNumber, isOpen]);

  // Live format errors (derived, so they clear as soon as the value is valid);
  // the *Error states above hold duplicate errors only.
  const contactErr = contactError || phoneFormatError(form.contact);
  const emailErr = emailError || emailFormatError(form.email);
  const gstErr = gstError || gstinFormatError(form.gstNumber);

  // PIN code → State / District / City (India Post). Triggered from the input
  // (not a form.pincode effect) so opening Edit never overwrites a saved
  // address, and the State name is mapped onto the dropdown's spelling
  // ("Jammu & Kashmir" → "Jammu and Kashmir") so it actually shows selected.
  const handlePincodeChange = async (raw: string) => {
    const val = raw.replace(/\D/g, "").slice(0, 6);
    setForm(prev => ({ ...prev, pincode: val }));
    if (val.length !== 6) return;
    setFetchingPincode(true);
    const loc = await lookupPincode(val);
    setFetchingPincode(false);
    if (loc) {
      setForm(prev => (prev.pincode !== val ? prev : {
        ...prev,
        state: loc.state || prev.state,
        district: loc.district || prev.district,
        city: loc.city || prev.city,
      }));
      toast.success("Location details auto-fetched!");
    } else {
      toast.error("PIN code not found — please enter State/City manually.");
    }
  };

  // Auto-fetch GST details via our backend, which proxies GSTVerify and caches results
  const fetchGstDetails = async (gstin: string) => {
    const cleanGst = gstin.trim().toUpperCase();
    if (!GSTIN_RE.test(cleanGst)) {
      return;
    }

    const requestId = ++gstRequest.current;
    setFetchingGst(true);
    try {
      const { data } = await gstApi.verify(cleanGst);
      if (requestId !== gstRequest.current) return;
      if (data.success) {
        const location = data.pinCode ? await lookupPincode(String(data.pinCode)) : null;
        if (requestId !== gstRequest.current) return;
        setForm((prev) => (prev.gstNumber !== cleanGst ? prev : ({
          ...prev,
          name: data.legalName || prev.name,
          billingAddress: data.address || prev.billingAddress,
          // Shipping address is always typed by the user — the GSTIN lookup fills billing only.
          shippingAddress: prev.shippingAddress,
          state: matchState(data.state) || stateFromGstin(cleanGst) || prev.state,
          district: data.district || location?.district || prev.district,
          city: data.city || location?.city || prev.city,
          pincode: String(data.pinCode || prev.pincode),
          gstType: "Registered Business"
        })));
        if (data.legalName) {
          toast.success(`Successfully auto-filled details for "${data.legalName}"`);
        }
      } else {
        setForm((prev) => ({ ...prev, state: prev.state || stateFromGstin(cleanGst), gstType: "Registered Business" }));
      }
    } catch (err: any) {
      if (requestId !== gstRequest.current) return;
      console.warn("GST auto-fill unavailable; continuing with manual entry.", err);
      // Provider outages must not block vendor creation. The State can still be
      // inferred reliably from the first two digits of a valid GSTIN.
      setForm((prev) => ({ ...prev, state: prev.state || stateFromGstin(cleanGst), gstType: "Registered Business" }));

      toast.error(err?.response?.data?.error || "GST details could not be auto-filled. Please enter them manually.");
    } finally {
      if (requestId === gstRequest.current) setFetchingGst(false);
    }
  };

  useEffect(() => {
    gstRequest.current += 1;
    setFetchingGst(false);
    if (isOpen) {
      setVendorStep(1);
      if (initialData) {
        const bal = Number(initialData.openingBalance) || 0;
        let mappedBalanceType = partyType === 'customer' ? "receive" : "pay";
        
        if (partyType === 'vendor') {
           mappedBalanceType = bal < 0 ? "receive" : "pay";
        } else {
           mappedBalanceType = bal < 0 ? "pay" : "receive";
        }

        const hasCustomCredit = initialData.creditLimit !== null && initialData.creditLimit !== undefined && Number(initialData.creditLimit) > 0;

        let asOfDateStr = new Date().toISOString().split("T")[0];
        if (initialData.asOfDate) {
          try {
            asOfDateStr = new Date(initialData.asOfDate).toISOString().split("T")[0];
          } catch {}
        } else if (initialData.createdAt) {
          try {
            asOfDateStr = new Date(initialData.createdAt).toISOString().split("T")[0];
          } catch {}
        }

        setForm({ 
          ...getEmptyForm(partyType), 
          ...initialData,
          name: initialData.name || "",
          contact: initialData.contact || initialData.phone || "",
          email: initialData.email || "",
          billingAddress: initialData.address || initialData.billingAddress || "",
          shippingAddress: initialData.shippingAddress || "",
          state: initialData.state || "",
          district: initialData.district || "",
          city: initialData.city || "",
          pincode: initialData.pinCode || initialData.pincode || "",
          gstNumber: initialData.gstNumber || initialData.gstin || "",
          gstType: initialData.gstType || "Unregistered/Consumer",
          openingBalance: Math.abs(bal) > 0 ? String(Math.abs(bal)) : "",
          openingBalanceType: mappedBalanceType,
          asOfDate: asOfDateStr,
          noCreditLimit: !hasCustomCredit,
          customCreditLimit: hasCustomCredit ? String(initialData.creditLimit) : "",
          category: initialData.category || "",
          paymentTerms: initialData.paymentTerms || "IMMEDIATE",
          status: initialData.status || "ACTIVE",
          isWhiteLabel: initialData.isWhiteLabel === true,
        });
      } else {
        setForm(getEmptyForm(partyType));
      }
    }
  }, [isOpen, initialData, partyType]);

  if (!isOpen) return null;

  const validateVendorStepOne = () => {
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      toast.error("Vendor Name is required.");
      return false;
    }
    if (!/^[A-Za-z0-9\s&.,\-()]+$/.test(trimmedName)) {
      toast.error("Vendor Name must only contain alphanumeric characters, spaces, and standard symbols (& . , - ()).");
      return false;
    }
    if (!form.contact.trim()) {
      toast.error("Contact Number is required.");
      return false;
    }
    if (!/^\d{10}$/.test(form.contact.trim())) {
      toast.error("Contact Number must be a valid 10-digit number.");
      return false;
    }
    if (contactErr) {
      toast.error(contactErr);
      return false;
    }
    if (form.email.trim() && emailErr) {
      toast.error(emailErr);
      return false;
    }
    if (!form.category.trim()) {
      toast.error("Material Category is required.");
      return false;
    }
    if (form.gstNumber.trim() && gstErr) {
      toast.error(gstErr);
      return false;
    }
    if (!form.billingAddress.trim()) {
      toast.error("Billing Address is required.");
      return false;
    }
    if (!form.shippingAddress.trim()) {
      toast.error("Shipping Address is required.");
      return false;
    }
    if (!/^\d{6}$/.test(form.pincode.trim())) {
      toast.error("Pincode must be exactly 6 digits.");
      return false;
    }
    return true;
  };

  const goToVendorStepTwo = () => {
    if (!validateVendorStepOne()) return;
    setVendorStep(2);
  };

  const handleConfirm = async () => {
    if (saving) return;
    if (contactErr || emailErr || gstErr) {
      toast.error(contactErr || emailErr || gstErr || "Please resolve duplicate field errors before saving.");
      return;
    }
    if (form.gstNumber && form.gstNumber.trim() && !GSTIN_RE.test(form.gstNumber.trim().toUpperCase())) {
      toast.error("Please enter a valid 15-character GSTIN (e.g. 33ABCDE1234F1Z5).");
      return;
    }
    setSaving(true);
    try {
      const trimmedName = form.name.trim();
      if (!trimmedName) {
        toast.error(`${nameLabel} is required.`);
        return;
      }

      const nameRegex = /^[A-Za-z0-9\s&.,\-()]+$/;
      if (!nameRegex.test(trimmedName)) {
        toast.error(`${nameLabel} must only contain alphanumeric characters, spaces, and standard symbols (& . , - ()).`);
        return;
      }

      if (!form.contact) {
        if (partyType === 'vendor') {
          toast.error("Contact Number is required.");
          return;
        }
      } else {
        if (!/^\d{10}$/.test(form.contact)) {
          toast.error("Contact Number must be a valid 10-digit number.");
          return;
        }
      }

      if (form.email) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
          toast.error("Please enter a valid email address.");
          return;
        }
      }

      if (form.gstNumber && form.gstNumber.trim()) {
        const cleanGst = form.gstNumber.trim().toUpperCase();
        try {
          if (partyType === 'vendor') {
            const res = await vendorsApi.getAll();
            const allVendors = res.data?.vendors || res.data || [];
            const duplicate = allVendors.find((v: any) => 
              v.id !== initialData?.id && 
              (v.gstNumber || v.gstin || "").trim().toUpperCase() === cleanGst
            );
            if (duplicate) {
              toast.error("GST Number already exists.");
              return;
            }
          }
        } catch (err) {
          console.error("Duplicate GST check failed:", err);
        }
      }

      if (!form.billingAddress || !form.billingAddress.trim()) {
        toast.error("Billing Address is required.");
        return;
      }

      if (!form.shippingAddress || !form.shippingAddress.trim()) {
        toast.error("Shipping Address is required.");
        return;
      }

      const cleanPincode = form.pincode ? form.pincode.replace(/\D/g, "") : "";
      if (!cleanPincode || cleanPincode.length !== 6) {
        toast.error("Pincode must be exactly 6 digits.");
        return;
      }

      // Opening Balance validation (must be non-negative) — Vendor only
      if (partyType === 'vendor') {
        if (!form.category || !form.category.trim()) {
          toast.error("Material Category is required.");
          return;
        }

        if (form.openingBalance !== "") {
          const openingBalNum = Number(form.openingBalance);
          if (isNaN(openingBalNum) || openingBalNum < 0) {
            toast.error("Opening Balance must be a non-negative number.");
            return;
          }
        }

        // As Of Date validation (must not be in the future)
        if (form.asOfDate) {
          const selectedDate = new Date(form.asOfDate);
          const today = new Date();
          selectedDate.setHours(0, 0, 0, 0);
          today.setHours(0, 0, 0, 0);
          if (selectedDate > today) {
            toast.error("As Of Date cannot be in the future.");
            return;
          }
        }

        // Credit Limit validation (must be non-negative and is required if Custom Limit is selected)
        if (!form.noCreditLimit) {
          const limitStr = String(form.customCreditLimit).trim();
          if (limitStr === "") {
            toast.error("Credit Limit is required when Custom Limit is selected.");
            return;
          }
          const limitNum = Number(limitStr);
          if (isNaN(limitNum) || limitNum < 0) {
            toast.error("Credit Limit must be a non-negative number.");
            return;
          }
        }
      }

      let finalOpeningBalance = 0;
      if (partyType === 'vendor') {
        finalOpeningBalance = Number(form.openingBalance) || 0;
        if (form.openingBalanceType === 'receive') finalOpeningBalance = -Math.abs(finalOpeningBalance);
        else finalOpeningBalance = Math.abs(finalOpeningBalance);
      } else {
        finalOpeningBalance = initialData?.openingBalance !== undefined ? Number(initialData.openingBalance) : 0;
      }

      const payload = {
        name: trimmedName,
        contact: form.contact.trim(),
        email: form.email && form.email.trim() ? form.email.trim() : null,
        address: form.billingAddress.trim(),
        billingAddress: form.billingAddress.trim(),
        shippingAddress: form.shippingAddress && form.shippingAddress.trim() ? form.shippingAddress.trim() : null,
        state: form.state && form.state.trim() ? matchState(form.state) : null,
        district: form.district && form.district.trim() ? form.district.trim() : null,
        city: form.city && form.city.trim() ? form.city.trim() : null,
        pincode: cleanPincode,
        gstNumber: form.gstNumber && form.gstNumber.trim() ? form.gstNumber.trim().toUpperCase() : null,
        gstType: form.gstType || "Unregistered/Consumer",
        openingBalance: partyType === 'vendor' ? finalOpeningBalance : (initialData?.openingBalance !== undefined ? Number(initialData.openingBalance) : 0),
        openingBalanceType: partyType === 'vendor' ? form.openingBalanceType : (initialData?.openingBalanceType || null),
        asOfDate: partyType === 'vendor' ? (form.asOfDate || null) : (initialData?.asOfDate || null),
        creditLimit: partyType === 'vendor' ? (form.noCreditLimit ? null : (Number(form.customCreditLimit) || 0)) : (initialData?.creditLimit ?? null),
        category: form.category && form.category.trim() ? form.category.trim() : null,
        paymentTerms: form.paymentTerms || "IMMEDIATE",
        status: form.status || "ACTIVE",
        ...(showWhiteLabel ? { isWhiteLabel: form.isWhiteLabel } : {}),
      };
      
      await onSave(payload);
      onClose();
    } catch (e: any) {
      console.error(e);
      const errMsg = e?.response?.data?.error || e?.response?.data?.message || e?.message || "";
      if (errMsg.toLowerCase().includes("gst") && (errMsg.toLowerCase().includes("exist") || errMsg.toLowerCase().includes("duplicate") || errMsg.toLowerCase().includes("unique"))) {
        toast.error("GST Number already exists.");
      } else if (errMsg) {
        toast.error(errMsg);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-[#13151f] rounded-2xl sm:rounded-[2rem] shadow-2xl w-full max-w-4xl flex flex-col overflow-hidden max-h-[92vh] sm:max-h-[90vh] border border-slate-200 dark:border-white/10 min-w-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between shrink-0 border-b border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] gap-3">
          <h2 className="text-sm sm:text-base font-semibold text-gray-800 dark:text-white truncate flex-1">{displayTitle}</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 dark:hover:bg-white/10 rounded-lg text-gray-500 dark:text-slate-400 transition-colors shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4 sm:space-y-6 min-w-0">

          {(partyType !== 'vendor' || vendorStep === 1) && (
            <>
          {/* Target Scope — read-only */}
          {scopeLabel && (
            <div>
              <label className={sectionLabelClass}>Target Scope</label>
              <div className="w-full border border-orange-200 dark:border-orange-900/40 bg-orange-50 dark:bg-orange-950/30 rounded-lg px-3 py-2.5 text-sm font-semibold text-orange-700 dark:text-orange-400">
                {scopeLabel}
              </div>
            </div>
          )}

          {/* SECTION: Basic Information */}
          <div>
            <label className={sectionLabelClass}>Basic Information</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">{nameLabel} *</label>
                <input
                  placeholder="Enter name..."
                  value={form.name}
                  onChange={(e) => setForm({...form, name: e.target.value})}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">
                  Contact Number {partyType === 'vendor' && <span className="text-rose-500">*</span>}
                </label>
                <input
                  placeholder="10 digits..."
                  value={form.contact}
                  maxLength={10}
                  onChange={(e) => setForm({...form, contact: e.target.value.replace(/\D/g, "")})}
                  className={clsx(
                    "w-full border rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none transition-colors dark:bg-white/5",
                    contactErr ? "border-rose-500 focus:border-rose-500 bg-white dark:bg-white/5 placeholder-gray-400" : "border-gray-300 dark:border-white/10 focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500"
                  )}
                />
                {contactErr && (
                  <p className="text-[11px] text-rose-500 mt-1 font-medium">{contactErr}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Email Address</label>
                <input
                  placeholder="optional@gmail.com"
                  value={form.email}
                  onChange={(e) => setForm({...form, email: e.target.value})}
                  className={clsx(
                    "w-full border rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none transition-colors dark:bg-white/5",
                    emailErr ? "border-rose-500 focus:border-rose-500 bg-white dark:bg-white/5 placeholder-gray-400" : "border-gray-300 dark:border-white/10 focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500"
                  )}
                />
                {emailErr && (
                  <p className="text-[11px] text-rose-500 mt-1 font-medium">{emailErr}</p>
                )}
              </div>
              {partyType === 'vendor' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Material Category <span className="text-rose-500">*</span></label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm({...form, category: e.target.value})}
                      className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                    >
                      <option value="" disabled className="dark:bg-[#13151f] text-gray-400">Select Category</option>
                      <option value="ALL" className="dark:bg-[#13151f]">All</option>
                      <option value="RAW_MATERIAL" className="dark:bg-[#13151f]">Raw Material</option>
                      <option value="FINISHED_GOODS" className="dark:bg-[#13151f]">Finished Goods</option>
                      <option value="PACKAGING" className="dark:bg-[#13151f]">Packaging</option>
                      <option value="EQUIPMENT" className="dark:bg-[#13151f]">Equipment</option>
                      <option value="CONSUMABLES" className="dark:bg-[#13151f]">Consumables</option>
                      <option value="SERVICES" className="dark:bg-[#13151f]">Services</option>
                      <option value="OTHERS" className="dark:bg-[#13151f]">Others</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Credit Period (Payment Terms)</label>
                    <select
                      value={form.paymentTerms}
                      onChange={(e) => setForm({...form, paymentTerms: e.target.value})}
                      className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                    >
                      <option value="IMMEDIATE" className="dark:bg-[#13151f]">Immediate (0 Days)</option>
                      <option value="NET_7" className="dark:bg-[#13151f]">7 Days (Net 7)</option>
                      <option value="NET_30" className="dark:bg-[#13151f]">30 Days (Net 30)</option>
                      <option value="ADVANCE" className="dark:bg-[#13151f]">Advance Payment</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* SECTION: Tax Information */}
          <div>
            <label className={sectionLabelClass}>Tax Information</label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-orange-500 mb-1.5 flex items-center gap-1">
                  GST Number
                  <span className="text-[10px] bg-orange-100 dark:bg-orange-900/30 text-[#f58220] px-1.5 py-0.5 rounded font-normal font-sans">Priority</span>
                </label>
                <div className="relative">
                  <input
                    placeholder="e.g. 29ABCDE1234F1Z5"
                    value={form.gstNumber}
                    maxLength={15}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
                      gstRequest.current += 1;
                      setFetchingGst(false);
                      setForm({...form, gstNumber: val});
                      if (val.length === 15) {
                        fetchGstDetails(val);
                      }
                    }}
                    className={clsx(
                      "w-full border rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none transition-colors uppercase font-mono pr-12 dark:bg-white/5",
                      gstErr ? "border-rose-500 focus:border-rose-500 bg-white dark:bg-white/5 placeholder-gray-400" : "border-gray-300 dark:border-white/10 focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500"
                    )}
                  />
                  {fetchingGst ? (
                    <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-orange-500 animate-spin" />
                  ) : (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 dark:text-slate-500 font-medium">{form.gstNumber.length}/15</span>
                  )}
                </div>
                {gstErr && (
                  <p className="text-[11px] text-rose-500 mt-1 font-medium">{gstErr}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">GST Type</label>
                <select
                  value={form.gstType}
                  onChange={(e) => setForm({...form, gstType: e.target.value})}
                  className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                >
                  <option className="dark:bg-[#13151f]">Unregistered/Consumer</option>
                  <option className="dark:bg-[#13151f]">Registered Business</option>
                  <option className="dark:bg-[#13151f]">Composition Scheme</option>
                </select>
              </div>
            </div>
          </div>

          {/* SECTION: Address */}
          <div>
            <label className={sectionLabelClass}>Address</label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Left Column */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">{partyType === 'customer' ? 'Customer' : 'Vendor'} Billing Address *</label>
                  <textarea
                    rows={3}
                    placeholder="Address..."
                    value={form.billingAddress}
                    onChange={(e) => {
                      const billingAddress = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        billingAddress,
                        ...(prev.shippingAddressEnabled ? { shippingAddress: billingAddress } : {}),
                      }));
                    }}
                    className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500 transition-colors resize-none h-[88px]"
                  />
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={form.shippingAddressEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setForm((prev) => ({
                          ...prev,
                          shippingAddressEnabled: checked,
                          ...(checked ? { shippingAddress: prev.billingAddress } : {}),
                        }));
                      }}
                      className="h-4 w-4 rounded border-gray-300 text-orange-500 accent-[#f58220] focus:ring-orange-400"
                    />
                    Same as billing address
                  </label>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-gray-500 dark:text-slate-400">{partyType === 'customer' ? 'Customer' : 'Vendor'} Shipping Address *</label>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Shipping Address..."
                    value={form.shippingAddress}
                    onChange={(e) => setForm({
                      ...form,
                      shippingAddress: e.target.value,
                      shippingAddressEnabled: false,
                    })}
                    className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500 transition-colors resize-none h-[88px]"
                  />
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Pincode *</label>
                  <div className="relative">
                    <input
                      placeholder="6-digit Pincode"
                      inputMode="numeric"
                      value={form.pincode}
                      onChange={(e) => handlePincodeChange(e.target.value)}
                      maxLength={6}
                      className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 pr-9 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                    />
                    {fetchingPincode && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-orange-500 animate-spin" />}
                  </div>
                  <p className="text-[10px] text-gray-400 dark:text-slate-500 mt-1">State, district and city fill in automatically.</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">State</label>
                    <StateSelect
                      value={form.state}
                      onChange={(v) => setForm({...form, state: v})}
                      className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">City</label>
                    <input
                      placeholder="City"
                      value={form.city}
                      onChange={(e) => setForm({...form, city: e.target.value})}
                      className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">District</label>
                  <input
                    placeholder="District"
                    value={form.district}
                    onChange={(e) => setForm({...form, district: e.target.value})}
                    className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                  />
                </div>
              </div>
            </div>
          </div>

              {showWhiteLabel && (
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isWhiteLabel}
                    onChange={(e) => setForm({ ...form, isWhiteLabel: e.target.checked })}
                    className="mt-0.5 h-4 w-4 accent-orange-500"
                  />
                  <span>
                    <span className="block text-sm font-medium text-gray-700 dark:text-white">White Label customer</span>
                    <span className="block text-[11px] text-gray-400 dark:text-slate-500">Billed at each product&apos;s White Label Cost, with no automatic discount. Applies to new bills.</span>
                  </span>
                </label>
              )}
            </>
          )}

          {/* SECTION: Credit & Balance (Vendor Only) */}
          {partyType === 'vendor' && vendorStep === 2 && (
            <div>
              <label className={sectionLabelClass}>Credit & Balance</label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-blue-500 mb-1.5">Opening Balance</label>
                      <input
                        type="number"
                        placeholder="0.00"
                        value={form.openingBalance}
                        onChange={(e) => setForm({...form, openingBalance: e.target.value})}
                        className="w-full border-2 border-blue-500 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:ring-4 ring-blue-500/10 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">As Of Date</label>
                      <input
                        type="date"
                        value={form.asOfDate}
                        onChange={(e) => setForm({...form, asOfDate: e.target.value})}
                        className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-6 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer group">
                      <div className={clsx(
                        "w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors",
                        form.openingBalanceType === "pay" ? "border-blue-500" : "border-gray-300 dark:border-white/20 group-hover:border-blue-300"
                      )}>
                        {form.openingBalanceType === "pay" && <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />}
                      </div>
                      <input
                        type="radio"
                        name="balanceType"
                        className="hidden"
                        checked={form.openingBalanceType === "pay"}
                        onChange={() => setForm({...form, openingBalanceType: "pay"})}
                      />
                      <span className="text-sm font-medium text-gray-700 dark:text-slate-300">To Pay</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer group">
                      <div className={clsx(
                        "w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors",
                        form.openingBalanceType === "receive" ? "border-emerald-500" : "border-gray-300 dark:border-white/20 group-hover:border-emerald-300"
                      )}>
                        {form.openingBalanceType === "receive" && <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />}
                      </div>
                      <input
                        type="radio"
                        name="balanceType"
                        className="hidden"
                        checked={form.openingBalanceType === "receive"}
                        onChange={() => setForm({...form, openingBalanceType: "receive"})}
                      />
                      <span className="text-sm font-medium text-gray-700 dark:text-slate-300">To Receive</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 sm:gap-3 shrink-0 border-t border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-[#0e1017]">
          <button
            onClick={partyType === 'vendor' && vendorStep === 2 ? () => setVendorStep(1) : onClose}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white transition-colors text-center"
          >
            {partyType === 'vendor' && vendorStep === 2 ? (
              <span className="flex items-center justify-center gap-2"><ArrowLeft size={15} /> Back</span>
            ) : 'Cancel'}
          </button>

          <button
            onClick={partyType === 'vendor' && vendorStep === 1 ? goToVendorStepTwo : handleConfirm}
            disabled={saving}
            className="px-6 py-2.5 sm:py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs sm:text-sm font-semibold transition-all active:scale-95 disabled:opacity-70 flex items-center justify-center gap-2"
          >
            {saving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : partyType === 'vendor' && vendorStep === 1 ? (
              <>Next <ArrowRight size={15} /></>
            ) : saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
