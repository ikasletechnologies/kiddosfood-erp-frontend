"use client";

import { usePathname } from "next/navigation";
import BranchScope from "@/components/branch/BranchScope";

/** Screens that are not one branch's purchase books. */
const NO_FILTER = ["/purchases/inward", "/purchases/rfq", "/purchases/qc", "/purchases/hire-vendors"];

export default function PurchasesLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  if (NO_FILTER.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return <>{children}</>;
  return <BranchScope kind="purchases">{children}</BranchScope>;
}
