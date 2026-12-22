'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { accountsApi } from '@/lib/api';
import {
  Plus,
  Pencil,
  Trash2,
  Wallet,
  Building2,
  Smartphone,
  ChevronRight,
  Landmark,
} from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import { SlideOver } from '@/components/ui/SlideOver';
import clsx from 'clsx';

const MAX_ACCOUNT_BALANCE = 1_000_000_000_000; // ₹1 trillion — matches backend guard

const EMPTY_FORM = { name: '', type: 'CASH', balance: '' };

export default function AccountsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState<any>(null); // the account being edited; null while creating
  const [saving, setSaving] = useState(false);

  const fetchAccounts = async () => {
    setLoading(true);
    try {
      const res = await accountsApi.getAll();
      setAccounts(res.data || []);
    } catch (e) {
      showToast("Failed to load accounts", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const openForm = (account: any = null) => {
    setEditing(account);
    setFormData(account ? { name: account.name, type: account.type, balance: String(account.balance) } : EMPTY_FORM);
    setShowAddForm(true);
  };

  // Once money has moved, the type and balance come from the transactions.
  const nameOnly = !!editing?.hasHistory;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const name = formData.name.trim();
    if (!name) return showToast("Account name is required", "error");

    const balance = Number(formData.balance) || 0;
    if (Math.abs(balance) > MAX_ACCOUNT_BALANCE) {
      return showToast(`Opening balance looks too large — please check for extra digits (max ₹${MAX_ACCOUNT_BALANCE.toLocaleString("en-IN")})`, "error");
    }

    setSaving(true);
    try {
      if (editing) {
        await accountsApi.update(editing.id, nameOnly ? { name } : { name, type: formData.type as any, balance });
      } else {
        await accountsApi.create({ name, type: formData.type as any, balance });
      }
      showToast(editing ? "Account updated" : "Financial account active", "success");
      setShowAddForm(false);
      fetchAccounts();
    } catch (e: any) {
      showToast(e.response?.data?.error || `Failed to ${editing ? 'update' : 'create'} account`, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure? This cannot be undone if the account has history.")) return;
    try {
      await accountsApi.delete(id);
      showToast("Account decommissioned", "success");
      fetchAccounts();
    } catch (e: any) {
      showToast(e.response?.data?.error || "Cannot delete active account", "error");
    }
  };

  const totalLiquidity = accounts.reduce((acc, curr) => acc + curr.balance, 0);
  const bankHoldings = accounts.filter(a => a.type === 'BANK').reduce((acc, curr) => acc + curr.balance, 0);
  const cashDigital = accounts.filter(a => a.type !== 'BANK').reduce((acc, curr) => acc + curr.balance, 0);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 w-full min-w-0">
      {/* Page Header Toolbar */}
      <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3 flex items-center justify-end w-full min-w-0">
        <button
          onClick={() => openForm()}
          className="flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-sm font-semibold px-4 py-2 rounded-lg shadow-sm transition-colors"
        >
          <Plus className="h-4 w-4" /> Create Account
        </button>
      </div>

      <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5 w-full min-w-0">
        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 w-full min-w-0">
          {[
            { label: "Total Liquidity", value: `₹${totalLiquidity.toLocaleString("en-IN")}`, color: "text-gray-700 dark:text-slate-200", dot: "bg-gray-400" },
            { label: "Bank Holdings", value: `₹${bankHoldings.toLocaleString("en-IN")}`, sub: `${accounts.filter(a => a.type === 'BANK').length} accounts`, color: "text-blue-600 dark:text-blue-400", dot: "bg-blue-500" },
            { label: "Cash & Digital", value: `₹${cashDigital.toLocaleString("en-IN")}`, sub: `${accounts.filter(a => a.type !== 'BANK').length} wallets`, color: "text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
          ].map(s => (
            <div key={s.label} className="bg-white dark:bg-card rounded-lg border border-gray-200 dark:border-white/5 px-4 py-3 flex items-center gap-3 shadow-sm">
              <div className={clsx("w-2.5 h-2.5 rounded-full shrink-0", s.dot)} />
              <div>
                <p className="text-xs text-gray-500 dark:text-slate-400">{s.label}{s.sub ? ` · ${s.sub}` : ''}</p>
                <p className={clsx("text-lg font-bold", s.color)}>{s.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Accounts List */}
        {loading ? (
          <div className="py-20 text-center text-sm text-gray-400 dark:text-slate-500">Loading accounts…</div>
        ) : accounts.length === 0 ? (
          <div className="bg-white dark:bg-card border border-gray-200 dark:border-white/5 rounded-lg py-20 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-16 h-16 bg-orange-50 dark:bg-orange-500/10 rounded-full flex items-center justify-center">
              <Landmark className="h-8 w-8 text-[#f58220]" />
            </div>
            <div>
              <p className="text-gray-800 dark:text-white font-semibold">No Financial Accounts Found</p>
              <p className="text-gray-500 dark:text-slate-400 text-sm mt-1">Create your first one to begin operations.</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {accounts.map(acc => (
              <div
                key={acc.id}
                onClick={() => router.push(`/banking/accounts/${acc.id}`)}
                className="bg-white dark:bg-card border border-gray-200 dark:border-white/5 rounded-lg p-5 space-y-4 hover:shadow-sm dark:hover:border-white/10 transition-all group cursor-pointer"
              >
                <div className="flex items-start justify-between">
                  <div className={clsx(
                    "p-2.5 rounded-lg",
                    acc.type === 'CASH' ? "bg-orange-50 dark:bg-orange-500/10 text-[#f58220]" :
                    acc.type === 'BANK' ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400" :
                    "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                  )}>
                    {acc.type === 'CASH' ? <Wallet size={18} /> :
                     acc.type === 'BANK' ? <Building2 size={18} /> :
                     <Smartphone size={18} />}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={clsx(
                      "px-2 py-0.5 rounded-full text-[10px] font-semibold border",
                      acc.status === 'ACTIVE' ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20" : "bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/20"
                    )}>
                      {acc.status}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); openForm(acc); }}
                      title="Edit account"
                      aria-label={`Edit ${acc.name}`}
                      className="p-1.5 text-gray-400 dark:text-slate-400 hover:text-[#f58220] hover:bg-orange-50 dark:hover:bg-orange-500/10 rounded-md transition-colors"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      title="Delete account"
                      aria-label={`Delete ${acc.name}`}
                      onClick={(e) => { e.stopPropagation(); handleDelete(acc.id); }}
                      className="p-1.5 text-gray-300 dark:text-slate-500 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-medium text-gray-400 dark:text-slate-400 bg-gray-100 dark:bg-white/5 px-1.5 py-0.5 rounded">{acc.accountCode}</span>
                  <h3 className="text-base font-bold text-gray-800 dark:text-white mt-1.5">{acc.name}</h3>
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                    {acc.type === 'BANK' ? 'Bank Account' : acc.type === 'CASH' ? 'Cash Drawer' : 'Digital Wallet'}
                  </p>
                </div>

                {/* Last Transaction Preview */}
                <div className="p-3 bg-gray-50 dark:bg-white/[0.02] border border-gray-100 dark:border-white/5 rounded-lg space-y-1">
                  <p className="text-[10px] text-gray-400 dark:text-slate-500">Last Activity</p>
                  {acc.lastTransaction ? (
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-600 dark:text-slate-300 truncate max-w-[120px]">{acc.lastTransaction.note}</span>
                      <span className={clsx(
                        "text-xs font-bold",
                        acc.lastTransaction.type === 'INFLOW' ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                      )}>
                        {acc.lastTransaction.type === 'INFLOW' ? '+' : '-'}₹{acc.lastTransaction.amount.toLocaleString()}
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 dark:text-slate-500 italic">No recent activity</p>
                  )}
                </div>

                <div className="pt-3 border-t border-gray-100 dark:border-white/5 flex items-end justify-between">
                  <div>
                    <p className="text-[10px] text-gray-400 dark:text-slate-500 mb-0.5">System Balance</p>
                    <p className="text-lg font-bold text-gray-800 dark:text-white">₹{acc.balance.toLocaleString()}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Account Slide-over */}
      <SlideOver
        isOpen={showAddForm}
        onClose={() => setShowAddForm(false)}
        title={editing ? 'Edit Account' : 'Create Financial Account'}
      >
        <div className="space-y-6">
          <p className="text-sm text-gray-500 dark:text-slate-400">
            {!editing ? 'Define a new money container for your business.'
              : nameOnly ? 'This account already has transactions, so only its name can be changed.'
              : 'This account is not used yet, so everything can be corrected.'}
          </p>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-gray-500 dark:text-slate-400" htmlFor="account-name">Account Name</label>
              <input
                id="account-name"
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Main Operating Bank, Office Petty Cash"
                className="w-full px-3 py-2.5 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg text-sm font-medium text-gray-800 dark:text-white outline-none focus:border-[#f58220] transition-colors placeholder:text-gray-400 dark:placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-gray-500 dark:text-slate-400" htmlFor="account-type">Account Type</label>
              <select
                id="account-type"
                disabled={nameOnly}
                value={formData.type}
                onChange={e => setFormData({ ...formData, type: e.target.value })}
                className="w-full px-3 py-2.5 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg text-sm font-medium text-gray-800 dark:text-white outline-none focus:border-[#f58220] appearance-none disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="BANK" className="dark:bg-card">Bank Account</option>
                <option value="CASH" className="dark:bg-card">Cash Drawer</option>
                <option value="UPI" className="dark:bg-card">Digital Wallet (UPI)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-gray-500 dark:text-slate-400" htmlFor="account-balance">{nameOnly ? 'Current Balance' : 'Opening Balance'}</label>
              <input
                id="account-balance"
                disabled={nameOnly}
                step="any"
                type="number"
                value={formData.balance}
                onChange={e => setFormData({ ...formData, balance: e.target.value })}
                placeholder="0.00"
                min={-MAX_ACCOUNT_BALANCE}
                max={MAX_ACCOUNT_BALANCE}
                className="w-full px-3 py-2.5 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg text-sm font-medium text-gray-800 dark:text-white outline-none focus:border-[#f58220] transition-colors disabled:opacity-60 disabled:cursor-not-allowed placeholder:text-gray-400 dark:placeholder:text-slate-500"
              />
            </div>

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="disabled:opacity-60 flex-1 py-2.5 bg-[#f58220] hover:bg-[#e8740e] text-white rounded-lg text-sm font-semibold shadow-sm transition-colors"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      </SlideOver>
    </div>
  );
}
