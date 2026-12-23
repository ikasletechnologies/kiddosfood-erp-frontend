import api from "./base";
export type SourceType = "DELIVERY_CHALLAN" | "FRANCHISE_ORDER";
export type Source = {
  sourceType: SourceType;
  sourceId: string;
  number: string;
  date: string;
  partyType: string;
  amount: number;
  partyName: string;
  fromName: string;
  shipmentId?: string;
  hasShipment: boolean;
};
export type Address = Record<
  "name" | "phone" | "email" | "address" | "address2" | "city" | "state" | "pincode",
  string
>;
export type Pickup = Omit<Address, "name"> & {
  id: string;
  nickname: string;
  contactName: string;
  warehouseId: string | null;
  franchiseId: string | null;
  isDefault: boolean;
  isActive: boolean;
  providerStatus: string;
  providerError?: string;
};
export type Parcel = Record<"weightGrams" | "lengthCm" | "breadthCm" | "heightCm", number>;
export type SizeRow = {
  productId: string;
  name: string;
  sku: string;
  suggestedWeightGrams: number | null;
} & { [K in keyof Parcel]: number | null };
type Item = {
  productId: string;
  quantity: number;
  name: string;
  sku: string;
  unit: string;
};
export type Draft = Pick<Source, "sourceType" | "sourceId"> & {
  pickupLocationId: string;
  delivery: Address;
  parcel: Parcel;
};
export type Prefill = {
  parcel: Parcel | null;
  delivery: Address;
  pickupLocationId: string | null;
  source: Source;
  pickupLocations: Pickup[];
  items: Item[];
  missingSizes: Pick<Item, "productId" | "name">[];
  warnings: string[];
  declaredValue: number;
  ewb: {
    required: boolean;
    number: string | null;
    message: string | null;
  };
  existingShipmentId: string | null;
};
export type Courier = {
  courierId: number;
  name: string;
  rate: number;
  freight: number;
  otherCharges: number;
  rtoCharge: number;
  chargeWeightKg: number;
  etd: string;
  estimatedDays: number;
  rating: number;
  recommended: boolean;
};
type Rates = {
  couriers: Courier[];
  recommendedCourierId: number | null;
};
export type Shipment = Parcel &
  Pick<Draft, "sourceType" | "sourceId" | "pickupLocationId"> & {
    [K in keyof Address as `to${Capitalize<K>}`]: string;
  } & {
    id: string;
    shipmentNumber: string;
    sourceNumber: string;
    direction: "FORWARD" | "RETURN";
    isTest: boolean;
    status: string;
    statusLabel?: string;
    awb?: string;
    courierName?: string;
    chargedAmount?: number | null;
    quotedCharge?: number | null;
    createdAt: string;
    receiverFranchiseId?: string;
    pickupSnapshot: Partial<Pickup & Address>;
    items: Item[];
    declaredValue: number;
    lastError?: string;
    labelUrl?: string;
    manifestUrl?: string;
    trackingUrl?: string;
    ndrReason?: string;
  };
export type ShipmentDetail = Shipment & {
  sourceWarning?: string;
  events: {
    status: string;
    label: string;
    location?: string;
    remarks?: string;
    occurredAt: string;
  }[];
  returns: Pick<Shipment, "id" | "shipmentNumber">[];
  actions: Record<
    | "book"
    | "check"
    | "label"
    | "pickup"
    | "manifest"
    | "track"
    | "cancel"
    | "reattempt"
    | "returnToOrigin"
    | "createReturn"
    | "noteStockReturn"
    | "simulate"
    | "remove",
    boolean
  >;
};
export type Rules = {
  autoBooking: boolean;
  courierRule: "CHEAPEST" | "FASTEST" | "PREFERRED";
  preferredCourierIds: number[];
  blockedCourierIds: number[];
  maxAutoCharge: number;
  maxAutoWeightGrams: number;
  autoLabel: boolean;
  autoPickup: boolean;
  markChallanDelivered: boolean;
  allowFranchiseBooking: boolean;
  fallbackEmail: string;
};
type Mode = "off" | "mock" | "live";
type Settings = {
  mode: Mode;
  connection: {
    configured: boolean;
    message: string;
  };
  webhook: {
    url: string;
    tokenConfigured: boolean;
    lastReceivedAt: string | null;
    failedCount: number;
  };
  values: Rules;
};
type Query = Record<string, string | number | undefined>;
const root = "/api/shipping",
  shipments = root + "/shipments",
  places = root + "/pickup-locations";
