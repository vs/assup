import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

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

import ordersRouter, { enrichOrder } from "../../routes/orders.js";
import { ibkrService } from "../../services/ibkr.js";
import { createTestApp } from "../research/helpers/test-app.js";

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

describe("orders placed directly in TWS (orderId 0)", () => {
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    server = createTestApp({ path: "/api/orders", router: ordersRouter }).listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("refuses to modify them and says to use TWS", async () => {
    const res = await fetch(`${baseUrl}/api/orders/0`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limitPrice: 0.2, quantity: 1, tif: "GTC" }),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/placed directly in TWS/);
    expect(ibkrService.modifyOrder).not.toHaveBeenCalled();
  });

  it("refuses to cancel them and says to use TWS", async () => {
    const res = await fetch(`${baseUrl}/api/orders/0`, { method: "DELETE" });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/placed directly in TWS/);
    expect(ibkrService.cancelOrder).not.toHaveBeenCalled();
  });
});
