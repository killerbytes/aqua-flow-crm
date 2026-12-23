import Pager from "@/components/Pager";
import { ColorBadge, MonoText } from "@/components/presentation";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { HistoryRow } from "@/features/customers/history";
import OrderActions from "@/features/orders/components/OrderActions";
import { PaymentModal } from "@/features/orders/components/PaymentModal";
import { RetailAccountBadge } from "@/features/retail/components/RetailSaleList";
import { VoidRetailSaleButton } from "@/features/retail/components/VoidRetailSaleButton";
import {
  ORDER_STATUS_BADGE_COLOR,
  PAYMENT_METHOD_BADGE_COLOR,
  PAYMENT_STATUS_BADGE_COLOR,
  PaymentStatus,
} from "@/lib/definitions";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { Pagination } from "@/types";
import Link from "next/link";

/**
 * A customer's refill orders and retail purchases in one list, newest first.
 * Voided retail sales stay in it, marked.
 */
export default function CustomerHistoryList({
  rows,
  pagination,
  canVoidRetail = false,
}: {
  rows: HistoryRow[];
  pagination: Pagination;
  /** Whether to show Void on retail sales: checkPermission(role, "VOID_RETAIL_SALE"). */
  canVoidRetail?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>ID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-10 text-center text-muted-foreground"
                >
                  No orders or retail purchases yet.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) =>
                row.kind === "order" ? (
                  <OrderRow key={`order-${row.order.orderId}`} row={row} />
                ) : (
                  <RetailRow
                    key={`retail-${row.sale.saleId}`}
                    row={row}
                    canVoid={canVoidRetail}
                  />
                ),
              )
            )}
          </TableBody>
        </Table>
      </div>
      {pagination.totalPages > 1 && <Pager initial={pagination} />}
      <PaymentModal />
    </div>
  );
}

const When = ({ at }: { at: Date }) => (
  <TableCell className="whitespace-nowrap leading-tight">
    <div className="text-sm">{formatDateTime(at, "MMM d, yyyy")}</div>
    <div className="text-xs text-muted-foreground">
      {formatDateTime(at, "h:mm a")}
    </div>
  </TableCell>
);

function OrderRow({ row }: { row: Extract<HistoryRow, { kind: "order" }> }) {
  const { order } = row;
  return (
    <TableRow>
      <TableCell>
        <Badge variant="outline">Order</Badge>
      </TableCell>
      <TableCell>
        <Link href={`/orders/${order.orderId}`} className="hover:underline">
          <MonoText>#{order.orderId}</MonoText>
        </Link>
      </TableCell>
      <When at={row.at} />
      <TableCell>
        <ColorBadge colorMap={ORDER_STATUS_BADGE_COLOR}>{order.status}</ColorBadge>
      </TableCell>
      <TableCell>
        <div className="space-x-1">
          <ColorBadge colorMap={PAYMENT_STATUS_BADGE_COLOR}>
            {order.paymentStatus}
          </ColorBadge>
          {order.paymentStatus === PaymentStatus.PAID && order.paymentMethod && (
            <ColorBadge colorMap={PAYMENT_METHOD_BADGE_COLOR}>
              {order.paymentMethod}
            </ColorBadge>
          )}
        </div>
      </TableCell>
      <TableCell className="text-right font-semibold tabular-nums">
        {formatCurrency(order.totalAmount)}
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end">
          <OrderActions order={order} size="sm" variant="list" />
        </div>
      </TableCell>
    </TableRow>
  );
}

function RetailRow({
  row,
  canVoid,
}: {
  row: Extract<HistoryRow, { kind: "retail" }>;
  canVoid: boolean;
}) {
  const { sale } = row;
  const voided = !!sale.voidedAt;
  return (
    <TableRow className={voided ? "text-muted-foreground" : undefined}>
      <TableCell>
        <Badge variant="secondary">Retail</Badge>
      </TableCell>
      <TableCell>
        <MonoText>#{sale.saleId}</MonoText>
      </TableCell>
      <When at={row.at} />
      <TableCell className="whitespace-normal">
        {(sale.items ?? [])
          .map(
            (item) =>
              `${item.product?.name ?? "Unknown product"} × ${item.quantity}`,
          )
          .join(", ")}
        {voided && (
          <span className="block text-xs">
            <Badge variant="destructive">Voided</Badge>{" "}
            {sale.voidedByUser?.name ?? "Not recorded"}: {sale.voidReason}
          </span>
        )}
      </TableCell>
      <TableCell>
        {sale.paymentMethod ? (
          <ColorBadge colorMap={PAYMENT_METHOD_BADGE_COLOR}>
            {sale.paymentMethod}
          </ColorBadge>
        ) : (
          <RetailAccountBadge sale={sale} />
        )}
      </TableCell>
      <TableCell
        className={`text-right font-semibold tabular-nums ${voided ? "line-through" : ""}`}
      >
        {formatCurrency(sale.totalAmount)}
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-end">
          {!voided && canVoid && <VoidRetailSaleButton saleId={sale.saleId} />}
        </div>
      </TableCell>
    </TableRow>
  );
}
