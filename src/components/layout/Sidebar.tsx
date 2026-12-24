"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  LogOut,
  ChevronRight,
  ChevronUp,
  Plus,
  Receipt,
  ChevronDown,
  Sun,
  Moon,
  Landmark,
  Store,
  X as CloseIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  ShieldCheck,
} from "lucide-react";

import { useState, useRef, useEffect, useCallback } from "react";
import { clsx } from "clsx";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import { useSidebar } from "@/context/SidebarContext";
import { useChat } from "@/context/ChatContext";
import { useUnseenWebsiteOrders } from "@/lib/use-unseen-website-orders";
import { useFranchiseWaiting } from "@/lib/use-franchise-waiting";
import { SUPER_ADMIN_SIDEBAR, franchiseMenuSections } from "@/config/navigation";

export default function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentQuery = searchParams?.toString();
  const fullPath = currentQuery ? `${pathname}?${currentQuery}` : pathname;
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const { isCollapsed, toggleCollapsed, isMobileOpen, closeMobile } = useSidebar();
  const { totalUnread: chatUnread } = useChat();

  const [expandedMenus, setExpandedMenus] = useState<string[]>(["Sales CRM", "PROCUREMENT", "PRODUCTION"]);
  const [collapsedSections, setCollapsedSections] = useState<string[]>([]);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const navRef = useRef<HTMLElement>(null);

  const toggleMenu = (label: string) => {
    if (isCollapsed) {
      // The collapsed bar has no room for the submenu: open the sidebar on it.
      toggleCollapsed();
      setExpandedMenus((prev) => (prev.includes(label) ? prev : [...prev, label]));
      return;
    }
    setExpandedMenus((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]
    );
  };

  const toggleSection = (section: string) => {
    setCollapsedSections((prev) =>
      prev.includes(section) ? prev.filter((s) => s !== section) : [...prev, section]
    );
  };

  const userRole = user?.role?.toUpperCase() || "";
  const isFranchiseUser = userRole === "FRANCHISE_ADMIN";
  const unseenWebsiteOrders = useUnseenWebsiteOrders(userRole === "SUPER_ADMIN");
  const franchiseWaiting = useFranchiseWaiting(userRole === "SUPER_ADMIN");
  const badgeCounts: Record<string, number> = {
    chat: chatUnread,
    "website-orders": unseenWebsiteOrders,
    "franchise-requests": franchiseWaiting.requests,
    "franchise-orders": franchiseWaiting.orders + franchiseWaiting.payments,
  };
  const sections = isFranchiseUser ? franchiseMenuSections : SUPER_ADMIN_SIDEBAR;

  // Third-level menus (Reports > category > report): accordion — only one
  // category open at a time. Opening a report directly (deep link, refresh,
  // back/forward) opens its category automatically.
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const isLinkActive = useCallback(
    (href: string) => pathname === href || fullPath === href,
    [pathname, fullPath]
  );
  useEffect(() => {
    for (const section of sections) {
      for (const item of section.items) {
        const active = item.groups?.find((g) => g.children.some((c) => isLinkActive(c.href)));
        if (active) {
          setOpenGroup(active.label);
          return;
        }
      }
    }
  }, [sections, isLinkActive]);
  const toggleGroup = (label: string) => setOpenGroup((prev) => (prev === label ? null : label));

  if (pathname === "/login") return null;

  return (
    <>
      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm lg:hidden z-[90] animate-in fade-in duration-200"
          onClick={closeMobile}
        />
      )}

      <aside
        className={clsx(
          "fixed inset-y-0 left-0 lg:relative flex flex-col h-screen shrink-0 z-[100] lg:z-50",
          "bg-white dark:bg-[#0b0c10] border-r border-slate-200/70 dark:border-white/5",
          "transition-all duration-300 ease-in-out",
          isCollapsed ? "lg:w-[80px]" : "lg:w-[270px] shadow-[0_4px_24px_rgba(0,0,0,0.02)]",
          isMobileOpen
            ? "translate-x-0 w-[270px] shadow-2xl"
            : "-translate-x-full lg:translate-x-0"
        )}
      >
        {/* ── Brand Header ─────────────────────── */}
        <div
          className={clsx(
            "flex items-center border-b border-slate-100 dark:border-white/5 shrink-0 transition-all duration-300",
            isCollapsed ? "px-3 py-4 justify-center" : "px-5 py-4 justify-between"
          )}
        >
          <Link
            href="/"
            className={clsx(
              "flex items-center gap-2.5 transition-all duration-300",
              isCollapsed ? "w-10 h-10 justify-center" : "w-full"
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Kiddos Foods ERP"
              className={clsx(
                "object-contain transition-all duration-300",
                isCollapsed ? "w-8 h-8" : "h-9 max-w-[170px]"
              )}
            />
          </Link>

          {/* Mobile Close Button */}
          {(!isCollapsed || isMobileOpen) && (
            <button
              onClick={closeMobile}
              className="lg:hidden p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 text-slate-400 hover:text-slate-700 transition-colors shrink-0"
            >
              <CloseIcon size={18} />
            </button>
          )}
        </div>

        {/* ── Search Bar (Visible only when expanded) ── */}
        {!isCollapsed && (
          <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/5 shrink-0">
            <div className="relative group">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#F58220] transition-colors"
                size={14}
              />
              <input aria-label="Search modules"
                type="text"
                placeholder="Search modules..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 rounded-xl pl-9 pr-7 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#11131c] focus:border-orange-500/40 focus:ring-2 focus:ring-orange-500/10 outline-none transition-all"
              />
              {searchTerm && (
                <CloseIcon
                  size={14}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 transition-colors"
                  onClick={() => setSearchTerm("")}
                />
              )}
            </div>
          </div>
        )}

        {/* ── Navigation Tree ─────────────────────────── */}
        <nav
          ref={navRef}
          className="flex-1 overflow-y-auto custom-scrollbar px-3 py-3 space-y-6"
        >
          {sections.map((section) => {
            const filteredItems = section.items.filter(
              (item) => !user || item.roles.includes(userRole)
            );

            const finalItems = filteredItems.filter((item) => {
              if (!searchTerm) return true;
              const term = searchTerm.trim().toLowerCase();
              if (section.title.toLowerCase().includes(term)) return true;
              if (item.label.toLowerCase().includes(term)) return true;
              if (item.children?.some((c) => c.label.toLowerCase().includes(term)))
                return true;
              if (item.groups?.some((g) => g.label.toLowerCase().includes(term)))
                return true;
              return false;
            });

            if (finalItems.length === 0) return null;

            const isSectionCollapsed =
              collapsedSections.includes(section.title) && !searchTerm;

            return (
              <div key={section.title} className="space-y-1">
                {/* Section Header */}
                {!isCollapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(section.title)}
                    className="w-full px-2.5 py-1.5 flex items-center justify-between group/sec text-left"
                  >
                    <span className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400 group-hover/sec:text-emerald-800 dark:group-hover/sec:text-emerald-300 transition-colors">
                      {section.title}
                    </span>
                    <ChevronDown
                      size={12}
                      className={clsx(
                        "text-emerald-600/60 dark:text-emerald-400/60 transition-transform duration-200",
                        isSectionCollapsed && "-rotate-90"
                      )}
                    />
                  </button>
                ) : (
                  <div className="h-px bg-slate-100 dark:bg-white/5 my-2 mx-2" />
                )}

                {/* Section Items */}
                <div
                  className={clsx(
                    "space-y-0.5 transition-all duration-200 overflow-hidden",
                    isSectionCollapsed ? "max-h-0 opacity-0" : "max-h-[2000px] opacity-100"
                  )}
                >
                  {finalItems.map((item) => {
                    const itemIcon = item.icon;
                    const hasChildren = !!item.children?.length;
                    const hasActiveChild =
                      hasChildren &&
                      item.children!.some(
                        (c) => pathname === c.href || fullPath === c.href
                      );
                    // A child route being open (fresh load, deep link, or
                    // browser back/forward) should expand its parent
                    // submenu automatically, not just leave the parent row
                    // highlighted with the list collapsed.
                    const isExpanded =
                      expandedMenus.includes(item.label) || !!searchTerm || hasActiveChild;

                    const currentReportParent =
                      pathname === "/reports"
                        ? searchParams?.get("parent") || "production"
                        : null;
                    // Only a flat, childless item (Production/Inventory/
                    // Inventory Ledger/Franchise) uses the bare-category
                    // "/reports?parent=X" pattern that this special-case
                    // exists for. A subgroup parent (Transaction Reports,
                    // Party Reports, etc.) also happens to have a first
                    // child whose href starts the same way — it must fall
                    // through to the general active/expand logic below
                    // instead, or its own highlight would never match.
                    const isReportItem = !hasChildren && item.href.startsWith("/reports?parent=");
                    const itemReportParent = isReportItem
                      ? item.href.replace("/reports?parent=", "")
                      : null;

                    const isActive = isReportItem
                      ? pathname === "/reports" && currentReportParent === itemReportParent
                      : pathname === item.href || fullPath === item.href || hasActiveChild;

                    const isHovered = hoveredItem === item.label;
                    const isComingSoon = item.isComingSoon;
                    const IconComponent = itemIcon;
                    const badgeCount = item.badge ? badgeCounts[item.badge] : 0;

                    return (
                      <div
                        key={item.label}
                        className="relative"
                        onMouseEnter={() => setHoveredItem(item.label)}
                        onMouseLeave={() => setHoveredItem(null)}
                      >
                        {/* Menu Item Link/Button */}
                        <div
                          onClick={() => {
                            if (hasChildren) {
                              toggleMenu(item.label);
                            }
                          }}
                          className={clsx(
                            "group/nav flex items-center select-none transition-all duration-200 relative rounded-2xl",
                            isCollapsed
                              ? "justify-center w-11 h-11 mx-auto"
                              : "px-3 py-2.5 gap-2.5",
                            isComingSoon
                              ? "opacity-50 cursor-not-allowed"
                              : "cursor-pointer",
                            isActive
                              ? "bg-orange-50/90 dark:bg-orange-950/30 text-slate-900 dark:text-white font-bold"
                              : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.03] hover:text-slate-900 dark:hover:text-slate-200"
                          )}
                        >
                          {/* Collapsed: the whole icon is the link */}
                          {isCollapsed && !hasChildren && !isComingSoon && (
                            <Link href={item.href} aria-label={item.label} onClick={closeMobile} className="absolute inset-0 z-10 rounded-2xl" />
                          )}

                          {/* Active Left Indicator Pill (Expanded) */}
                          {!isCollapsed && isActive && (
                            <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F58220]" />
                          )}

                          {/* Prefix Icon (Visible ONLY when collapsed) */}
                          {IconComponent && isCollapsed && (
                            <div
                              className={clsx(
                                "flex items-center justify-center shrink-0 transition-transform duration-200",
                                isActive
                                  ? "text-[#F58220] dark:text-orange-400"
                                  : "text-slate-400 group-hover/nav:text-slate-700 dark:group-hover/nav:text-slate-300"
                              )}
                            >
                              <IconComponent
                                size={19}
                                strokeWidth={isActive ? 2.4 : 1.9}
                              />
                              {badgeCount > 0 && (
                                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#F58220] ring-2 ring-white dark:ring-[#0b0c10]" />
                              )}
                            </div>
                          )}

                          {/* Label (Expanded) */}
                          {!isCollapsed && (
                            <>
                              {hasChildren ? (
                                <span className="flex-1 text-xs font-semibold truncate tracking-tight">
                                  {item.label}
                                </span>
                              ) : isComingSoon ? (
                                <span className="flex-1 text-xs font-semibold truncate tracking-tight text-slate-400">
                                  {item.label}
                                </span>
                              ) : (
                                <Link
                                  href={item.href}
                                  className="flex-1 text-xs font-semibold truncate tracking-tight"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    closeMobile();
                                  }}
                                >
                                  {item.label}
                                </Link>
                              )}

                              {badgeCount > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#F58220] text-white text-[10px] font-bold flex items-center justify-center">
                                  {badgeCount > 99 ? "99+" : badgeCount}
                                </span>
                              )}

                              {item.isComingSoon && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-100 dark:bg-white/5 text-slate-400 uppercase tracking-widest">
                                  Soon
                                </span>
                              )}

                              {hasChildren && (
                                <ChevronRight
                                  size={13}
                                  className={clsx(
                                    "text-slate-400 transition-transform duration-200",
                                    isExpanded && "rotate-90 text-[#F58220]"
                                  )}
                                />
                              )}
                            </>
                          )}
                        </div>

                        {/* Collapsed Tooltip */}
                        {isCollapsed && isHovered && (
                          <div className="absolute left-full top-1/2 -translate-y-1/2 ml-3 z-[200] pointer-events-none animate-in fade-in zoom-in-95 duration-150">
                            <div className="bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-xl whitespace-nowrap flex items-center gap-1.5 border border-slate-700">
                              <span>{item.label}</span>
                            </div>
                          </div>
                        )}

                        {/* Grouped submenu (Reports > category > report) */}
                        {!isCollapsed && item.groups && isExpanded && (
                          <div className="pl-5 mt-1 space-y-0.5 relative">
                            <div className="absolute left-4 top-0 bottom-2 w-px bg-slate-200/80 dark:bg-white/5" />
                            {item.groups.map((group) => {
                              const term = searchTerm.trim().toLowerCase();
                              const groupMatches = !term || group.label.toLowerCase().includes(term);
                              const visibleChildren = groupMatches
                                ? group.children
                                : group.children.filter((c) => c.label.toLowerCase().includes(term));
                              if (visibleChildren.length === 0) return null;

                              const groupHasActive = group.children.some((c) => isLinkActive(c.href));
                              const groupOpen = openGroup === group.label || !!searchTerm;
                              const GroupIcon = group.icon;

                              return (
                                <div key={group.label}>
                                  <button
                                    type="button"
                                    onClick={() => toggleGroup(group.label)}
                                    className={clsx(
                                      "w-full flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-xl text-xs text-left transition-all",
                                      groupHasActive
                                        ? "text-slate-900 dark:text-white font-bold"
                                        : "text-slate-600 dark:text-slate-400 font-semibold hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                                    )}
                                  >
                                    {GroupIcon && (
                                      <GroupIcon size={13} className={clsx("shrink-0", groupHasActive ? "text-[#F58220]" : "text-slate-400")} />
                                    )}
                                    <span className="flex-1 truncate">{group.label}</span>
                                    <ChevronRight
                                      size={12}
                                      className={clsx(
                                        "text-slate-400 transition-transform duration-200 shrink-0",
                                        groupOpen && "rotate-90 text-[#F58220]"
                                      )}
                                    />
                                  </button>

                                  {groupOpen && (
                                    <div className="ml-[18px] pl-3 border-l border-slate-200/80 dark:border-white/5 mt-0.5 mb-1 space-y-0.5">
                                      {visibleChildren.map((child) => {
                                        const isChildActive = isLinkActive(child.href);
                                        return (
                                          <Link
                                            key={child.href}
                                            href={child.href}
                                            onClick={closeMobile}
                                            className={clsx(
                                              "block px-2.5 py-1.5 rounded-lg text-xs font-medium truncate transition-all",
                                              isChildActive
                                                ? "text-[#F58220] bg-orange-50/80 dark:bg-orange-950/20 font-bold"
                                                : "text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                                            )}
                                          >
                                            {child.label}
                                          </Link>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Submenu Children */}
                        {!isCollapsed && hasChildren && !item.groups && isExpanded && (
                          <div className="pl-7 mt-1 space-y-0.5 relative">
                            <div className="absolute left-4 top-0 bottom-2 w-px bg-slate-200/80 dark:bg-white/5" />
                            {item.children?.map((child) => {
                              if (searchTerm) {
                                const term = searchTerm.trim().toLowerCase();
                                const matchesChild = child.label
                                  .toLowerCase()
                                  .includes(term);
                                if (!matchesChild) return null;
                              }

                              const isChildActive =
                                pathname === child.href || fullPath === child.href;

                              return (
                                <Link
                                  key={child.href}
                                  href={child.href}
                                  onClick={closeMobile}
                                  className={clsx(
                                    "flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
                                    isChildActive
                                      ? "text-[#F58220] bg-orange-50/80 dark:bg-orange-950/20 font-bold"
                                      : "text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                                  )}
                                >
                                  <span className="truncate">{child.label}</span>
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* ── Footer / Collapse Toggle ─────────────────── */}
        <div className="p-3 border-t border-slate-100 dark:border-white/5 shrink-0 bg-slate-50/50 dark:bg-white/[0.01]">
          <button
            type="button"
            onClick={toggleCollapsed}
            className={clsx(
              "w-full flex items-center justify-center gap-2 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-all text-xs font-bold",
              isCollapsed && "px-0"
            )}
            title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {isCollapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <>
                <PanelLeftClose size={16} />
                <span className="truncate text-[11px] uppercase tracking-wider">Collapse Menu</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
