import { useEffect, useRef, useState } from "react";
import { settingsApi } from "@/lib/api/user.api";

export interface SellerDetails {
  name: string;
  address: string;
  gstin: string;
  state: string;
  email: string;
  phone: string;
  city?: string;
  pincode?: string;
}

export function useSellerDetails<T extends SellerDetails>(
  franchiseId: string | null | undefined,
  fallback: T
): { details: T; loading: boolean } {
  const targetId = franchiseId?.trim() || "";
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;

  const [state, setState] = useState<{
    resolvedFor: string;
    details: T | null;
  }>({
    resolvedFor: "",
    details: null,
  });

  useEffect(() => {
    if (!targetId) return;
    let cancelled = false;

    settingsApi
      .getCompanyProfile(targetId)
      .then((res) => {
        if (cancelled) return;
        const d = res?.data;
        const fb = fallbackRef.current;
        if (d && typeof d === "object") {
          setState({
            resolvedFor: targetId,
            details: {
              ...fb,
              name: d.name || d.companyName || fb.name,
              address: d.address ?? "",
              gstin: d.gstin ?? d.gstNumber ?? "",
              state: d.state ?? fb.state,
              email: d.email ?? "",
              phone: d.phone ?? "",
              city: d.city ?? "",
              pincode: d.pincode ?? "",
            } as T,
          });
        } else {
          setState({
            resolvedFor: targetId,
            details: { ...fb, gstin: "" } as T,
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setState({
          resolvedFor: targetId,
          details: { ...fallbackRef.current, gstin: "" } as T,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [targetId]);

  if (!targetId) {
    return { details: fallback, loading: false };
  }

  if (state.resolvedFor === targetId && state.details) {
    return { details: state.details, loading: false };
  }

  return {
    details: { ...fallback, gstin: "" } as T,
    loading: true,
  };
}
