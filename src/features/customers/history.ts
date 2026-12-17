import type { Order, RetailSale } from "@/types/models";

/** One row of a customer's history: a refill order or a retail sale. */
export type HistoryRow =
  | { kind: "order"; at: Date; order: Order }
  | { kind: "retail"; at: Date; sale: RetailSale };

/**
 * One page of a customer's orders and retail sales together, newest first.
 * Each source must hold its newest `page * limit` rows, newest first, so the
 * page can be cut from them.
 */
export const mergeHistory = (
  orders: Order[],
  sales: RetailSale[],
  page: number,
  limit: number,
): HistoryRow[] =>
  [
    ...orders.map((order) => ({
      kind: "order" as const,
      at: new Date(order.createdAt),
      order,
    })),
    ...sales.map((sale) => ({
      kind: "retail" as const,
      at: new Date(sale.soldAt),
      sale,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice((page - 1) * limit, page * limit);
