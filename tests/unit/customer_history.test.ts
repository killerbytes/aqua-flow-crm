import { describe, expect, it } from "vitest";
import { mergeHistory } from "../../src/features/customers/history";
import type { Order, RetailSale } from "../../src/types/models";

const order = (orderId: number, day: number) =>
  ({ orderId, createdAt: new Date(2026, 0, day) }) as Order;
const sale = (saleId: number, day: number) =>
  ({ saleId, soldAt: new Date(2026, 0, day) }) as RetailSale;

const ids = (rows: ReturnType<typeof mergeHistory>) =>
  rows.map((row) => (row.kind === "order" ? `o${row.order.orderId}` : `r${row.sale.saleId}`));

describe("Unit - Customer history", () => {
  // Each source arrives newest first, holding the newest page * limit rows.
  const orders = [order(3, 9), order(2, 5), order(1, 1)];
  const sales = [sale(2, 8), sale(1, 4)];

  it("should interleave orders and retail sales, newest first", () => {
    expect(ids(mergeHistory(orders, sales, 1, 10))).toEqual(["o3", "r2", "o2", "r1", "o1"]);
  });

  it("should cut the requested page from both", () => {
    expect(ids(mergeHistory(orders, sales, 1, 2))).toEqual(["o3", "r2"]);
    expect(ids(mergeHistory(orders, sales, 2, 2))).toEqual(["o2", "r1"]);
    expect(ids(mergeHistory(orders, sales, 3, 2))).toEqual(["o1"]);
  });
});
