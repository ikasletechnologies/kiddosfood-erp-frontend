"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Layers,
  Package,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import clsx from "clsx";
import { toast } from "react-hot-toast";
import { rawMaterialsApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface MaterialRow {
  id: string;
  name: string;
  sku?: string | null;
  unit: string;
  category: string;
  currentStock: number;
  minimumStock: number;
  hsnCode?: string | null;
  gstRate: number;
  costPrice: number;
  isActive: boolean;
}

const UNIT_OPTIONS = ["KG", "G", "L", "ML", "PCS", "PACK", "BOX"] as const;
const GST_OPTIONS = [0, 5, 12, 18, 28, 40] as const;

const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "RAW_MATERIAL", label: "Raw Material / Consumable" },
  { value: "PACKAGING", label: "Packaging" },
];

interface MaterialFormState {
  name: string;
  unit: string;
  category: string;
  minimumStock: string;
  hsnCode: string;
  gstRate: string;
}

const INITIAL_FORM: MaterialFormState = {
  name: "",
  unit: "KG",
  category: "RAW_MATERIAL",
  minimumStock: "0",
  hsnCode: "",
  gstRate: "5",
};

function formatCategory(cat?: string | null): string {
  if (!cat) return "—";
  return CATEGORY_OPTIONS.find((c) => c.value === cat)?.label || cat.replace(/_/g, " ");
}

