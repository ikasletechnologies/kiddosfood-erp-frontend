"use client";

import { S } from "@/app/sales/eway-bill/ewaybill-ui";
import { Suspense, useState, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { useSearchTerm } from "@/lib/hooks/useSearch";
import { shippingApi as api, SourceType, Address, Courier, ShipmentDetail, Prefill } from "@/lib/api/shipping.api";
import {
  primary,
  title,
  TestNotice,
  panel,
  input,
  grid,
  link,
  warn,
  useData,
  useJob,
  ParcelFields,
  parcelOf,
  destination,
  addressLabels,
  keys,
  money,
} from "../shared";

export default function Page() {
  return (
    <Suspense>
      <NewShipment />
    </Suspense>
  );
}

function NewShipment() {
  const params = useSearchParams();
  const { data, pending } = useData(api.meta);
  if (!data) return pending;
  if (!data.canBook || data.mode === "off")
    return (
      <>
        {data.mode === "mock" && <TestNotice />}
        <p>Booking is unavailable. Contact head office.</p>
      </>
    );
  const id = params.get("shipmentId"),
    type = params.get("sourceType"),
    source = params.get("sourceId");
  return (
    <>
      {data.mode === "mock" && <TestNotice />}
      {id ? (
        <Resume key={id} id={id} manage={data.canManage} />
      ) : source && (type === "DELIVERY_CHALLAN" || type === "FRANCHISE_ORDER") ? (
        <Start key={type + source} type={type} id={source} test={data.mode === "mock"} manage={data.canManage} />
      ) : (
        <Sources />
      )}
    </>
  );
}

function Sources() {
  const [q, set] = useState(""),
    search = useSearchTerm(q);
  const { data, pending } = useData(() => api.sources(search), [search]);
  return (
    <section className={panel}>
      <h2>Choose a challan or franchise order</h2>
      <input className={input} placeholder="Search documents" onChange={(e) => set(e.target.value)} />

      {!data
        ? pending
        : !data.length
          ? "No documents available."
          : data.map((s) => (
              <Link
                className={"block " + link}
                key={s.sourceType + s.sourceId}
                href={
                  s.shipmentId
                    ? "/shipping/" + s.shipmentId
                    : "/shipping/new?" +
                      new URLSearchParams({
                        sourceType: s.sourceType,
                        sourceId: s.sourceId,
                      })
                }
              >
                {s.number} · {s.fromName} to {s.partyName} {s.hasShipment ? "· View Shipment" : ""}
              </Link>
            ))}
    </section>
  );
}

function Start({ manage, type, id, test }: { manage: boolean; type: SourceType; id: string; test: boolean }) {
  const { data, pending } = useData(() => api.prefill(type, id));
  if (!data) return pending;
  return data.existingShipmentId ? (
    <Link className={link} href={"/shipping/" + data.existingShipmentId}>
      Already created. View Shipment
    </Link>
  ) : (
    <Booking manage={manage} info={data} test={test} />
  );
}

function Resume({ id, manage }: { manage: boolean; id: string }) {
  const { data, pending } = useData(async () => {
    const { data: s } = await api.detail(id);
    const info =
      s.actions.book && s.direction === "FORWARD" ? (await api.prefill(s.sourceType, s.sourceId)).data : undefined;
    return {
      data: {
        s,
        info,
      },
    };
  });
  if (!data) return pending;
  return data.s.actions.book ? (
    <Booking manage={manage} draft={data.s} info={data.info} test={data.s.isTest} />
  ) : (
    <Link className={link} href={"/shipping/" + id}>
      Booking unavailable. View Shipment
    </Link>
  );
}

export function Booking({
  manage,
  draft,
  info,
  test,
}: {
  manage?: boolean;
  draft?: ShipmentDetail;
  info?: Prefill;
  test: boolean;
}) {
  const router = useRouter(),
    { busy, run } = useJob();
  const returning = draft?.direction === "RETURN";
  const [pickup, setPickup] = useState(draft?.pickupLocationId || info?.pickupLocationId || "");
  const [address, setAddress] = useState<Address>(draft ? destination(draft) : info!.delivery);
  const [parcel, setParcel] = useState(parcelOf(draft || info!.parcel));
  const [rates, setRates] = useState<Courier[]>();
  const [choice, choose] = useState<Courier>();
  const [validate, show] = useState(false);
  const done = useRef(false);
  function clear() {
    setRates(undefined);
    choose(undefined);
  }
  const errors: Partial<Address> = {};
  if (!returning) {
    for (const k of keys(addressLabels)) if (k !== "address2" && !address[k]?.trim()) errors[k] = "Required";
    if (!/^(?:\+91|0)?[6-9]\d{9}$/.test(address.phone?.replace(/[ -]/g, "")))
      errors.phone = "Enter a 10-digit mobile number";
    if (!/^[1-9]\d{5}$/.test(address.pincode)) errors.pincode = "Enter a 6-digit PIN";
    if (!/^\S+@\S+\.\S+$/.test(address.email)) errors.email = "Check the email";
    if (!(address.address?.trim().length >= 10 && address.address.length <= 190))
      errors.address = "Enter 10 to 190 characters";
  }
  function quote() {
    if (busy || done.current) return;
    clear();
    show(true);
    if (Object.keys(errors).length || (!returning && !pickup)) return;
    run(async () => {
      if (returning)
        await api.update(draft.id, {
          parcel,
        });
      const { data } = returning
        ? await api.returnRates(draft.id)
        : await api.rates({
            ...parcel,
            pickupLocationId: pickup,
            deliveryPincode: address.pincode,
            declaredValue: draft?.declaredValue ?? info!.declaredValue,
          });
      setRates(
        data.couriers.map((c) => ({
          ...c,
          recommended: c.recommended || c.courierId === data.recommendedCourierId,
        })),
      );
    });
  }
  function book() {
    if (!choice || done.current) return;
    run(async () => {
      const details = {
        pickupLocationId: pickup,
        delivery: address,
        parcel,
      };
      let id = draft?.id;
      if (!id) {
        const { sourceType, sourceId } = info!.source;
        id = (await api.create({ ...details, sourceType, sourceId })).data.id;
      } else if (!returning) {
        await api.update(id, details);
      }
      done.current = true;
      try {
        await api.book(id, choice);
      } finally {
        choose(undefined);
        router.replace("/shipping/" + id);
      }
    });
  }
  if (info && !info.pickupLocations.length) {
    return (
      <p className={warn}>
        {manage ? (
          <Link className={link} href="/shipping/settings">
            Add a pickup address in Shipping Settings first
          </Link>
        ) : (
          "Ask head office to add your pickup address"
        )}
      </p>
    );
  }
  const place = returning ? draft.pickupSnapshot : info?.pickupLocations.find((p) => p.id === pickup);
  return (
    <>
      <header className={S.pageHeader}>
        <h1 className={title}>
          {returning ? "Return" : "Shipment"} · {draft?.sourceNumber || info?.source.number}
        </h1>
      </header>

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          quote();
        }}
      >
        <fieldset disabled={busy || !!choice} className="space-y-4 min-w-0">
          <section className={panel}>
            <h2>1. Pickup and delivery</h2>

            {!returning && (
              <label className="block">
                Pickup place
                <select
                  className={input}
                  value={pickup}
                  onChange={(e) => {
                    clear();
                    setPickup(e.target.value);
                  }}
                >
                  <option value="">Choose pickup place</option>
                  {info?.pickupLocations.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nickname}
                    </option>
                  ))}
                </select>
                {validate && !pickup && <span className="text-red-500">Choose a pickup place</span>}
              </label>
            )}

            {place && (
              <p>
                From{" "}
                {[
                  place.contactName || draft?.pickupSnapshot.name,
                  place.address,
                  place.address2,
                  place.city,
                  place.state,
                  place.pincode,
                  place.phone,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}

            {[...(info?.warnings || []), info?.ewb?.message, draft?.sourceWarning, draft?.lastError].map(
              (w, i) =>
                w && (
                  <p className={warn} key={i}>
                    {w}
                  </p>
                ),
            )}

            <b>Deliver to</b>
            <div className={grid}>
              {keys(addressLabels).map((k) => (
                <label key={k}>
                  {addressLabels[k]}
                  <input
                    className={input}
                    readOnly={returning}
                    value={address[k] || ""}
                    onChange={(e) => {
                      clear();
                      setAddress({
                        ...address,
                        [k]: e.target.value,
                      });
                    }}
                  />
                  {validate && errors[k] && <span className="text-red-500">{errors[k]}</span>}
                </label>
              ))}
            </div>
          </section>

          <section className={panel}>
            <h2>2. Packed parcel</h2>
            {!!info?.missingSizes.length && (
              <p className={warn}>
                Measure the parcel. Sizes missing for {info.missingSizes.map((i) => i.name).join(", ")}
              </p>
            )}
            <ParcelFields
              value={parcel}
              onChange={(p) => {
                clear();
                setParcel(p);
              }}
            />
          </section>

          <section className={panel}>
            <h2>3. Choose courier</h2>
            <Button className={primary} type="submit">
              Get Courier Rates
            </Button>

            {rates?.length === 0 && <p>No courier available for this parcel.</p>}

            {rates?.map((c) => (
              <button
                type="button"
                className="block border dark:border-white/20 rounded-lg p-3 text-left w-full hover:border-orange-500"
                key={c.courierId}
                onClick={() => choose(c)}
              >
                <b>
                  {c.name} · {money(c.rate)}
                </b>{" "}
                · {c.estimatedDays ?? "Unknown"} days · Rating {c.rating ?? "Unavailable"}
                {c.recommended && <span className="ml-2 text-emerald-600 dark:text-emerald-400">Recommended</span>}
              </button>
            ))}
          </section>
        </fieldset>
      </form>

      <Modal isOpen={!!choice} onClose={() => !busy && choose(undefined)} title="Confirm booking">
        {choice && (
          <div className="space-y-3">
            <p>
              {choice.name} · {money(choice.rate)}
            </p>
            <p>
              {test ? "Test mode: no money is charged" : "This charge will be taken from the Shiprocket wallet."}
            </p>
            <Button className={primary} disabled={busy} onClick={book}>
              Confirm booking
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}
