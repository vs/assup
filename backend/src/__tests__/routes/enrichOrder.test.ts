import { describe, it, expect, vi } from "vitest";

vi.mock("../../services/ibkr.js", () => ({
  ibkrService: {
    isConnected: vi.fn(() => true),
    getAllOpenOrders: vi.fn(async () => []),
    modifyOrder: vi.fn(),
    cancelOrder: vi.fn(),
  },
}));
vi.mock("../../services/assignment.service.js", () => ({
  assignmentService: {},
  getSecurityKey: (symbol: string, secType: string) => `${symbol}:${secType}`,
}));
vi.mock("../../services/allocation.service.js", () => ({ allocationService: {} }));
vi.mock("../../services/rollCandidates.service.js", () => ({ findRollCandidates: vi.fn() }));
vi.mock("../../services/sse.js", () => ({ sseService: {} }));
vi.mock("../../services/ironCondor.service.js", () => ({ placeComboOrder: vi.fn() }));
vi.mock("../../services/quotes/index.js", () => ({ quoteHub: {}, quoteKey: vi.fn() }));

import { enrichOrder } from "../../routes/orders.js";

const emptyAssignments = new Map() as any;

describe("enrichOrder", () => {
  it("exposes strike, ISO expiry and tif for option orders", () => {
    const order = enrichOrder(
      {
        orderId: 42,
        contract: {
          symbol: "QZAC",
          secType: "OPT",
          conId: 123,
          strike: 40,
          right: "P",
          lastTradeDateOrContractMonth: "20260116",
        },
        order: { action: "SELL", totalQuantity: 2, orderType: "LMT", lmtPrice: 1.25, tif: "GTC" },
        orderState: { status: "Submitted" },
      } as any,
      emptyAssignments
    );

    expect(order).toMatchObject({
      orderId: 42,
      symbol: "QZAC",
      secType: "OPT",
      right: "P",
      strike: 40,
      expiry: "2026-01-16",
      action: "SELL",
      quantity: 2,
      limitPrice: 1.25,
      tif: "GTC",
      status: "Submitted",
    });
  });

  it("leaves strike and expiry unset for stock orders", () => {
    const order = enrichOrder(
      {
        orderId: 7,
        contract: { symbol: "QZAC", secType: "STK", conId: 9 },
        order: { action: "BUY", totalQuantity: 100, orderType: "LMT", lmtPrice: 38, tif: "DAY" },
        orderState: { status: "PreSubmitted" },
      } as any,
      emptyAssignments
    );

    expect(order.strike).toBeUndefined();
    expect(order.expiry).toBeUndefined();
    expect(order.tif).toBe("DAY");
  });
});

