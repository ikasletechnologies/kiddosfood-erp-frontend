import { formatDateTime } from "@/lib/utils";
import Shipments from "../page";
import { cleanup, fireEvent, render, screen, waitFor, act } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { Booking } from "../new/Booking";
import Detail from "../[id]/page";
import Settings from "../settings/page";
import { ShipmentLink, useShipments } from "@/components/shipping/ShipmentLink";
const api = vi.hoisted(() => ({
  replace: vi.fn(),
  returnRates: vi.fn(),
  update: vi.fn(),
  meta: vi.fn(),
  list: vi.fn(),
  stats: vi.fn(),
  rates: vi.fn(),
  create: vi.fn(),
  book: vi.fn(),
  locations: vi.fn(),
  action: vi.fn(),
  settings: vi.fn(),
  save: vi.fn(),
  sizes: vi.fn(),
  saveSizes: vi.fn(),
  detail: vi.fn(),
}));
vi.mock("@/lib/api/shipping.api", () => ({
  shippingApi: api,
}));
vi.mock("@/lib/api", () => ({
  shippingApi: api,
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      role: "SUPER_ADMIN",
    },
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: api.replace,
  }),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});
const parcel = {
  weightGrams: 500,
  lengthCm: 5,
  breadthCm: 6,
  heightCm: 2,
};
async function quote() {
  api.rates.mockResolvedValue({
    data: {
      couriers: [
        {
          courierId: 1,
          name: "Fast",
          rate: 52.5,
        },
      ],
    },
  });
  const info = {
    source: {
      number: "DC1",
    },
    pickupLocationId: "a",
    pickupLocations: [
      {
        id: "a",
      },
      {
        id: "b",
      },
    ],
    parcel,
    missingSizes: [],
    delivery: {
      name: "Test",
      phone: "9876543210",
      email: "a@example.org",
      address: "Test address",
      city: "Kochi",
      state: "Kerala",
      pincode: "682001",
    },
  };
  render(<Booking info={info as any} test={false} />);
  fireEvent.click(screen.getByText("Get Courier Rates"));
  return screen.findByText(/Fast/);
}
it.each([
  ["City", "Chennai"],
  ["Weight (g)", "700"],
  ["Pickup place", "b"],
])("clears quotes after changing %s", async (label, value) => {
  await quote();
  fireEvent.change(screen.getByLabelText(label), {
    target: {
      value,
    },
  });
  expect(screen.queryByText(/Fast/)).toBeNull();
});
it("confirms the wallet amount and books once", async () => {
  api.create.mockResolvedValue({
    data: {
      id: "s",
    },
  });
  api.book.mockResolvedValue({});
  fireEvent.click(await quote());
  expect(screen.getByText(/Shiprocket wallet/)).toBeVisible();
  expect(
    screen.getByText("Fast · ₹52.50", {
      selector: "p",
    }),
  ).toBeVisible();
  const confirm = screen.getByRole("button", {
    name: "Confirm booking",
  });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(api.book).toHaveBeenCalledTimes(1));
  expect(api.create).toHaveBeenCalledTimes(1);
});
it("shows only allowed shipment actions", async () => {
  api.detail.mockResolvedValue({
    data: {
      status: "NEEDS_CHECK",
      direction: "FORWARD",
      actions: {
        check: true,
        cancel: false,
      },
      events: [],
      items: [],
      returns: [],
      pickupSnapshot: {},
    },
  });
  render(
    <Detail
      params={{
        id: "s",
      }}
    />,
  );
  expect(await screen.findByText("Check Status")).toBeVisible();
  expect(screen.queryByText("Cancel")).toBeNull();
  expect(screen.queryByText("Continue Booking")).toBeNull();
});
async function tab(name: string, mode = "mock") {
  api.locations.mockResolvedValue({ data: [] });
  api.sizes.mockResolvedValueOnce({ data: { missingCount: 3 } });
  api.settings.mockResolvedValue({
    data: {
      mode,
      connection: {},
      webhook: { lastReceivedAt: "2026-01-02T14:30:00Z", failedCount: 0 },
      values: {
        autoBooking: false,
        courierRule: "CHEAPEST",
        preferredCourierIds: [],
        blockedCourierIds: [],
        maxAutoCharge: 100,
        maxAutoWeightGrams: 500,
      },
    },
  });
  render(<Settings />);
  fireEvent.click(await screen.findByText(name));
}
it("saves only changed rules", async () => {
  await tab("Rules");
  fireEvent.click(screen.getByLabelText("Automatic booking"));
  fireEvent.click(screen.getByText("Save rules"));
  await waitFor(() =>
    expect(api.save).toHaveBeenCalledWith({
      autoBooking: true,
    }),
  );
});
it("saves only changed sizes", async () => {
  api.sizes.mockResolvedValue({
    data: {
      total: 2,
      items: ["a", "b"].map((productId) => ({
        productId,
        sku: productId,
        ...parcel,
      })),
    },
  });
  await tab("Product Sizes");
  fireEvent.change(await screen.findByLabelText("a Weight (g)"), {
    target: {
      value: "300",
    },
  });
  fireEvent.click(screen.getByText("Save changed rows (1)"));
  await waitFor(() =>
    expect(api.saveSizes).toHaveBeenCalledWith([
      {
        productId: "a",
        ...parcel,
        weightGrams: 300,
      },
    ]),
  );
});

