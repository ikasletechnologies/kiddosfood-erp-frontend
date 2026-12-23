"use client";

import { S } from "@/app/sales/eway-bill/ewaybill-ui";
import { formatDateTime } from "@/lib/utils";
import { ReactNode, useState } from "react";
import { AlertCircle, CheckCircle2, MapPin, Plus, Search } from "lucide-react";
import { clsx } from "clsx";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAuth } from "@/context/AuthContext";
import { shippingApi as api, Pickup, Rules, SizeRow, Parcel } from "@/lib/api/shipping.api";
import { franchiseApi, inventoryApi } from "@/lib/api";
import { useSearchTerm } from "@/lib/hooks/useSearch";
import {
  primary,
  panel,
  grid,
  input,
  warn,
  useData,
  useJob,
  keys,
  addressLabels,
  dimensions,
  Pager,
  money,
  parcelOf,
} from "../shared";

export default function Settings() {
  const { user } = useAuth();
  return ((user?.role as any)?.name || user?.role) === "SUPER_ADMIN" ? <Tabs /> : null;
}

const badge = "!normal-case tracking-normal text-xs";
const label = S.label;
const check = "h-4 w-4 shrink-0 cursor-pointer accent-[#f58220]";

/** A titled box; every tab is built from these. */
function Card({
  name,
  aside,
  className,
  children,
}: {
  name: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={clsx(S.card, "flex flex-col", className)}>
      <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2 dark:border-white/5">
        <h2>{name}</h2>
        {aside}
      </div>
      <div className="flex-1 space-y-3 p-4">{children}</div>
    </section>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-gray-500 dark:text-slate-400">{name}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  );
}

/** One setup step: a green tick, or what is missing with the button that fixes it. */
function Step({
  done,
  action,
  onClick,
  children,
}: {
  done: boolean;
  action: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex min-h-[36px] items-center gap-2">
      {done ? (
        <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
      ) : (
        <AlertCircle size={18} className="shrink-0 text-amber-500" />
      )}
      <span className="flex-1">{children}</span>
      {!done && (
        <Button size="sm" variant="outline" onClick={onClick}>
          {action}
        </Button>
      )}
    </li>
  );
}

function Checklist({ select, mode, configured }: { select: (tab: string) => void; mode: string; configured: boolean }) {
  const [help, showHelp] = useState("");
  const places = useData(api.locations);
  const sizes = useData(() => api.sizes({ page: 1, pageSize: 1 }));
  const missing = sizes.data?.missingCount;
  const registered = !!places.data?.some((p) => p.isActive && p.providerStatus === "REGISTERED");
  const loaded = !!places.data && !!sizes.data;
  const left = [mode !== "off", configured, registered, missing === 0].filter((done) => !done).length;
  return (
    <Card
      name="Setup"
      aside={
        loaded && (
          <StatusBadge
            label={left ? `${left} left` : "Complete"}
            type={left ? "warning" : "success"}
            className={badge}
          />
        )
      }
    >
      <ul className="space-y-1">
        <Step
          done={mode !== "off"}
          action="How to"
          onClick={() => showHelp("Ask your server administrator to enable test or live mode.")}
        >
          {mode !== "off" ? "Shipping turned on" : "Shipping is off"}
        </Step>
        <Step
          done={configured}
          action="How to"
          onClick={() => showHelp("Ask your server administrator to configure the Shiprocket login.")}
        >
          {configured ? "Login configured" : "Login missing"}
        </Step>
        {!places.data ? (
          <li>{places.pending}</li>
        ) : (
          <Step done={registered} action="Add" onClick={() => select("Pickup Addresses")}>
            {registered ? "Pickup address registered" : "No registered pickup address"}
          </Step>
        )}
        {!sizes.data ? (
          <li>{sizes.pending}</li>
        ) : (
          <Step done={missing === 0} action="Add sizes" onClick={() => select("Product Sizes")}>
            {missing === 0 ? "All product sizes added" : `Product sizes missing: ${missing}`}
          </Step>
        )}
      </ul>
      {help && (
        <p role="status" className={warn}>
          {help}
        </p>
      )}
    </Card>
  );
}

const MODES: Record<string, { name: string; type: "success" | "warning" | "neutral"; note: string }> = {
  off: { name: "Off", type: "neutral", note: "Only old shipments are shown. Nothing can be booked." },
  mock: { name: "Test", type: "warning", note: "Bookings are only practice. No money is charged." },
  live: { name: "Live", type: "success", note: "Books real couriers. Money is taken from the Shiprocket wallet." },
};

function Tabs() {
  const [tab, set] = useState("Connection");
  const { data, pending, reload } = useData(api.settings);
  const { busy, run } = useJob();
  const [result, show] = useState<Awaited<ReturnType<typeof api.test>>["data"]>();
  if (!data) return pending;
  const { mode, connection, webhook, values } = data;
  const now = MODES[mode];
  return (
    <>
      <h1 className="sr-only">Shipping Settings</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className={S.segWrap}>
          {["Connection", "Rules", "Pickup Addresses", "Product Sizes"].map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={t === tab}
              className={clsx(S.seg, "!text-sm !font-semibold", t === tab ? S.segOn : S.segOff)}
              onClick={() => set(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <StatusBadge label={`Shiprocket: ${now.name}`} type={now.type} className={badge} />
      </div>

      {tab === "Connection" ? (
        <div className="grid items-stretch gap-4 lg:grid-cols-3">
          <Card name="Shiprocket">
            <p>
              <b>{now.name} mode.</b> {now.note}
            </p>
            {!connection.configured && connection.message && <p className={warn}>{connection.message}</p>}
            {result &&
              (result.ok ? (
                <dl className="space-y-1.5 rounded-lg bg-emerald-50 p-3 dark:bg-emerald-900/20">
                  <Fact name="Connection">Connected</Fact>
                  <Fact name="Wallet">
                    {result.walletBalance == null ? "Unavailable" : money(result.walletBalance)}
                  </Fact>
                  <Fact name="Pickup places">{result.pickupCount ?? "Unknown"}</Fact>
                </dl>
              ) : (
                <p className="rounded-lg bg-red-50 p-3 text-red-700 dark:bg-red-900/20 dark:text-red-300">
                  Connection failed. {result.message}
                </p>
              ))}
            <Button
              className={primary}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  show(undefined);
                  show((await api.test()).data);
                })
              }
            >
              {busy ? "Testing..." : "Test Connection"}
            </Button>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              The login and mode are set in the server file. Never type the login here.
            </p>
          </Card>

          <Checklist select={set} mode={mode} configured={connection.configured} />

          <Card
            name="Courier updates (webhook)"
            aside={
              <StatusBadge
                label={webhook.tokenConfigured ? "Token set" : "Token missing"}
                type={webhook.tokenConfigured ? "success" : "warning"}
                className={badge}
              />
            }
          >
            <dl className="space-y-2">
              <Fact name="Address">
                <code className="text-xs">{webhook.url}</code>
              </Fact>
              <Fact name="Last update">
                {webhook.lastReceivedAt ? formatDateTime(webhook.lastReceivedAt) : "None yet"}
              </Fact>
              <Fact name="Failed updates">
                <span className={webhook.failedCount ? "text-red-600 dark:text-red-400" : undefined}>
                  {webhook.failedCount}
                </span>
              </Fact>
            </dl>
          </Card>
        </div>
      ) : tab === "Rules" ? (
        <RuleForm live={mode === "live"} initial={values} reload={reload} />
      ) : tab === "Pickup Addresses" ? (
        <Locations />
      ) : (
        <Sizes />
      )}
    </>
  );
}

function changed<T extends object>(before: T, after: T) {
  const patch: Partial<T> = {};
  for (const k of keys(after)) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) patch[k] = after[k];
  return patch;
}