export const shippingApi = {
  meta: () =>
    api.get<{
      mode: Mode;
      canBook: boolean;
      canManage: boolean;
      statuses: {
        id: string;
        label: string;
      }[];
      settings: Partial<Rules>;
    }>(root + "/meta"),
  stats: (params?: Query) =>
    api.get<Record<string, number>>(root + "/stats", {
      params,
    }),
  list: (params: Query) =>
    api.get<{
      items: Shipment[];
      total: number;
    }>(shipments, {
      params,
    }),
  detail: (id: string) => api.get<ShipmentDetail>(shipments + "/" + encodeURIComponent(id)),
  sources: (search: string) =>
    api.get<Source[]>(root + "/sources", {
      params: {
        search,
      },
    }),
  prefill: (sourceType: SourceType, sourceId: string) =>
    api.get<Prefill>(root + "/prefill", {
      params: {
        sourceType,
        sourceId,
      },
    }),
  rates: (
    data: Parcel & {
      pickupLocationId: string;
      deliveryPincode: string;
      declaredValue: number;
    },
  ) => api.post<Rates>(root + "/rates", data),
  returnRates: (id: string) => api.post<Rates>(shipments + "/" + id + "/rates"),
  create: (data: Draft) => api.post<Shipment>(shipments, data),
  update: (id: string, data: Partial<Omit<Draft, "sourceId" | "sourceType">>) =>
    api.patch<Shipment>(shipments + "/" + id, data),
  book: (id: string, c: Courier) =>
    api.post<Shipment>(shipments + "/" + id + "/book", {
      courierId: c.courierId,
      confirmedCharge: c.rate,
    }),
  action: (
    id: string,
    path:
      | "check"
      | "label"
      | "pickup"
      | "manifest"
      | "track"
      | "cancel"
      | "reattempt"
      | "return-to-origin"
      | "note-stock-return"
      | "simulate",
    data?: Record<string, string>,
  ) => api.post<ShipmentDetail>(shipments + "/" + id + "/" + path, data),
  createReturn: (
    id: string,
    data: {
      parcel: Parcel;
      reason: string;
      items: Pick<Item, "productId" | "quantity">[];
    },
  ) => api.post<Shipment>(shipments + "/" + id + "/return", data),
  remove: (id: string) => api.delete(shipments + "/" + id),
  settings: () => api.get<Settings>(root + "/settings"),
  save: (data: Partial<Rules>) => api.put<Settings>(root + "/settings", data),
  test: () =>
    api.post<{
      ok: boolean;
      message: string;
      walletBalance: number | null;
      pickupCount: number | null;
    }>(root + "/settings/test"),
  locations: () => api.get<Pickup[]>(places),
  saveLocation: (id: string, data: Partial<Pickup>) =>
    id ? api.patch(places + "/" + id, data) : api.post(places, data),
  syncLocations: () => api.post(places + "/sync"),
  register: (id: string) => api.post(places + "/" + id + "/register"),
  sizes: (params: Query) =>
    api.get<{
      items: SizeRow[];
      total: number;
      missingCount: number;
    }>(root + "/sizes", {
      params,
    }),
  saveSizes: (
    items: (Parcel & {
      productId: string;
    })[],
  ) =>
    api.put(root + "/sizes", {
      items,
    }),
};