function Links() {
  const props = useShipments("DELIVERY_CHALLAN");
  return <ShipmentLink {...props} sourceId="a" />;
}
it.each(["off", "failed"])("hides shipment link when %s", async (mode) => {
  if (mode === "off")
    api.meta.mockResolvedValue({
      data: {
        mode,
        canBook: true,
      },
    });
  else api.meta.mockRejectedValue(new Error());
  await act(async () => {
    render(<Links />);
  });
  expect(api.meta).toHaveBeenCalled();
  expect(api.list).not.toHaveBeenCalled();
  expect(screen.queryByRole("link")).toBeNull();
});

it("opens the saved draft if booking fails", async () => {
  api.create.mockResolvedValue({ data: { id: "draft1" } });
  api.book.mockRejectedValue(new Error());
  fireEvent.click(await quote());
  fireEvent.click(screen.getByRole("button", { name: "Confirm booking" }));
  await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/shipping/draft1"));
});

it("keeps return addresses read-only and uses the draft for rates", async () => {
  api.returnRates.mockResolvedValue({ data: { couriers: [{ courierId: 2, name: "Reverse", rate: 80 }] } });
  const draft = { ...parcel, direction: "RETURN", id: "r", pickupSnapshot: { name: "Buyer" }, toCity: "Kochi" };
  render(<Booking draft={draft as any} test />);
  expect(screen.getByLabelText("City")).toHaveAttribute("readonly");
  expect(screen.queryByRole("combobox")).toBeNull();
  fireEvent.click(screen.getByText("Get Courier Rates"));
  fireEvent.click(await screen.findByText(/Reverse/));
  expect(api.update).toHaveBeenCalledWith("r", { parcel });
  expect(api.returnRates).toHaveBeenCalledWith("r");
  expect(api.rates).not.toHaveBeenCalled();
  expect(screen.getByText("Test mode: no money is charged")).toBeVisible();
});

it("asks before saving live automatic booking and rejects a blank limit", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await tab("Rules", "live");
  fireEvent.click(screen.getByLabelText("Automatic booking"));
  fireEvent.click(screen.getByText("Save rules"));
  expect(confirm).toHaveBeenCalledOnce();
  expect(api.save).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.change(screen.getByLabelText(/Maximum charge/), { target: { value: "" } });
  fireEvent.click(screen.getByText("Save rules"));
  expect(api.save).not.toHaveBeenCalled();
});

it("offers the label after creation without opening it", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const data = {
    direction: "FORWARD",
    status: "PICKUP_SCHEDULED",
    statusLabel: "SCHEDULED",
    actions: { label: true },
    events: [],
    items: [],
    returns: [],
    pickupSnapshot: {},
  };
  const labelUrl = "https://example.org/label";
  api.detail.mockResolvedValueOnce({ data }).mockResolvedValue({ data: { ...data, labelUrl } });
  render(<Detail params={{ id: "s" }} />);
  fireEvent.click(await screen.findByText("Get Label"));
  expect(await screen.findByText("Open label")).toHaveAttribute("href", labelUrl);
  expect(screen.getByText("Pickup scheduled")).toBeVisible();
  expect(screen.getByText("SCHEDULED").closest("section")).toContainElement(screen.getByText("Timeline"));
  expect(open).not.toHaveBeenCalled();
});

it.each([true, false])("explains missing pickup locations for manage=%s", (manage) => {
  const info = { pickupLocations: [], delivery: {} };
  render(<Booking info={info as any} manage={manage} test={false} />);
  if (manage) expect(screen.getByRole("link")).toHaveAttribute("href", "/shipping/settings");
  else expect(screen.getByText("Ask head office to add your pickup address")).toBeVisible();
});

it.each([true, false])("distinguishes null charges from omitted fields for HQ=%s", async (hq) => {
  const data = {
    direction: "FORWARD",
    status: "DRAFT",
    actions: {},
    events: [],
    items: [],
    returns: [],
    pickupSnapshot: {},
    isTest: true,
    ...(hq ? { chargedAmount: null, quotedCharge: null } : {}),
  };
  api.detail.mockResolvedValue({ data });
  render(<Detail params={{ id: "s" }} />);
  expect(await screen.findByText("TEST")).toBeVisible();
  expect(!!screen.queryByText(/Not booked yet/)).toBe(hq);
});

it("allows fractional returns only for fractionally sold items", async () => {
  api.detail.mockResolvedValue({
    data: {
      ...parcel,
      direction: "FORWARD",
      status: "DELIVERED",
      actions: { createReturn: true },
      events: [],
      returns: [],
      pickupSnapshot: {},
      items: [
        { productId: "a", name: "Flour", quantity: 1.5 },
        { productId: "b", name: "Box", quantity: 2 },
      ],
    },
  });
  render(<Detail params={{ id: "s" }} />);
  fireEvent.click(await screen.findByText("Create Return"));
  for (const name of ["Flour", "Box"]) {
    const field = screen.getByLabelText(name) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "0.25" } });
    expect(field.validity.stepMismatch).toBe(name === "Box");
  }
});