function RuleForm({ live, initial, reload }: { live: boolean; initial: Rules; reload: () => void }) {
  const [values, set] = useState(initial);
  const { busy, run } = useJob();
  const toggles = {
    autoBooking: "Automatic booking",
    autoPickup: "Schedule pickup automatically",
    autoLabel: "Get label automatically",
    markChallanDelivered: "Mark customer and dealer challans delivered",
    allowFranchiseBooking: "Allow franchise booking",
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const next = {
          ...values,
        };
        for (const k of ["preferredCourierIds", "blockedCourierIds"] as const) {
          const raw = String(form.get(k)).trim();
          if (raw && !/^\d+(\s*,\s*\d+)*$/.test(raw)) {
            toast.error("Enter courier numbers separated by commas");
            return;
          }
          next[k] = raw ? raw.split(",").map(Number) : [];
        }
        for (const key of ["maxAutoCharge", "maxAutoWeightGrams"] as const) {
          const raw = String(form.get(key) ?? "").trim();
          if (!raw) return toast.error("Enter both maximums");
          next[key] = Number(raw);
        }
        const patch = changed(initial, next);
        if (
          live &&
          patch.autoBooking &&
          !window.confirm("Enable automatic live bookings? Eligible dispatches will charge the Shiprocket wallet.")
        )
          return;
        if (!keys(patch).length) {
          toast("No changes");
          return;
        }
        run(async () => {
          await api.save(patch);
          toast.success("Rules saved");
          reload();
        });
      }}
    >
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Card name="What happens automatically">
          <div className="divide-y divide-gray-100 dark:divide-white/5">
            {keys(toggles).map((k) => (
              <label className="flex cursor-pointer items-center justify-between gap-4 py-2.5" key={k}>
                {toggles[k]}
                <input
                  type="checkbox"
                  className={check}
                  checked={!!values[k]}
                  onChange={(e) =>
                    set({
                      ...values,
                      [k]: e.target.checked,
                    })
                  }
                />
              </label>
            ))}
          </div>
          <p className={warn}>
            With automatic booking on, new eligible dispatches are booked without asking you. Live bookings spend money
            from the Shiprocket wallet.
          </p>
        </Card>

        <Card name="Courier choice">
          <p className="text-xs text-gray-500 dark:text-slate-400">Used only by automatic booking</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={label}>Courier rule</span>
              <select
                className={input}
                value={values.courierRule}
                onChange={(e) =>
                  set({
                    ...values,
                    courierRule: e.target.value as Rules["courierRule"],
                  })
                }
              >
                <option value="CHEAPEST">Cheapest</option>
                <option value="FASTEST">Fastest</option>
                <option value="PREFERRED">Preferred list first</option>
              </select>
            </label>
            <label>
              <span className={label}>Preferred courier IDs</span>
              <input
                className={input}
                name="preferredCourierIds"
                defaultValue={initial.preferredCourierIds.join(", ")}
                placeholder="12, 34"
              />
            </label>
            {(["maxAutoCharge", "maxAutoWeightGrams"] as const).map((k) => (
              <label key={k}>
                <span className={label}>{k === "maxAutoCharge" ? "Maximum charge (₹)" : "Maximum weight (g)"}</span>
                <input
                  className={input}
                  required
                  type="number"
                  min="0"
                  step={k === "maxAutoCharge" ? ".01" : "1"}
                  name={k}
                  defaultValue={initial[k]}
                />
              </label>
            ))}
          </div>
          <p className="border-t border-gray-100 pt-3 text-xs text-gray-500 dark:border-white/5 dark:text-slate-400">
            Used by every booking
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={label}>Blocked courier IDs</span>
              <input
                className={input}
                name="blockedCourierIds"
                defaultValue={initial.blockedCourierIds.join(", ")}
                placeholder="12, 34"
              />
            </label>
            <label>
              <span className={label}>Fallback email</span>
              <input
                className={input}
                type="email"
                value={values.fallbackEmail || ""}
                onChange={(e) =>
                  set({
                    ...values,
                    fallbackEmail: e.target.value,
                  })
                }
              />
            </label>
          </div>
        </Card>
      </div>
      <div className="flex justify-end">
        <Button className={primary} disabled={busy}>
          Save rules
        </Button>
      </div>
    </form>
  );
}
type Place = Partial<Pickup>;

