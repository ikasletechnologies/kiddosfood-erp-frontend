"use client";

import { useAuth } from "@/context/AuthContext";

export default function Layout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const role = (user?.role as any)?.name || user?.role;
  return ["SUPER_ADMIN", "FRANCHISE_ADMIN"].includes(role) ? (
    <div className="p-3 md:p-6 space-y-4 text-sm text-gray-800 dark:text-gray-100 [&_h2]:font-semibold [&_h2]:text-base">
      {children}
    </div>
  ) : null;
}