it("offers a repeat cancellation when allowed", async () => {
  api.detail.mockResolvedValue({
    data: {
      direction: "FORWARD",
      status: "CANCEL_REQUESTED",
      actions: { cancel: true },
      events: [],
      returns: [],
      items: [],
      pickupSnapshot: {},
    },
  });
  render(<Detail params={{ id: "s" }} />);
  expect(await screen.findByText("Cancel again")).toBeVisible();
});

it("shows mock shipments with local status labels and omits the receiver charge column", async () => {
  api.meta.mockResolvedValue({ data: { mode: "mock" } });
  api.locations.mockResolvedValue({ data: [] });
  api.stats.mockResolvedValue({ data: { total: 3 } });
  const items = ["OUT_FOR_DELIVERY", "RTO_INITIATED", "NEEDS_CHECK"].map((status) => ({
    id: status,
    status,
    statusLabel: "COURIER TEXT",
    shipmentNumber: "SHP-" + status,
    isTest: true,
  }));
  api.list.mockResolvedValue({ data: { items, total: items.length } });
  render(<Shipments />);
  expect(await screen.findByText("Out for delivery")).toBeVisible();
  expect(screen.getByText("Return to sender started")).toBeVisible();
  expect(screen.getByText("Needs check")).toBeVisible();
  expect(screen.queryByText("COURIER TEXT")).toBeNull();
  expect(screen.queryByText("Charge")).toBeNull();
  expect(screen.getByText("Test mode: no courier is booked and no money is charged.")).toBeVisible();
  expect(screen.getAllByText("TEST")).toHaveLength(3);
});

it("shows connection setup progress and the formatted webhook timestamp", async () => {
  await tab("Connection");
  expect(await screen.findByText("Product sizes missing: 3")).toBeVisible();
  expect(screen.getByText("Shipping turned on")).toBeVisible();
  expect(screen.getByText(/Login missing/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Add" })).toBeVisible();
  expect(screen.getByText("Last update").parentElement).toHaveTextContent(formatDateTime("2026-01-02T14:30:00Z"));
});

it("applies one box size to every ticked product", async () => {
  const items = ["a", "b"].map((productId) => ({ productId, name: productId, sku: productId, weightGrams: 500 }));
  api.sizes.mockResolvedValue({ data: { total: 2, missingCount: 2, items } });
  await tab("Product Sizes");
  fireEvent.click(await screen.findByLabelText("Select this page"));
  for (const name of ["Length (cm)", "Breadth (cm)", "Height (cm)"])
    fireEvent.change(screen.getByLabelText(name), { target: { value: "10" } });
  fireEvent.click(screen.getByText("Apply box size"));
  fireEvent.click(screen.getByText("Save changed rows (2)"));
  const box = { weightGrams: 500, lengthCm: 10, breadthCm: 10, heightCm: 10 };
  await waitFor(() =>
    expect(api.saveSizes).toHaveBeenCalledWith([
      { productId: "a", ...box },
      { productId: "b", ...box },
    ]),
  );
});

it("cancels from the list only before pickup and only for the dispatching side", async () => {
  const row = (id: string, status: string, extra = {}) => ({
    id, shipmentNumber: id, sourceNumber: "DC-" + id, toName: "Dealer", status, direction: "FORWARD",
    createdAt: "2026-12-23T10:00:00Z", quotedCharge: 80, chargedAmount: 80, awb: "A" + id, courierName: "Road", ...extra,
  });
  const { quotedCharge: _q, chargedAmount: _c, ...incoming } = row("S3", "PICKUP_SCHEDULED");
  api.meta.mockResolvedValue({ data: { mode: "live", canBook: true, canManage: true } });
  api.stats.mockResolvedValue({ data: { total: 3 } });
  api.locations.mockResolvedValue({ data: [] });
  api.list.mockResolvedValue({ data: { total: 3, items: [row("S1", "PICKUP_SCHEDULED"), row("S2", "IN_TRANSIT"), incoming] } });
  api.action.mockResolvedValue({ data: { status: "CANCELLED" } });
  render(<Shipments />);
  fireEvent.click(await screen.findByRole("button", { name: "Cancel S1" }));
  expect(screen.queryByRole("button", { name: "Cancel S2" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cancel S3" })).toBeNull();
  expect(api.action).not.toHaveBeenCalled();
  fireEvent.change(screen.getByPlaceholderText("Reason"), { target: { value: "Wrong order" } });
  const confirm = screen.getByRole("button", { name: "Confirm Cancel" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  expect(api.action).toHaveBeenCalledTimes(1);
  expect(api.action).toHaveBeenCalledWith("S1", "cancel", { reason: "Wrong order" });
});