export default function FranchiseMaterialsPage() {
  const { user } = useAuth();
  const isSuperAdmin =
    String((user as any)?.role?.name || user?.role || "").toUpperCase() === "SUPER_ADMIN";

  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const [loading, setLoading] = useState(!isSuperAdmin);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialRow | null>(null);
  const [form, setForm] = useState<MaterialFormState>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchMaterials = useCallback(async () => {
    if (isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await rawMaterialsApi.getAll(true, undefined, "FINISHED_GOOD");
      setMaterials(Array.isArray(res.data) ? res.data : []);
    } catch (e: any) {
      const msg =
        e?.response?.data?.error ||
        e?.response?.data?.message ||
        e?.message ||
        "Failed to load materials";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) => {
      const nameMatch = m.name?.toLowerCase().includes(q);
      const skuMatch = m.sku?.toLowerCase().includes(q);
      const catMatch =
        m.category?.toLowerCase().includes(q) ||
        formatCategory(m.category).toLowerCase().includes(q);
      const hsnMatch = m.hsnCode?.toLowerCase().includes(q);
      return Boolean(nameMatch || skuMatch || catMatch || hsnMatch);
    });
  }, [materials, search]);

  const openAddModal = () => {
    setEditingMaterial(null);
    setForm(INITIAL_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (material: MaterialRow) => {
    setEditingMaterial(material);
    setForm({
      name: material.name || "",
      unit: String(material.unit || "KG").toUpperCase(),
      category: material.category || "RAW_MATERIAL",
      minimumStock: String(material.minimumStock ?? 0),
      hsnCode: material.hsnCode || "",
      gstRate: String(material.gstRate ?? 0),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setFormError("Material name is required.");
      return;
    }

    const minStock = form.minimumStock === "" ? 0 : Number(form.minimumStock);
    if (!Number.isFinite(minStock) || minStock < 0) {
      setFormError("Minimum stock must be a number of 0 or more.");
      return;
    }

    const trimmedHsn = form.hsnCode.trim();
    if (trimmedHsn && !/^\d{4,8}$/.test(trimmedHsn)) {
      setFormError("HSN code must be 4 to 8 digits.");
      return;
    }

    const gstRate = Number(form.gstRate);
    const payload = {
      name: trimmedName,
      unit: form.unit,
      category: form.category,
      minimumStock: minStock,
      ...(trimmedHsn ? { hsnCode: trimmedHsn } : {}),
      gstRate: Number.isFinite(gstRate) ? gstRate : 0,
    };

    setSaving(true);
    setFormError(null);
    try {
      if (editingMaterial) {
        await rawMaterialsApi.update(editingMaterial.id, payload);
        toast.success("Material updated successfully");
      } else {
        await rawMaterialsApi.create(payload);
        toast.success("Material created successfully");
      }
      setModalOpen(false);
      await fetchMaterials();
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        "Failed to save material";
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  if (isSuperAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 p-4 sm:p-6 space-y-5 w-full min-w-0 animate-in fade-in duration-300">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-orange-500/10 text-[#f58220] flex items-center justify-center shrink-0">
              <Package size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Materials</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pick a branch on Purchase Orders to work in its books.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totalCount = materials.length;
  const activeCount = materials.filter((m) => m.isActive !== false).length;
  const lowStockCount = materials.filter(
    (m) => Number(m.currentStock ?? 0) <= Number(m.minimumStock ?? 0)
  ).length;

  const categoryChoices = CATEGORY_OPTIONS.some((c) => c.value === form.category)
    ? CATEGORY_OPTIONS
    : [...CATEGORY_OPTIONS, { value: form.category, label: formatCategory(form.category) }];

  const unitChoices = UNIT_OPTIONS.includes(form.unit as any)
    ? [...UNIT_OPTIONS]
    : [...UNIT_OPTIONS, form.unit];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 p-4 sm:p-6 space-y-5 w-full min-w-0 animate-in fade-in duration-300">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-orange-500/10 text-[#f58220] flex items-center justify-center shrink-0">
            <Package size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">Materials</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Manage your branch&apos;s raw materials, packaging and consumables bought from vendors.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchMaterials}
            disabled={loading}
            className="p-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors border border-slate-200 dark:border-slate-700"
            title="Refresh materials"
          >
            <RefreshCw size={16} className={clsx(loading && "animate-spin")} />
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl shadow-sm transition-all cursor-pointer"
          >
            <Plus size={16} /> Add Material
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 w-full min-w-0">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Layers size={20} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Materials</p>
            <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {totalCount}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active Materials</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {activeCount}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={20} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Low Stock</p>
            <p className="text-xl font-black text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
              {lowStockCount}
            </p>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 shadow-sm">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            aria-label="Search materials"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, category or HSN..."
            className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-800 dark:text-white placeholder:text-slate-400 outline-none focus:border-[#f58220] transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Materials List */}
      {loading ? (
        <div className="py-20 text-center space-y-3 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
          <div className="w-8 h-8 border-2 border-[#f58220] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-400">Loading materials…</p>
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/40 rounded-2xl py-12 px-4 flex flex-col items-center justify-center text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertCircle size={24} />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={fetchMaterials}
            className="flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : materials.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl py-16 px-4 flex flex-col items-center justify-center text-center space-y-3">
          <div className="w-14 h-14 bg-orange-50 dark:bg-orange-500/10 rounded-2xl flex items-center justify-center text-[#f58220]">
            <Package size={28} />
          </div>
          <div className="space-y-1 max-w-sm">
            <p className="text-base font-bold text-slate-800 dark:text-white">
              No materials yet. Add the first one to order it from a vendor.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-2 flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer"
          >
            <Plus size={14} /> Add Material
          </button>
        </div>
      ) : filteredMaterials.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl py-12 px-4 text-center">
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
            No materials match your search.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[820px]">
              <thead className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
                <tr className="text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Minimum</th>
                  <th className="px-4 py-3">HSN</th>
                  <th className="px-4 py-3 text-right">GST %</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {filteredMaterials.map((item) => (
                  <tr
                    key={item.id}
                    className={clsx(
                      "hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors",
                      item.isActive === false && "opacity-60"
                    )}
                  >
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      <span>{item.name}</span>
                      {item.isActive === false && (
                        <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {item.sku || "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {formatCategory(item.category)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 uppercase">
                      {item.unit || "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {Number(item.currentStock ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {Number(item.minimumStock ?? 0)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {item.hsnCode || "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {Number(item.gstRate ?? 0)}%
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                      ₹{Number(item.costPrice ?? 0).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 hover:bg-orange-50 hover:text-[#f58220] dark:hover:bg-slate-600 transition-colors cursor-pointer"
                      >
                        <Edit2 size={12} /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Material Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="material-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h2
                id="material-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {editingMaterial ? "Edit Material" : "Add Material"}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close"
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 text-xs font-semibold text-rose-700 dark:text-rose-300"
                >
                  {formError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="material-name"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Material Name *
                </label>
                <input
                  id="material-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Cooking Oil, Packaging Pouch"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#f58220] transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="material-unit"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    Unit *
                  </label>
                  <select
                    id="material-unit"
                    required
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#f58220] transition-colors"
                  >
                    {unitChoices.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="material-category"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    Category
                  </label>
                  <select
                    id="material-category"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#f58220] transition-colors"
                  >
                    {categoryChoices.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="material-minimum-stock"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    Minimum Stock
                  </label>
                  <input
                    id="material-minimum-stock"
                    type="number"
                    min="0"
                    step="any"
                    value={form.minimumStock}
                    onChange={(e) => setForm({ ...form, minimumStock: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#f58220] transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="material-hsn"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    HSN Code
                  </label>
                  <input
                    id="material-hsn"
                    type="text"
                    inputMode="numeric"
                    value={form.hsnCode}
                    onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                    placeholder="4-8 digits"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#f58220] transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="material-gst"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    GST %
                  </label>
                  <select
                    id="material-gst"
                    value={form.gstRate}
                    onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-[#f58220] transition-colors"
                  >
                    {GST_OPTIONS.map((rate) => (
                      <option key={rate} value={String(rate)}>
                        {rate}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stock comes in through a Goods Receipt. Finished products come from HQ.
              </p>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-700 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 bg-[#f58220] hover:bg-[#e8740e] text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
