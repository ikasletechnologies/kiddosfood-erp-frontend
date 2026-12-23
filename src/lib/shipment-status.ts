const labels: Record<string, string> = {
  AWB_ASSIGNED: "AWB assigned",
  RTO_INITIATED: "Return to sender started",
  RTO_IN_TRANSIT: "Return to sender in transit",
  RTO_DELIVERED: "Returned to sender",
};

export function shipmentStatusText(status: string) {
  return labels[status] || status[0] + status.slice(1).toLowerCase().replaceAll("_", " ");
}