function Locations() {
  const { data, pending, reload } = useData(api.locations);
  const { data: warehouses } = useData(() =>
    inventoryApi.getWarehouses({
      includeInactive: false,
    }),
  );
  const { data: branches } = useData(() => franchiseApi.getAll());
  const [edit, set] = useState<Place>();
  const { busy, run } = useJob();
  const locked = edit?.providerStatus === "REGISTERED";
  const { name, ...rest } = addressLabels;
  const fields = {
    nickname: "Nickname",
    contactName: "Contact " + name.toLowerCase(),
    ...rest,
  };
  const options = (
    items: {
      id: string;
      name: string;
    }[] = [],
  ) =>
    items.map((i) => (
      <option key={i.id} value={i.id}>
        {i.name}
      </option>
    ));
  if (!data) return pending;
  if (edit)
    return (
      <form
        className={panel}
        onSubmit={(e) => {
          e.preventDefault();
          const { id, providerStatus, providerError, ...body } = edit;
          const original = data.find((p) => p.id === id);
          run(async () => {
            await api.saveLocation(id || "", original ? changed<Place>(original, body) : body);
            toast.success("Pickup address saved");
            set(undefined);
            reload();
          });
        }}
      >
        <h2>{edit.id ? "Edit pickup address" : "New pickup address"}</h2>
        {locked && <p>Registered addresses are locked. You can change the warehouse and active or default settings.</p>}

        <div className={grid}>
          {keys(fields).map((k) => (
            <label key={k}>
              <span className={label}>{fields[k]}</span>
              <input
                className={input}
                disabled={locked}
                required={k !== "address2"}
                maxLength={k === "nickname" ? 36 : undefined}
                value={edit[k] || ""}
                onChange={(e) =>
                  set({
                    ...edit,
                    [k]: e.target.value,
                  })
                }
              />
            </label>
          ))}

          <label>
            <span className={label}>Franchise</span>
            <select
              className={input}
              disabled={locked}
              value={edit.franchiseId || ""}
              onChange={(e) =>
                set({
                  ...edit,
                  franchiseId: e.target.value || null,
                  warehouseId: null,
                })
              }
            >
              <option value="">Head office</option>
              {options(Array.isArray(branches) ? branches : branches?.data)}
            </select>
          </label>

          <label>
            <span className={label}>Warehouse</span>
            <select
              className={input}
              value={edit.warehouseId || ""}
              onChange={(e) =>
                set({
                  ...edit,
                  warehouseId: e.target.value || null,
                })
              }
            >
              <option value="">No warehouse</option>
              {options(warehouses)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-gray-100 pt-3 dark:border-white/5">
          {(["isDefault", "isActive"] as const).map((k) => (
            <label className="flex cursor-pointer items-center gap-2" key={k}>
              <input
                className={check}
                type="checkbox"
                checked={!!edit[k]}
                onChange={(e) =>
                  set({
                    ...edit,
                    [k]: e.target.checked,
                  })
                }
              />
              {k === "isDefault" ? "Default" : "Active"}
            </label>
          ))}

          <div className="ml-auto flex gap-2">
            <Button type="button" variant="outline" className="h-auto rounded-xl" onClick={() => set(undefined)}>
              Cancel
            </Button>
            <Button className={primary} disabled={busy}>
              Save address
            </Button>
          </div>
        </div>
      </form>
    );
  return (
    <Card
      name={`Pickup addresses (${data.length})`}
      aside={
        <Button
          className={primary}
          onClick={() =>
            set({
              isActive: true,
              isDefault: false,
              franchiseId: null,
              warehouseId: null,
            })
          }
        >
          <Plus /> Add pickup address
        </Button>
      }
    >
      {!data.length && (
        <p className="py-8 text-center text-gray-500">No pickup address yet. Couriers collect parcels from here.</p>
      )}
      <ul className="-my-3 divide-y divide-gray-100 dark:divide-white/5">
        {data.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
            <MapPin size={18} className="shrink-0 text-[#f58220]" />
            <div className="min-w-[200px] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <b>{p.nickname}</b>
                <StatusBadge
                  label={p.providerStatus.replaceAll("_", " ").toLowerCase()}
                  type={p.providerStatus === "REGISTERED" ? "success" : "warning"}
                  className={badge + " first-letter:uppercase"}
                />
                {p.isDefault && <StatusBadge label="Default" type="info" className={badge} />}
                {!p.isActive && <StatusBadge label="Not active" type="neutral" className={badge} />}
              </div>
              <p className="text-gray-500 dark:text-slate-400">
                {p.address}, {p.city} {p.pincode} · {p.contactName} · {p.phone}
              </p>
              {p.providerError && <p className="text-red-600 dark:text-red-400">{p.providerError}</p>}
            </div>
            <div className="flex gap-2">
              {p.providerStatus !== "REGISTERED" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api.register(p.id);
                      reload();
                    })
                  }
                >
                  Register
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => set(p)}>
                Edit
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Sizes() {
  const [q, set] = useState(""),
    search = useSearchTerm(q);
  const [missing, toggle] = useState(false),
    [page, setPage] = useState(1);
  const { data, pending, reload } = useData(
    () =>
      api.sizes({
        search,
        missing: missing ? 1 : undefined,
        page,
        pageSize: 25,
      }),
    [search, missing, page],
  );
  const [edits, update] = useState<Record<string, Parcel>>({});
  const [selected, select] = useState<SizeRow[]>([]);
  const [names, name] = useState<Record<string, string>>({});
  const { busy, run } = useJob();
  const { weightGrams, ...box } = dimensions;
  const [size, setSize] = useState({
    lengthCm: "",
    breadthCm: "",
    heightCm: "",
  });
  const boxSize = {
    lengthCm: Number(size.lengthCm),
    breadthCm: Number(size.breadthCm),
    heightCm: Number(size.heightCm),
  };
  function apply(rows: SizeRow[], patch: (r: SizeRow) => Partial<Parcel>) {
    const next = {
      ...edits,
    };
    for (const r of rows) {
      const original = parcelOf(r);
      const value = {
        ...original,
        ...next[r.productId],
        ...patch(r),
      };
      if (keys(changed(original, value)).length) next[r.productId] = value;
      else delete next[r.productId];
    }
    if (Object.keys(next).length > 500) {
      toast.error("Save your changes before editing more products");
      return;
    }
    name({ ...names, ...Object.fromEntries(rows.map((r) => [r.productId, r.sku || r.name])) });
    update(next);
  }
  const ids = Object.keys(edits);
  const save = () =>
    run(async () => {
      const items = ids.map((productId) => ({
        productId,
        ...edits[productId],
      }));
      const wrong = items.filter(
        (r) =>
          !Number.isInteger(r.weightGrams) || r.weightGrams < 1 || Math.min(r.lengthCm, r.breadthCm, r.heightCm) < 0.5,
      );
      if (wrong.length) {
        const sku = (id: string) => names[id] || id;
        toast.error(
          "Enter whole grams and dimensions of at least 0.5 cm for " +
            wrong
              .slice(0, 3)
              .map((r) => sku(r.productId))
              .join(", ") +
            (wrong.length > 3 ? " and " + (wrong.length - 3) + " more" : ""),
          { duration: 8000 },
        );
        return;
      }
      await api.saveSizes(items);
      update({});
      select([]);
      reload();
      toast.success("Sizes saved");
    });
  const pageRows = data?.items || [];
  const isSelected = (r: SizeRow) => selected.some((v) => v.productId === r.productId);
  const allOnPage = !!pageRows.length && pageRows.every(isSelected);
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            aria-label="Search products"
            className={input + " !pl-9"}
            placeholder="Search products"
            value={q}
            onChange={(e) => {
              set(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className={check}
            checked={missing}
            onChange={(e) => {
              toggle(e.target.checked);
              setPage(1);
            }}
          />
          Missing only{data ? ` (${data.missingCount})` : ""}
        </label>
        <Button className={primary + " sm:ml-auto"} disabled={busy || !ids.length} onClick={save}>
          Save changed rows ({ids.length})
        </Button>
      </div>

      {selected.length ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-orange-50 p-3 dark:bg-orange-500/10">
          <b className="w-full sm:w-auto sm:self-center sm:pr-2">{selected.length} selected</b>
          {keys(box).map((k) => (
            <label key={k} className="w-24">
              <span className="mb-1 block text-xs text-gray-600 dark:text-slate-300">{box[k]}</span>
              <input
                className={input + " !py-1.5"}
                type="number"
                step="any"
                value={size[k]}
                onChange={(e) =>
                  setSize({
                    ...size,
                    [k]: e.target.value,
                  })
                }
              />
            </label>
          ))}
          <Button
            variant="outline"
            disabled={!Object.values(boxSize).every((v) => v >= 0.5)}
            onClick={() => apply(selected, () => boxSize)}
          >
            Apply box size
          </Button>
          <Button
            variant="outline"
            disabled={!selected.some((r) => r.suggestedWeightGrams)}
            onClick={() =>
              apply(
                selected.filter((r) => r.suggestedWeightGrams),
                (r) => ({ weightGrams: r.suggestedWeightGrams! }),
              )
            }
          >
            Fill suggested weights
          </Button>
          <Button variant="ghost" onClick={() => select([])}>
            Clear selection
          </Button>
        </div>
      ) : (
        <p className="text-xs text-gray-500 dark:text-slate-400">
          Tick products to set the same box size for many at once.
        </p>
      )}

      {!data ? (
        pending
      ) : (
        <>
          <div className="overflow-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className={S.theadRow + " !normal-case !tracking-normal"}>
                  <th className="px-3 py-2">
                    <label className="flex cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        aria-label="Select this page"
                        className={check}
                        checked={allOnPage}
                        onChange={() =>
                          select(
                            allOnPage
                              ? selected.filter((v) => !pageRows.some((r) => r.productId === v.productId))
                              : [...selected, ...pageRows.filter((r) => !isSelected(r))],
                          )
                        }
                      />
                      Product
                    </label>
                  </th>
                  {Object.values(dimensions).map((name) => (
                    <th className="w-28 px-1.5 py-2" key={name}>
                      {name}
                    </th>
                  ))}
                  <th className="px-3 py-2">Suggested weight</th>
                </tr>
              </thead>
              <tbody className={S.tbody}>
                {pageRows.map((r) => {
                  const id = r.productId;
                  return (
                    <tr key={id} className={edits[id] ? "bg-orange-50/60 dark:bg-orange-500/5" : S.tr}>
                      <td className="px-3 py-1.5">
                        <label className="flex cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            className={check}
                            checked={isSelected(r)}
                            onChange={(e) =>
                              select(e.target.checked ? [...selected, r] : selected.filter((v) => v.productId !== id))
                            }
                          />
                          <span>
                            <span className="block font-medium">{r.name}</span>
                            <span className="block text-xs text-gray-500 dark:text-slate-400">{r.sku}</span>
                          </span>
                        </label>
                      </td>

                      {keys(dimensions).map((k) => (
                        <td key={k} className="px-1.5 py-1.5">
                          <input
                            aria-label={r.sku + " " + dimensions[k]}
                            className={input + " !px-2 !py-1.5"}
                            type="number"
                            step="any"
                            value={(edits[id] || r)[k] || ""}
                            onChange={(e) =>
                              apply([r], () => ({
                                [k]: Number(e.target.value),
                              }))
                            }
                          />
                        </td>
                      ))}

                      <td className="whitespace-nowrap px-3 py-1.5">
                        {!!r.suggestedWeightGrams && (
                          <button
                            type="button"
                            className="font-semibold text-[#f58220] hover:underline"
                            onClick={() =>
                              apply([r], () => ({
                                weightGrams: r.suggestedWeightGrams!,
                              }))
                            }
                          >
                            Use {r.suggestedWeightGrams} g
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!pageRows.length && <p className="py-8 text-center text-gray-500">No products found</p>}
          </div>
          <p className="text-xs text-gray-500 dark:text-slate-400">
            Suggested weight is only the weight printed in the product name. Add the pouch and box weight before saving.
          </p>
          <Pager page={page} total={data.total} set={setPage} />
        </>
      )}
    </section>
  );
}
