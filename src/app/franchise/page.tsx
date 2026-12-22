"use client";

import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import FranchisePhoto from "@/components/franchise/FranchisePhoto";
import FranchiseDocuments from "@/components/franchise/FranchiseDocuments";
import FranchisePhotoUpload, { photoPayload } from "@/components/franchise/FranchisePhotoUpload";
import { SlideOver } from "@/components/ui/SlideOver";
import {
  Building2,
  Plus,
  X,
  MapPin,
  User,
  Phone,
  FileText,
  Edit2,
  Trash2,
  RefreshCw,
  Search,
  Shield,
  Key,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle2,
  Power,
  Sparkles,
  MoreVertical,
  Activity,
  Users
} from "lucide-react";
import { clsx } from "clsx";
import { franchiseApi, userGovernanceApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { toast } from "react-hot-toast";
import {
  validateAadhaar,
  validateEmail,
  validateGstin,
  validatePan,
  validatePassword,
  validatePincode,
  type FranchiseFieldErrors,
} from "@/lib/franchise-validation";

const STATUS_STYLES: Record<string, { label: string; color: string; bg: string; border: string; dot: string }> = {
  ACTIVE: {
    label: "Active",
    color: "text-emerald-700 dark:text-emerald-400",
    bg: "bg-emerald-50 dark:bg-emerald-500/10",
    border: "border-emerald-200 dark:border-emerald-500/20",
    dot: "bg-emerald-500",
  },
  INACTIVE: {
    label: "Inactive",
    color: "text-red-700 dark:text-red-400",
    bg: "bg-red-50 dark:bg-red-500/10",
    border: "border-red-200 dark:border-red-500/20",
    dot: "bg-red-500",
  },
  PENDING: {
    label: "Pending Setup",
    color: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-50 dark:bg-amber-500/10",
    border: "border-amber-200 dark:border-amber-500/20",
    dot: "bg-amber-500",
  },
};

const EMPTY_FORM = {
  name: "",
  location: "",
  ownerName: "",
  contactNum: "",
  aadhaarNumber: "",
  panNumber: "",
  gstNumber: "",
  address: "",
  pincode: "",
  isUpcountry: false,
  status: "ACTIVE",
  dashboardPassword: "",
  adminUser: {
    email: "",
    password: "",
    fullName: "",
  },
};

const EMPTY_USER_FORM = { fullName: "", email: "", password: "" };

export default function FranchisePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user: currentUser } = useAuth();
  const [franchises, setFranchises] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  // Field errors returned by the API (e.g. duplicate email); cleared per field on edit.
  const [serverErrors, setServerErrors] = useState<FranchiseFieldErrors>({});
  // Edit mode: Aadhaar is never sent back in full, so the input starts empty
  // (= keep the saved value) and this flag requests its removal.
  const [clearAadhaar, setClearAadhaar] = useState(false);
  const [photoFile,setPhotoFile] = useState<File | null>(null);
  const [removePhoto,setRemovePhoto] = useState(false);

  useEffect(() => {
    if (!loading && currentUser && currentUser.role === "FRANCHISE_ADMIN") {
      router.push("/franchise/dashboard");
    }
  }, [currentUser, loading, router]);

  const [activeTab, setActiveTab] = useState<"info" | "users" | "documents">("info");
  const [selectedFranchiseUsers, setSelectedFranchiseUsers] = useState<any[]>([]);
  const [notification, setNotification] = useState<{
    type: "error" | "success" | "info";
    title: string;
    message: string;
  } | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);
  const [confirmToggle, setConfirmToggle] = useState<any>(null);
  const [resettingPassword, setResettingPassword] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (confirmToggle || confirmDelete) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [confirmToggle, confirmDelete]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmToggle) setConfirmToggle(null);
        if (confirmDelete) setConfirmDelete(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmToggle, confirmDelete]);

  const [showAddUser, setShowAddUser] = useState(false);
  const [userForm, setUserForm] = useState(EMPTY_USER_FORM);
  // Active franchise logins that belong to no franchise (they cannot see or
  // save anything until a Super Admin links them).
  const [unlinkedUsers, setUnlinkedUsers] = useState<any[]>([]);
  const [usersError, setUsersError] = useState("");
  const [editingUser, setEditingUser] = useState<any>(null);
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const fetchFranchises = useCallback(async () => {
    setLoading(true);
    try {
      const res = await franchiseApi.getAll();
      // Franchise.isHQ is the one real definition of HQ (see
      // FranchiseService.getHqFranchise) — not a name/id guess. The
      // "Distribution Center" name exclusion is a separate, unrelated
      // demo-data filter and is left as-is.
      const cleanList = (res.data ?? []).filter(
        (f: any) =>
          !f.isHQ &&
          !f.name.includes("Distribution Center")
      );
      setFranchises(cleanList);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFranchises();
  }, [fetchFranchises]);

  const openCreate = () => {
    setPhotoFile(null);setRemovePhoto(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setServerErrors({});
    setClearAadhaar(false);
    setActiveTab("info");
    setShowForm(true);
  };

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      openCreate();
      router.replace("/franchise");
    }
  }, [searchParams, router]);

  const fetchUsers = useCallback(async (fId: string) => {
    setLoadingUsers(true);
    setUsersError("");
    try {
      const [own, all] = await Promise.all([
        userGovernanceApi.getByFranchise(fId),
        userGovernanceApi.getAll(0, 500),
      ]);
      setSelectedFranchiseUsers(own.data || []);
      setUnlinkedUsers((all.data || []).filter((u: any) => u.role === "FRANCHISE_ADMIN" && !u.franchiseId && u.is_active));
    } catch (e: any) {
      setSelectedFranchiseUsers([]);
      setUnlinkedUsers([]);
      setUsersError(e.response?.data?.error || "Could not load the logins. Please try again.");
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const openEdit = async (f: any, tab: "info" | "documents" = "info") => {
    setPhotoFile(null);setRemovePhoto(false);
    setEditing(f);
    setForm({
      name: f.name,
      location: f.location,
      ownerName: f.ownerName,
      contactNum: f.contactNum,
      aadhaarNumber: "",
      panNumber: f.panNumber ?? "",
      gstNumber: f.gstNumber ?? "",
      address: f.address ?? "",
      pincode: f.pincode ?? "",
      isUpcountry: f.isUpcountry === true,
      status: f.status ?? "ACTIVE",
      dashboardPassword: f.dashboardPassword || "",
      adminUser: { email: "", password: "", fullName: "" },
    });
    setServerErrors({});
    setClearAadhaar(false);
    setActiveTab(tab);
    setShowForm(true);
    setShowAddUser(false);
    setEditingUser(null);
    setUserForm(EMPTY_USER_FORM);
    fetchUsers(f.id);
  };

  const isValidContactNum = (v: string) => /^\d{10}$/.test(v);

  // Inline errors: optional Aadhaar/PAN only error once something is typed;
  // Email ID / Password (create only) only once the user starts typing.
  const fieldErrors: FranchiseFieldErrors = {
    aadhaarNumber: validateAadhaar(form.aadhaarNumber) || serverErrors.aadhaarNumber,
    panNumber: validatePan(form.panNumber) || serverErrors.panNumber,
    gstNumber: validateGstin(form.gstNumber) || serverErrors.gstNumber,
    address: serverErrors.address,
    pincode: validatePincode(form.pincode) || serverErrors.pincode,
    email: (form.adminUser.email && validateEmail(form.adminUser.email)) || serverErrors.email,
    password: (form.adminUser.password && validatePassword(form.adminUser.password)) || serverErrors.password,
    contactNum: serverErrors.contactNum,
  };
  const isFranchiseFormValid =
    (!form.contactNum || isValidContactNum(form.contactNum)) &&
    !validateAadhaar(form.aadhaarNumber) &&
    !validatePan(form.panNumber) &&
    !validateGstin(form.gstNumber) &&
    !validatePincode(form.pincode) &&
    (!!editing || (!validateEmail(form.adminUser.email) && !validatePassword(form.adminUser.password)));
  const userEmailError = userForm.email ? validateEmail(userForm.email) : undefined;
  const userPasswordError = userForm.password ? validatePassword(userForm.password) : undefined;
  const isUserFormValid =
    !!userForm.fullName.trim() && !validateEmail(userForm.email) && (editingUser ? !userPasswordError : !validatePassword(userForm.password));
  const clearServerError = (key: keyof FranchiseFieldErrors) =>
    setServerErrors((e) => ({ ...e, [key]: undefined }));

  const handleSave = async () => {
    if (form.contactNum && !isValidContactNum(form.contactNum)) {
      setNotification({
        type: "error",
        title: "Invalid Contact Number",
        message: "Enter a valid 10-digit mobile number.",
      });
      return;
    }
    if (!isFranchiseFormValid) return;
    setSaving(true);
    setServerErrors({});
    const panNumber = form.panNumber.trim().toUpperCase();
    const gstNumber = form.gstNumber.trim().toUpperCase();
    const address = form.address.trim();
    const pincode = form.pincode.trim();
    const aadhaarNumber = form.aadhaarNumber.replace(/\s/g, "");
    try {
      const photo=photoFile ? await photoPayload(photoFile) : removePhoto ? null : undefined;
      if (editing) {
        const { adminUser, aadhaarNumber: _a, ...updateData } = form;
        await franchiseApi.update(editing.id, {
          ...updateData,
          ...(photo!==undefined ? {photo} : {}),
          panNumber,
          gstNumber,
          address,
          pincode,
          // Empty = keep the saved Aadhaar; null = remove it.
          aadhaarNumber: clearAadhaar ? null : aadhaarNumber || undefined,
        });
      } else {
        // Email ID is sent exactly as entered (trimmed) — never auto-completed
        // into an address; the backend re-validates it and checks duplicates.
        await franchiseApi.create({
          ...form,
          ...(photo!==undefined ? {photo} : {}),
          panNumber,
          gstNumber,
          address,
          pincode,
          aadhaarNumber,
          adminUser: { ...form.adminUser, email: form.adminUser.email.trim() },
        });
      }
      setShowForm(false);
      fetchFranchises();
      setNotification({
        type: "success",
        title: editing ? "Update Successful" : "Franchise Created",
        message: `${form.name} has been ${editing ? "updated" : "registered"} successfully.`,
      });
    } catch (e: any) {
      if (e.response?.data?.fieldErrors) setServerErrors(e.response.data.fieldErrors);
      setNotification({
        type: "error",
        title: "Save Failed",
        message: e.response?.data?.error || e.message || "Failed to save franchise",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyAndRedirect = async (f: any) => {
    if (currentUser?.role === "SUPER_ADMIN") {
      window.location.href = `/franchise/dashboard?id=${f.id}`;
    } else {
      window.location.href = `/franchise/dashboard`;
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await franchiseApi.delete(confirmDelete.id);
      setConfirmDelete(null);
      fetchFranchises();
      setNotification({
        type: "success",
        title: "Franchise Deleted",
        message: "The franchise record has been permanently removed.",
      });
    } catch (e: any) {
      setNotification({
        type: "error",
        title: "Deletion Error",
        message: e?.response?.data?.error ?? "Failed to delete franchise",
      });
    }
  };

  const handleCreateUser = async () => {
    if (!isUserFormValid) return;
    setSaving(true);
    try {
      const payload: any = { fullName: userForm.fullName.trim(), email: userForm.email.trim() };
      if (userForm.password) payload.password = userForm.password;

      if (editingUser) {
        await userGovernanceApi.update(editingUser.id, payload);
      } else {
        await userGovernanceApi.create({ ...payload, role: "FRANCHISE_ADMIN", franchiseId: editing.id });
      }

      setShowAddUser(false);
      setEditingUser(null);
      setUserForm(EMPTY_USER_FORM);
      fetchUsers(editing.id);
      setNotification({
        type: "success",
        title: editingUser ? "User Updated" : "Admin Added",
        message: `Account for ${userForm.fullName} has been ${editingUser ? "updated" : "created"}.`,
      });
    } catch (e: any) {
      setNotification({
        type: "error",
        title: "Operation Failed",
        message: e.response?.data?.error || "Failed to process user request",
      });
    } finally {
      setSaving(false);
    }
  };

  // Link a stray login to this franchise, or switch a login on / off.
  const handleUserAccess = async (u: any, change: { franchiseId: string } | { is_active: boolean }) => {
    setSaving(true);
    try {
      await userGovernanceApi.update(u.id, change);
      await fetchUsers(editing.id);
      toast.success("franchiseId" in change ? `${u.fullName} now belongs to ${editing.name}. They must sign in again.` : `${u.fullName}'s login is ${change.is_active ? "active" : "blocked"}.`);
    } catch (e: any) {
      toast.error(e.response?.data?.error || "Failed to update the login");
    } finally {
      setSaving(false);
    }
  };

  const executeToggleStatus = async () => {
    if (!confirmToggle) return;
    const f = confirmToggle;
    const newStatus = f.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      await franchiseApi.update(f.id, { status: newStatus });
      setConfirmToggle(null);
      fetchFranchises();
      toast.success(`${f.name} is now ${newStatus.toLowerCase()}.`);
    } catch (e: any) {
      toast.error(e.response?.data?.error || "Failed to update status");
    }
  };

  const handlePasswordReset = async (userId: string) => {
    if (!newPassword) return;
    setSaving(true);
    try {
      await userGovernanceApi.resetPassword(userId, { password: newPassword });
      setResettingPassword(null);
      setNewPassword("");
      setNotification({
        type: "success",
        title: "Password Reset",
        message: "User password has been updated successfully.",
      });
    } catch (e: any) {
      const errorMsg = e.response?.data?.error || e.response?.data?.message || "Failed to reset password";
      setNotification({
        type: "error",
        title: "Reset Failed",
        message: errorMsg,
      });
    } finally {
      setSaving(false);
    }
  };

  const filtered = franchises.filter(
    (f) =>
      !search ||
      f.name?.toLowerCase().includes(search.trim().toLowerCase()) ||
      f.location?.toLowerCase().includes(search.trim().toLowerCase()) ||
      f.ownerName?.toLowerCase().includes(search.trim().toLowerCase())
  );

  if (!currentUser || currentUser.role === "FRANCHISE_ADMIN") {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center animate-pulse">
          <Shield size={40} className="mx-auto text-orange-400 mb-4" />
          <p className="text-slate-500 font-bold tracking-widest uppercase text-xs">
            Authenticating Permissions...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 bg-slate-50 dark:bg-slate-900 min-h-screen text-slate-800 dark:text-slate-100 print:bg-white print:p-0 w-full min-w-0">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4 justify-end items-start sm:items-center print:hidden border-b border-slate-200 dark:border-slate-800 pb-4 w-full min-w-0">

        {currentUser.role === "SUPER_ADMIN" && (
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            {/* Search */}
            <div className="flex items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-1 shadow-sm">
              <div className="flex items-center px-2 text-slate-400">
                <Search size={14} />
              </div>
              <input aria-label="Search franchises"
                type="text"
                placeholder="Search franchises..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-transparent border-none text-slate-700 dark:text-slate-200 focus:ring-0 p-1 font-semibold text-sm outline-none w-44"
              />
              {search && (
                <button onClick={() => setSearch("")} className="px-2 text-slate-400 hover:text-orange-500">
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Actions */}
            <button
              onClick={fetchFranchises}
              title="Refresh Data"
              className="p-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-sm transition-all duration-150 active:scale-95"
            >
              <RefreshCw size={16} className={clsx(loading && "animate-spin")} />
            </button>
            <button
              onClick={openCreate}
              className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-bold text-sm shadow-sm transition-all duration-150 active:scale-95 flex items-center gap-2"
            >
              <Plus size={16} /> Add Franchise
            </button>
          </div>
        )}
      </div>

      {/* Stats Summary Row */}
      <div className="flex flex-col lg:flex-row gap-4 print:hidden">
        <div className="flex items-center gap-3 flex-1 flex-wrap">
          {[
            {
              label: "Total Franchise",
              value: franchises.length,
              icon: Building2,
              color: "text-indigo-600",
              bg: "bg-indigo-50 dark:bg-indigo-950/20",
              borderColor: "border-indigo-200 dark:border-indigo-900/30",
            },
            {
              label: "Active Franchise",
              value: franchises.filter((f) => f.status === "ACTIVE").length,
              icon: Activity,
              color: "text-emerald-600",
              bg: "bg-emerald-50 dark:bg-emerald-950/20",
              borderColor: "border-emerald-200 dark:border-emerald-900/30",
            },
            {
              label: "Inactive Franchise",
              value: franchises.filter((f) => f.status === "INACTIVE").length,
              icon: AlertTriangle,
              color: "text-amber-600",
              bg: "bg-amber-50 dark:bg-amber-950/20",
              borderColor: "border-amber-200 dark:border-amber-900/30",
            },
            {
              label: "Administrators",
              value: franchises.reduce((acc, f) => acc + (f._count?.users || 0), 0),
              icon: Users,
              color: "text-violet-600",
              bg: "bg-violet-50 dark:bg-violet-950/20",
              borderColor: "border-violet-200 dark:border-violet-900/30",
            },
          ].map((s) => (
            <div
              key={s.label}
              className={clsx(
                "flex items-center gap-3 px-4 py-3 rounded-xl border shadow-sm bg-white dark:bg-slate-800 flex-1 min-w-[200px]",
                s.borderColor
              )}
            >
              <div className={clsx("p-2 rounded-lg", s.bg)}>
                <s.icon size={16} className={s.color} />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                  {s.label}
                </p>
                <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums leading-tight">
                  {s.value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Grid */}
      {loading ? (
        <div className="py-20 text-center space-y-3">
          <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 animate-pulse">
            Loading franchises...
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-20 text-center space-y-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm">
          <Building2 size={40} className="text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-400">
            {search ? "No franchises match your search." : "No franchises found."}
          </p>
          {!search && (
            <button
              onClick={openCreate}
              className="text-orange-500 font-bold hover:underline text-sm"
            >
              Register your first franchise
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 w-full min-w-0">
          {filtered.map((f) => {
            const isActive = f.status === "ACTIVE";
            const conf = STATUS_STYLES[f.status ?? "ACTIVE"] ?? STATUS_STYLES.ACTIVE;

            return (
              <div
                key={f.id}
                className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-shadow"
              >
                <FranchisePhoto photo={f.photo} name={f.name || "Franchise"} className="h-36 w-full rounded-none border-b border-slate-100 dark:border-slate-700" />
                {/* Card Header */}
                <div className="p-5 border-b border-slate-100 dark:border-slate-700/60 bg-slate-50/50 dark:bg-slate-900/30 flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1 leading-tight">
                      {f.name || "Unnamed Branch"}
                      {f.isUpcountry && <span className="ml-2 align-middle text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">Upcountry</span>}
                    </h3>
                    <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-xs font-semibold">
                      <MapPin size={12} className="text-orange-500" />
                      {f.location || "Location not provided"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setConfirmToggle(f)}
                      className={clsx(
                        "p-1.5 rounded-lg transition-colors",
                        isActive
                          ? "text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                          : "text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                      )}
                      title={isActive ? "Set Inactive" : "Set Active"}
                    >
                      <Power size={14} />
                    </button>
                    {currentUser.role === "SUPER_ADMIN" && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEdit(f)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/20 transition-colors"
                          title="Edit"
                        >
                          <Edit2 size={14} />
                        </button>
                        {!isActive && (
                          <button
                            onClick={() => setConfirmDelete(f)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-5 flex-1 space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 text-sm">
                      <div className="w-7 h-7 rounded-lg bg-orange-50 dark:bg-orange-950/20 flex items-center justify-center shrink-0">
                        <User size={14} className="text-orange-600 dark:text-orange-400" />
                      </div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {f.ownerName || "No Owner"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/20 flex items-center justify-center shrink-0">
                        <Phone size={14} className="text-blue-600 dark:text-blue-400" />
                      </div>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {f.contactNum || "No Contact"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="p-4 border-t border-slate-100 dark:border-slate-700/60 space-y-3 bg-slate-50/50 dark:bg-slate-900/30">
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider",
                      conf.bg,
                      conf.color,
                      conf.border
                    )}
                  >
                    <span className={clsx("w-1.5 h-1.5 rounded-full shrink-0", conf.dot)} />
                    {conf.label}
                  </span>
                  <div className="flex min-w-0 flex-wrap gap-2">
                    {currentUser?.role === "SUPER_ADMIN" && <button type="button" onClick={() => openEdit(f, "documents")} className="flex min-w-0 flex-1 basis-36 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-orange-200 bg-white px-2 py-2.5 text-xs font-semibold text-orange-700 hover:bg-orange-50 dark:bg-slate-900"><FileText size={14} aria-hidden="true" className="shrink-0"/>Update Documents</button>}
                    <button
                      onClick={() => handleVerifyAndRedirect(f)}
                      className="flex min-w-0 flex-1 basis-36 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-orange-200 bg-orange-50 px-2 py-2.5 text-xs font-semibold text-orange-700 hover:bg-orange-100 dark:bg-orange-950/30"
                    >
                      <Eye size={12} />
                      Dashboard
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SlideOver Form */}
      <SlideOver
        isOpen={showForm}
        onClose={() => {
          setShowForm(false);
          setShowAddUser(false);
          setEditingUser(null);
        }}
        title={editing ? "Branch Settings" : "Add New Branch"}
        size="lg"
      >
        {showForm && (
          <div className="flex flex-col min-h-[calc(100vh-8rem)]">
            <p className="text-sm text-slate-500 font-medium mb-6">
              Configure branch details and primary administrators.
            </p>

            <div className="flex-1 space-y-6">
              {editing && (
                <div className="flex gap-2 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    onClick={() => setActiveTab("info")}
                    className={clsx(
                      "flex-1 py-2.5 rounded-lg text-sm font-bold transition-all",
                      activeTab === "info"
                        ? "bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-400 shadow-sm"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    )}
                  >
                    Branch Details
                  </button>
                  <button
                    onClick={() => setActiveTab("users")}
                    className={clsx(
                      "flex-1 py-2.5 rounded-lg text-sm font-bold transition-all",
                      activeTab === "users"
                        ? "bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-400 shadow-sm"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    )}
                  >
                    Administrators
                  </button>
                  {currentUser?.role === "SUPER_ADMIN" && <button type="button" onClick={() => setActiveTab("documents")} className={clsx("flex-1 py-2.5 rounded-lg text-sm font-bold transition-all", activeTab === "documents" ? "bg-white dark:bg-slate-700 text-orange-600 shadow-sm" : "text-slate-500")}>Documents</button>}
                </div>
              )}

              {activeTab === "documents" && editing ? <FranchiseDocuments key={editing.id} franchiseId={editing.id} franchiseName={editing.name} manage={currentUser?.role === "SUPER_ADMIN"} /> : activeTab === "info" ? (
                <div className="space-y-5">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                      Branch Name
                    </label>
                    <input
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all"
                      placeholder="e.g. Coimbatore Main"
                    />
                  </div>
                  <FranchisePhotoUpload file={photoFile} photo={editing?.photo} removed={removePhoto} disabled={saving} error={serverErrors.photo} onChange={file=>{setPhotoFile(file);setRemovePhoto(file===null);clearServerError("photo");}} />
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                      Location
                    </label>
                    <input
                      value={form.location}
                      onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                      className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all"
                      placeholder="City / Area"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                        Owner Name
                      </label>
                      <input
                        value={form.ownerName}
                        onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))}
                        className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all"
                        placeholder="Owner Name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                        Contact Number
                      </label>
                      <input
                        value={form.contactNum}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            contactNum: e.target.value.replace(/\D/g, "").slice(0, 10),
                          }));
                          clearServerError("contactNum");
                        }}
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        className={clsx(
                          "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all",
                          fieldErrors.contactNum && "!border-red-400"
                        )}
                        placeholder="10-digit mobile number"
                      />
                      {fieldErrors.contactNum && (
                        <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.contactNum}</p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                        Aadhaar Number
                      </label>
                      <input
                        value={form.aadhaarNumber}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            aadhaarNumber: e.target.value.replace(/\D/g, "").slice(0, 12),
                          }));
                          clearServerError("aadhaarNumber");
                        }}
                        inputMode="numeric"
                        maxLength={12}
                        autoComplete="off"
                        disabled={clearAadhaar}
                        className={clsx(
                          "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all disabled:opacity-50",
                          fieldErrors.aadhaarNumber && "!border-red-400"
                        )}
                        placeholder={
                          editing?.hasAadhaar && !clearAadhaar
                            ? `${editing.aadhaarMasked ?? "Saved"} (blank = keep)`
                            : "12-digit Aadhaar (optional)"
                        }
                      />
                      {fieldErrors.aadhaarNumber && (
                        <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.aadhaarNumber}</p>
                      )}
                      {editing?.hasAadhaar && (
                        <label className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={clearAadhaar}
                            onChange={(e) => {
                              setClearAadhaar(e.target.checked);
                              if (e.target.checked) setForm((f) => ({ ...f, aadhaarNumber: "" }));
                            }}
                          />
                          Remove saved Aadhaar
                        </label>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                        PAN Number
                      </label>
                      <input
                        value={form.panNumber}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            panNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
                          }));
                          clearServerError("panNumber");
                        }}
                        maxLength={10}
                        autoComplete="off"
                        className={clsx(
                          "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all",
                          fieldErrors.panNumber && "!border-red-400"
                        )}
                        placeholder="AAAAA9999A (optional)"
                      />
                      {fieldErrors.panNumber && (
                        <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.panNumber}</p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                        GSTIN
                      </label>
                      <input
                        value={form.gstNumber}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            gstNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15),
                          }));
                          clearServerError("gstNumber");
                        }}
                        maxLength={15}
                        autoComplete="off"
                        className={clsx(
                          "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all",
                          fieldErrors.gstNumber && "!border-red-400"
                        )}
                        placeholder="27AAAAA0000A1Z5 (optional)"
                      />
                      <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Printed on this branch&apos;s bills and e-way bills
                      </p>
                      {fieldErrors.gstNumber && (
                        <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.gstNumber}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                        PIN Code
                      </label>
                      <input
                        value={form.pincode}
                        onChange={(e) => {
                          setForm((f) => ({
                            ...f,
                            pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                          }));
                          clearServerError("pincode");
                        }}
                        inputMode="numeric"
                        maxLength={6}
                        autoComplete="off"
                        className={clsx(
                          "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all",
                          fieldErrors.pincode && "!border-red-400"
                        )}
                        placeholder="6-digit PIN (optional)"
                      />
                      {fieldErrors.pincode && (
                        <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.pincode}</p>
                      )}
                    </div>
                  </div>
                  {!editing?.isHQ && (
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isUpcountry}
                        onChange={(e) => setForm((f) => ({ ...f, isUpcountry: e.target.checked }))}
                        className="mt-0.5 h-4 w-4 accent-orange-500"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900 dark:text-white">Upcountry Franchise</span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">Buys at each product&apos;s Upcountry Franchise price. Applies to new orders and bills.</span>
                      </span>
                    </label>
                  )}
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                      Address
                    </label>
                    <input
                      value={form.address}
                      onChange={(e) => {
                        setForm((f) => ({
                          ...f,
                          address: e.target.value.slice(0, 300),
                        }));
                        clearServerError("address");
                      }}
                      maxLength={300}
                      className={clsx(
                        "w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all",
                        fieldErrors.address && "!border-red-400"
                      )}
                      placeholder="Branch address (optional)"
                    />
                    {fieldErrors.address && (
                      <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.address}</p>
                    )}
                  </div>

                  {!editing && (
                    <div className="mt-6 p-5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-4">
                      <h4 className="font-bold text-sm text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 pb-2">
                        Primary Admin Account
                      </h4>
                      <div className="space-y-4 pt-2">
                        <div>
                          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                            Full Name
                          </label>
                          <input
                            value={form.adminUser.fullName}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                adminUser: { ...f.adminUser, fullName: e.target.value },
                              }))
                            }
                            className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 transition-all"
                            placeholder="Full Name"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                              Email ID <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="email"
                              autoComplete="off"
                              value={form.adminUser.email}
                              onChange={(e) => {
                                setForm((f) => ({
                                  ...f,
                                  adminUser: { ...f.adminUser, email: e.target.value },
                                }));
                                clearServerError("email");
                              }}
                              className={clsx(
                                "w-full px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 transition-all",
                                fieldErrors.email && "!border-red-400"
                              )}
                              placeholder="admin@example.com"
                            />
                            {fieldErrors.email && (
                              <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.email}</p>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                              Password <span className="text-red-500">*</span>
                            </label>
                            <div className="relative">
                              <input
                                type={showAdminPassword ? "text" : "password"}
                                value={form.adminUser.password}
                                onChange={(e) => {
                                  const pass = e.target.value;
                                  setForm((prev) => ({
                                    ...prev,
                                    dashboardPassword: pass,
                                    adminUser: { ...prev.adminUser, password: pass },
                                  }));
                                  clearServerError("password");
                                }}
                                autoComplete="new-password"
                                className={clsx(
                                  "w-full px-4 py-2 pr-10 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 transition-all",
                                  fieldErrors.password && "!border-red-400"
                                )}
                                placeholder="Min. 8 characters"
                              />
                              <button
                                type="button"
                                onClick={() => setShowAdminPassword((v) => !v)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-orange-500 transition-colors"
                                tabIndex={-1}
                                aria-label={showAdminPassword ? "Hide password" : "Show password"}
                              >
                                {showAdminPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                            </div>
                            {fieldErrors.password && (
                              <p className="mt-1 text-[11px] font-semibold text-red-500">{fieldErrors.password}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {showAddUser ? (
                    <div className="p-5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl space-y-4">
                      <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-slate-700">
                        <h4 className="font-bold text-sm text-slate-800 dark:text-slate-200">
                          {editingUser ? "Edit Branch Admin" : "New Branch Admin"}
                        </h4>
                        <button
                          onClick={() => {
                            setShowAddUser(false);
                            setEditingUser(null);
                            setUserForm(EMPTY_USER_FORM);
                          }}
                          className="text-xs font-bold text-orange-500 hover:underline"
                        >
                          Back to List
                        </button>
                      </div>

                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                            Full Name
                          </label>
                          <input
                            value={userForm.fullName}
                            onChange={(e) => setUserForm((u) => ({ ...u, fullName: e.target.value }))}
                            className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 transition-all"
                            placeholder="e.g. John Doe"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                            Email / Login ID
                          </label>
                          <input
                            value={userForm.email}
                            onChange={(e) => setUserForm((u) => ({ ...u, email: e.target.value }))}
                            className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 transition-all"
                            placeholder="e.g. branch@example.com"
                            autoComplete="off"
                          />
                          {userEmailError && <p className="mt-1 text-[11px] font-semibold text-red-500">{userEmailError}</p>}
                        </div>

                        {!editingUser && (
                          <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                              Password
                            </label>
                            <input
                              type="password"
                              value={userForm.password}
                              onChange={(e) => setUserForm((u) => ({ ...u, password: e.target.value }))}
                              className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 transition-all"
                              placeholder="Min. 8 characters"
                              autoComplete="new-password"
                            />
                            {userPasswordError && <p className="mt-1 text-[11px] font-semibold text-red-500">{userPasswordError}</p>}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
                        <h4 className="font-bold text-sm text-slate-800 dark:text-slate-200">
                          Branch Administrators
                        </h4>
                        <button
                          onClick={() => {
                            setEditingUser(null);
                            setUserForm(EMPTY_USER_FORM);
                            setShowAddUser(true);
                          }}
                          className="text-xs font-bold text-orange-500 bg-orange-50 dark:bg-orange-950/30 px-3 py-1.5 rounded-lg hover:bg-orange-100 dark:hover:bg-orange-950/50 transition-colors"
                        >
                          + New Admin
                        </button>
                      </div>

                      <div className="space-y-3">
                        {loadingUsers ? (
                          <p className="text-sm font-semibold text-slate-400 text-center py-6">
                            Loading admins...
                          </p>
                        ) : usersError ? (
                          <div role="alert" className="text-center py-6 text-sm font-semibold text-red-500">
                            {usersError}{" "}
                            <button type="button" onClick={() => fetchUsers(editing.id)} className="underline">Retry</button>
                          </div>
                        ) : selectedFranchiseUsers.length === 0 ? (
                          <div className="text-center py-8 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                            <Users size={24} className="mx-auto text-slate-300 mb-2" />
                            <p className="text-sm font-semibold text-slate-500">
                              No branch admins configured yet.
                            </p>
                          </div>
                        ) : (
                          selectedFranchiseUsers.map((u) => {
                            const isResetting = resettingPassword === u.id;
                            return (
                              <div
                                key={u.id}
                                className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col gap-3"
                              >
                                <div className="flex justify-between items-center w-full">
                                  <div>
                                    <p className="font-bold text-sm text-slate-900 dark:text-white">
                                      {u.fullName}
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                                      {u.email}
                                      {u.is_active === false && <span className="ml-2 font-bold text-red-500">Blocked</span>}
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => handleUserAccess(u, { is_active: u.is_active === false })}
                                      disabled={saving}
                                      className="p-2 rounded-lg text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/30 transition-colors disabled:opacity-50"
                                      title={u.is_active === false ? "Allow Login" : "Block Login"}
                                    >
                                      <Power size={16} />
                                    </button>
                                    <button
                                      onClick={() => {
                                        setEditingUser(u);
                                        setUserForm({
                                          fullName: u.fullName,
                                          email: u.email,
                                          password: "",
                                        });
                                        setShowAddUser(true);
                                      }}
                                      className="p-2 rounded-lg text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/30 transition-colors"
                                      title="Edit Admin"
                                    >
                                      <Edit2 size={16} />
                                    </button>
                                    {!isResetting && (
                                      <button
                                        onClick={() => {
                                          setResettingPassword(u.id);
                                          setNewPassword("");
                                        }}
                                        className="p-2 rounded-lg text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/30 transition-colors"
                                        title="Reset Password"
                                      >
                                        <Key size={16} />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {isResetting && (
                                  <div className="flex gap-2 items-center mt-2 pt-3 border-t border-slate-100 dark:border-slate-700">
                                    <input
                                      type="password"
                                      placeholder="New password"
                                      value={newPassword}
                                      onChange={(e) => setNewPassword(e.target.value)}
                                      className="flex-1 px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-orange-500"
                                    />
                                    <button
                                      onClick={() => handlePasswordReset(u.id)}
                                      disabled={saving || !newPassword}
                                      className="px-3 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 text-white rounded-lg text-xs font-bold transition-all"
                                    >
                                      {saving ? "..." : "Save"}
                                    </button>
                                    <button
                                      onClick={() => setResettingPassword(null)}
                                      className="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-bold transition-all"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      {!loadingUsers && unlinkedUsers.length > 0 && (
                        <div className="space-y-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                          <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                            Logins with no franchise. They cannot use the ERP until you link them.
                          </p>
                          {unlinkedUsers.map((u) => (
                            <div key={u.id} className="p-3 flex justify-between items-center gap-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20">
                              <div className="min-w-0">
                                <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{u.fullName}</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{u.email}</p>
                              </div>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleUserAccess(u, { franchiseId: editing.id })}
                                className="shrink-0 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-lg text-xs font-bold"
                              >
                                Link to {editing?.name}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {activeTab !== "documents" && <div className="mt-8 pt-5 border-t border-slate-200 dark:border-slate-800 flex gap-3 justify-end">
              <button
                onClick={() => {
                  if (showAddUser) {
                    setShowAddUser(false);
                    setEditingUser(null);
                  } else {
                    setShowForm(false);
                  }
                }}
                className="px-5 py-2.5 font-bold text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-all"
              >
                Cancel
              </button>
              <button
                onClick={showAddUser ? handleCreateUser : handleSave}
                disabled={
                  saving ||
                  (showAddUser
                    ? !isUserFormValid
                    : !isFranchiseFormValid)
                }
                className="px-6 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white rounded-lg font-bold text-sm transition-all shadow-sm"
              >
                {saving
                  ? "Saving..."
                  : showAddUser
                  ? editingUser
                    ? "Update Admin"
                    : "Create Admin"
                  : "Save Franchise"}
              </button>
            </div>}
          </div>
        )}
      </SlideOver>

      {/* Delete Confirmation Modal */}
      {confirmDelete && mounted && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={() => setConfirmDelete(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* Full-screen Backdrop */}
          <div
            className="absolute inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-[2px] transition-opacity"
            aria-hidden="true"
          />

          {/* Modal Card */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm sm:max-w-md bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 text-center animate-in zoom-in-95 duration-200 min-w-0"
          >
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="w-14 h-14 sm:w-16 sm:h-16 bg-rose-50 dark:bg-rose-950/40 rounded-2xl flex items-center justify-center mx-auto mb-4 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/30">
              <Trash2 className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>

            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Delete Franchise
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
              Are you sure you want to delete{" "}
              <span className="font-bold text-slate-900 dark:text-white">
                "{confirmDelete.name}"
              </span>
              ? This action cannot be undone.
            </p>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="w-full px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 transition-all cursor-pointer flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="w-full px-4 py-2.5 bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:shadow transition-all cursor-pointer flex items-center justify-center"
              >
                Delete
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Toggle Status Confirmation Modal */}
      {confirmToggle && mounted && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={() => setConfirmToggle(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* Full-screen Backdrop */}
          <div
            className="absolute inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-[2px] transition-opacity"
            aria-hidden="true"
          />

          {/* Modal Card */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm sm:max-w-md bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 text-center animate-in zoom-in-95 duration-200 min-w-0"
          >
            <button
              type="button"
              onClick={() => setConfirmToggle(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div
              className={clsx(
                "w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 border transition-colors",
                confirmToggle.status === "ACTIVE"
                  ? "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 border-rose-100 dark:border-rose-900/30"
                  : "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/30"
              )}
            >
              <Power className="h-7 w-7 sm:h-8 sm:w-8" />
            </div>

            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
              {confirmToggle.status === "ACTIVE" ? "Set Franchise Inactive" : "Set Franchise Active"}
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6 leading-relaxed">
              Are you sure you want to set{" "}
              <span className="font-bold text-slate-900 dark:text-white">
                "{confirmToggle.name}"
              </span>{" "}
              to {confirmToggle.status === "ACTIVE" ? "inactive" : "active"}?
            </p>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button
                type="button"
                onClick={() => setConfirmToggle(null)}
                className="w-full px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 transition-all cursor-pointer flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeToggleStatus}
                className={clsx(
                  "w-full px-4 py-2.5 text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm hover:shadow active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center",
                  confirmToggle.status === "ACTIVE"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                )}
              >
                {confirmToggle.status === "ACTIVE" ? "Set Inactive" : "Set Active"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Notification Modal */}
      <Modal
        isOpen={!!notification}
        onClose={() => setNotification(null)}
        title={notification?.title || "Notification"}
        size="sm"
      >
        <div className="flex flex-col items-center text-center space-y-4 py-4">
          <div
            className={clsx(
              "w-16 h-16 rounded-full flex items-center justify-center",
              notification?.type === "success"
                ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
                : "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400"
            )}
          >
            {notification?.type === "success" ? (
              <CheckCircle2 size={32} />
            ) : (
              <AlertTriangle size={32} />
            )}
          </div>
          <p className="text-slate-700 dark:text-slate-300 text-sm font-medium px-4">
            {notification?.message}
          </p>
          <div className="w-full pt-4">
            <button
              onClick={() => setNotification(null)}
              className="w-full py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-bold text-sm transition-all shadow-sm"
            >
              Dismiss
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
