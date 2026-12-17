"use client";
import type { InvoiceDetail } from "@/types/models";
import ColumnSort from "@/components/ColumnSort";
import DataTable from "@/components/DataTable";
import ColorBadge, { MonoText } from "@/components/presentation";
import {
  ORDER_STATUS_BADGE_COLOR,
  PAYMENT_STATUS_BADGE_COLOR,
} from "@/lib/definitions";
import { formatCurrency, formatDate } from "@/lib/utils";
import { createColumnHelper } from "@tanstack/react-table";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import React from "react";

/** How an invoice line is named: its order, or its retail sale. */
export const lineLabel = (detail: InvoiceDetail) =>
  detail.orderId ? `#${detail.orderId}` : `Retail #${detail.retailSaleId}`;

export default function InvoiceDetailList({
  invoiceDetails,
}: {
  invoiceDetails: InvoiceDetail[];
}) {
  const router = useRouter();

  const columnHelper = createColumnHelper<InvoiceDetail>();
  const columns = React.useMemo(
    () => [
      columnHelper.accessor((row) => lineLabel(row), {
        id: "lineId",
        header: "ID",
        size: 50,
        cell: (info) => <MonoText>{info.getValue()}</MonoText>,
      }),
      columnHelper.accessor((row) => row.order?.createdAt ?? row.retailSale?.soldAt, {
        id: "lineDate",
        header: ({ column }) => {
          return <ColumnSort column={column}>Date</ColumnSort>;
        },
        cell: (info) => <MonoText>{formatDate(info.getValue())}</MonoText>,
      }),

      columnHelper.accessor((row) => row.order?.status, {
        id: "orderStatus",
        header: "Status",
        cell: (info) =>
          info.getValue() ? (
            <ColorBadge colorMap={ORDER_STATUS_BADGE_COLOR}>
              {info.getValue()}
            </ColorBadge>
          ) : (
            <span className="text-sm text-muted-foreground">Retail sale</span>
          ),
      }),
      columnHelper.accessor((row) => (row.order ?? row.retailSale)?.paymentStatus, {
        id: "orderPaymentStatus",
        header: "Payment Status",
        cell: (info) => (
          <ColorBadge colorMap={PAYMENT_STATUS_BADGE_COLOR}>
            {info.getValue()}
          </ColorBadge>
        ),
      }),
      columnHelper.accessor((row) => (row.order ?? row.retailSale)?.totalAmount, {
        id: "orderAmount",
        header: ({ column }) => {
          return <ColumnSort column={column}>Amount</ColumnSort>;
        },
        meta: {
          align: "right",
        },
        cell: (info) => (
          <span className="font-mono font-semibold text-primary flex justify-end">
            {formatCurrency(info.getValue())}
          </span>
        ),
      }),
    ],
    [],
  );

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="space-y-4"
      >
        <DataTable
          columns={columns}
          data={invoiceDetails}
          emptyMessage="No invoices found."
          // Retail sales have no page of their own.
          onRowClick={(row) => row.orderId && router.push(`/orders/${row.orderId}`)}

        />
      </motion.div>
    </>
  );
}
