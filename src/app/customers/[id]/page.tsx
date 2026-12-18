import { requirePagePermission } from "@/backend/auth/context";
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarDays,
  ClockAlert,
  DollarSign,
  Edit,
  MapPin,
  Package,
  Phone,
  Plus,
  Receipt,
  ShoppingBag,
  StickyNote,
  Tag,
  TrendingUp,
  User,
} from "lucide-react";
import Link from "next/link";

import { initDatabase } from "@/backend/db/database";
import { checkPermission } from "@/backend/rbac/permissions";
import {
  CustomerService,
  EquipmentService,
  InvoiceService,
  OrderService,
  ProductService,
  RetailSaleService,
} from "@/backend/services";
import { CommonService } from "@/backend/services/commonService";
import { RoleGuard } from "@/components/auth/RoleGuard";
import PageHeader from "@/components/shared/PageHeader";
import TabWrapper from "@/components/TabWrapper";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CustomerFormModal } from "@/features/customers/components/CustomerFormModal";
import { CustomerFormModalButton } from "@/features/customers/components/CustomerFormModalButton";
import { DeleteSpecialPricingButton } from "@/features/customers/components/DeleteSpecialPricingButton";
import { LogEquipmentModal } from "@/features/customers/components/LogEquipmentModal";
import { LogEquipmentModalButton } from "@/features/customers/components/LogEquipmentModalButton";
import { SpecialPricingModal } from "@/features/customers/components/SpecialPricingModal";
import { SpecialPricingModalButton } from "@/features/customers/components/SpecialPricingModalButton";
import { InvoiceFormModal } from "@/features/invoices/components/InvoiceFormModal";
import { InvoiceFormModalButton } from "@/features/invoices/components/InvoiceFormModalButton";
import InvoiceList from "@/features/invoices/components/InvoiceList";
import { OrderFormModal } from "@/features/orders/components/OrderFormModal";
import { OrderFormModalButton } from "@/features/orders/components/OrderFormModalButton";
import EquipmentLogs from "@/features/products/components/EquipmentLogs";
import CustomerHistoryList from "@/features/customers/components/CustomerHistoryList";
import { mergeHistory } from "@/features/customers/history";
import { CustomerStatus, UserRole } from "@/lib/definitions";
import { parsePageParams, toPagination } from "@/lib/pagination";
import { fromCents, toCents } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed py-4 text-center text-xs text-muted-foreground">
      {children}
    </p>
  );
}

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    tab?: string;
    limit?: string;
    page?: string;
    sort?: string;
    order?: "ASC" | "DESC";
  }>;
}) {
  await initDatabase();
  const user = await requirePagePermission("VIEW_CUSTOMERS");
  const { id } = await params;
  const search = await searchParams;
  const { sort, order } = search;
  // URL values arrive as text.
  const { limit, page } = parsePageParams(search);
  let customer;

  try {
    customer = await CustomerService.get(id);
  } catch (err) {
    console.log(err);
    customer = null;
  }
  if (!customer || !customer.customerId) redirect("/customers");
  const isInactive = customer.status === CustomerStatus.INACTIVE;

  const products = await ProductService.getAll();
  const logsPromise = EquipmentService.getAll({
    limit,
    page,
    sort,
    order,
    query: {
      customerId: Number(id),
    },
  });
  // Orders and retail sales share one history list, so each source gives its
  // newest rows up to the end of this page and the page is cut from both.
  // shortcut: reads page * limit rows from each, fine for one customer; use a
  // SQL UNION if deep pages get slow.
  const historyLimit = page * limit;
  const orders = await OrderService.getAll({
    limit: historyLimit,
    page: 1,
    sort: "createdAt",
    order: "DESC",
    query: {
      customerId: Number(id),
    },
  });
  const invoices = await InvoiceService.getAll({
    limit,
    page,
    sort,
    order,
    query: {
      customerId: Number(id),
    },
  });
  const retailSales = await RetailSaleService.getAll({
    limit: historyLimit,
    page: 1,
    query: { customerId: Number(id) },
  });
  const historyRows = mergeHistory(orders.rows, retailSales.rows, page, limit);
  const historyPagination = toPagination(
    orders.pagination.total + retailSales.pagination.total,
    limit,
    page,
  );
  const barangays = CommonService.getBarangays();

  const activeRegularBalances =
    customer.equipmentBalances?.filter((b) => (b.quantityOwed ?? 0) > 0) || [];

  const activeTemporaryBalances =
    customer.equipmentBalances?.filter(
      (b) => (b.quantityTemporaryOwed ?? 0) > 0,
    ) || [];

  const specialPricings = customer.specialPricings || [];
  const unitsOut = activeRegularBalances.reduce(
    (sum, b) => sum + (b.quantityOwed ?? 0),
    0,
  );
  // Orders and account retail sales both count as owed and as sales.
  const unpaid =
    Number(orders.summary?.unpaidOrders?.value || 0) +
    retailSales.summary.unpaid;
  const deliveredSales = fromCents(
    toCents(Number(orders.summary?.totalAmount?.value || 0)) +
      toCents(retailSales.summary.total),
  );
  const initials = customer.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
  const customerSince = new Date(customer.createdAt).toLocaleDateString(
    "en-PH",
    { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila" },
  );

  const stats = [
    {
      label: "Sales",
      value: formatCurrency(deliveredSales),
      icon: <TrendingUp className="size-4" />,
      warning: false,
    },
    {
      label: "Orders",
      value: orders.pagination.total,
      icon: <ShoppingBag className="size-4" />,
      warning: false,
    },
    {
      label: "Unpaid",
      value: unpaid,
      icon: <Receipt className="size-4" />,
      warning: unpaid > 0,
    },
    {
      label: "Containers Out",
      value: unitsOut,
      icon: <Package className="size-4" />,
      warning: false,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <PageHeader>
          <User />
          Customer Profile
        </PageHeader>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft size={16} /> Back to Customers
        </Link>
      </div>

      {/* Profile */}
      <Card>
        <CardContent className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
              {initials || <User />}
            </div>
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-2xl font-bold tracking-tight">
                  {customer.name}
                </h2>
                {isInactive && <Badge variant="secondary">Inactive</Badge>}
                <CustomerFormModalButton customer={customer} variant="ghost">
                  <Edit className="size-4" />
                  Edit
                </CustomerFormModalButton>

              </div>
              <div className="flex flex-col gap-1.5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-5">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4 shrink-0" />
                  {[customer.address, customer.barangay]
                    .filter(Boolean)
                    .join(", ") || "No address"}
                </span>
                {customer.phone ? (
                  <a
                    href={`tel:${customer.phone}`}
                    className="inline-flex items-center gap-1.5 hover:text-foreground"
                  >
                    <Phone className="size-4 shrink-0" />
                    {customer.phone}
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="size-4 shrink-0" />
                    No phone
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4 shrink-0" />
                  Customer since {customerSince}
                </span>
              </div>
            </div>
          </div>

          <RoleGuard
            allowedRoles={[UserRole.ADMIN, UserRole.MANAGER, UserRole.CASHIER]}
          >
            <div className="flex flex-wrap gap-2 lg:max-w-md lg:justify-end">
              <OrderFormModalButton customer={customer} disabled={isInactive}>
                <ShoppingBag className="size-4" />
                Create Order
              </OrderFormModalButton>
              <InvoiceFormModalButton
                customer={customer}
                variant="outline"
                disabled={isInactive}
              >
                <DollarSign className="size-4" />
                Create Invoice
              </InvoiceFormModalButton>
              <LogEquipmentModalButton
                customerId={customer.customerId}
                variant="outline"
                disabled={isInactive}
              >
                <ArrowRightLeft className="size-4" />
                Log Equipment
              </LogEquipmentModalButton>
            </div>
          </RoleGuard>
        </CardContent>
      </Card>

      {/* Temporary loans need to come back right away, so they stand out. */}
      {activeTemporaryBalances.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
            <ClockAlert className="size-4" /> Temporary loans to retrieve
          </h2>
          <div className="flex flex-wrap gap-2">
            {activeTemporaryBalances.map((balance) => (
              <span
                key={`temp-${balance.balanceId}`}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-background/60 px-3 py-1.5 text-sm"
              >
                {balance.product?.name}
                <span className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  {balance.quantityTemporaryOwed}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* At a glance */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} size="sm">
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span className="text-xs font-medium">{stat.label}</span>
                <span
                  className={
                    stat.warning
                      ? "flex size-7 items-center justify-center rounded-md bg-rose-500/10 text-rose-500"
                      : "flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary"
                  }
                >
                  {stat.icon}
                </span>
              </div>
              <div
                className={`text-xl font-bold tabular-nums sm:text-2xl ${stat.warning ? "text-rose-500" : ""
                  }`}
              >
                {stat.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Details */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Package className="size-4 text-primary" /> Borrowed Equipment
            </CardTitle>
            <CardDescription>Units the customer has with them</CardDescription>
          </CardHeader>
          <CardContent>
            {activeRegularBalances.length === 0 ? (
              <EmptyNote>No borrowed equipment.</EmptyNote>
            ) : (
              <ul className="divide-y">
                {activeRegularBalances.map((balance) => (
                  <li
                    key={balance.balanceId}
                    className="flex items-center justify-between py-2"
                  >
                    <span>{balance.product?.name}</span>
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 text-sm font-semibold tabular-nums text-primary">
                      {balance.quantityOwed}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Tag className="size-4 text-orange-500" /> Special Discounts
            </CardTitle>
            <CardDescription>Taken off the price of each unit</CardDescription>
            <CardAction>
              <SpecialPricingModalButton customer={customer} variant="outline">
                <Plus />
                Add
              </SpecialPricingModalButton>

            </CardAction>
          </CardHeader>
          <CardContent>
            {specialPricings.length === 0 ? (
              <EmptyNote>No special discounts.</EmptyNote>
            ) : (
              <ul className="divide-y">
                {specialPricings.map((pricing) => (
                  <li
                    key={pricing.pricingId}
                    className="flex items-center justify-between py-2"
                  >
                    <span>{pricing.product?.name}</span>
                    <span className="flex items-center gap-1">
                      <span className="rounded-md bg-orange-500/10 px-2 py-0.5 text-sm font-semibold tabular-nums text-orange-600 dark:text-orange-400">
                        −{formatCurrency(pricing.discountAmount)}
                      </span>
                      <DeleteSpecialPricingButton
                        pricingId={pricing.pricingId}
                        productName={pricing.product?.name}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card size="sm" className="md:col-span-2 xl:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <StickyNote className="size-4 text-primary" /> Notes
            </CardTitle>
          </CardHeader>
          <CardContent>
            {customer.notes ? (
              <p className="whitespace-pre-wrap text-sm">{customer.notes}</p>
            ) : (
              <EmptyNote>No notes.</EmptyNote>
            )}
          </CardContent>
        </Card>
      </div>

      <TabWrapper defaultValue="history">
        <TabsList>
          <TabsTrigger value="history">Order History</TabsTrigger>
          <TabsTrigger value="logs">Equipment Logs</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
        </TabsList>
        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle>Order History</CardTitle>
              <CardDescription>
                Every order and retail purchase by this customer
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CustomerHistoryList
                rows={historyRows}
                pagination={historyPagination}
                canVoidRetail={checkPermission(user.role, "VOID_RETAIL_SALE")}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="logs">
          <Card>
            <CardHeader>
              <CardTitle>Equipment Logs</CardTitle>
              <CardDescription>Equipment lent out and returned</CardDescription>
            </CardHeader>
            <CardContent>
              <EquipmentLogs logsPromise={logsPromise} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="invoices">
          <Card>
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
              <CardDescription>
                Every invoice issued to this customer
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvoiceList invoices={invoices} hideCustomer />
            </CardContent>
          </Card>
        </TabsContent>
      </TabWrapper>

      <CustomerFormModal barangays={barangays} />
      <LogEquipmentModal products={products} />
      <SpecialPricingModal products={products} />
      <InvoiceFormModal />
      <OrderFormModal />
    </div>
  );
}
