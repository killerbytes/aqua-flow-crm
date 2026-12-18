"use client";

import {
  getActiveRidersAction,
  updateOrderStatusAction,
} from "@/backend/actions";
import type { Order, Rider } from "@/types/models";
import { hasRole, RoleGuard } from "@/components/auth/RoleGuard";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { OrderStatus, PaymentStatus, UserRole } from "@/lib/definitions";
import { useSessionUser } from "@/components/auth/SessionUser";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/store/uiStore";
import {
  Ban,
  Banknote,
  Bike,
  Check,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { VoidOrderDialog } from "./VoidOrderDialog";

interface OrderActionsProps {
  order: Order;
  size?: "default" | "sm";
  className?: string;
  showPayment?: boolean;
  /**
   * The order is on an active invoice, so it can't be paid directly, edited, or
   * voided. Those buttons are hidden, as the server would refuse them.
   */
  isInvoiced?: boolean;
  /**
   * "list" shows only the delivery steps (Out For Delivery, Mark as
   * Delivered). Payment, Edit, and the More menu (Change Rider, Back to
   * Pending, Void Order) stay on the details page.
   */
  variant?: "list" | "detail";
}

export default function OrderActions({
  order,
  size = "default",
  className,
  showPayment = false,
  isInvoiced = false,
  variant = "detail",
}: OrderActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { setPaymentModalOpen, setOrderFormModalOpen } = useUIStore();
  const isDetail = variant === "detail";
  // Void, Payment, and Edit: details page only, and never for an invoiced order.
  const canChangeOrder = isDetail && !isInvoiced;

  // The More menu holds the rare actions. It is hidden when it would be empty,
  // so who sees each item is worked out here; the server checks again.
  const role = useSessionUser()?.role;
  const [isVoidOpen, setVoidOpen] = useState(false);
  const [isReturnOpen, setReturnOpen] = useState(false);
  const [isChangeRiderOpen, setChangeRiderOpen] = useState(false);
  const isPendingUnpaid =
    order.status === OrderStatus.PENDING &&
    order.paymentStatus === PaymentStatus.UNPAID;
  // A Cashier may only void an order that is still pending and unpaid.
  const canVoid =
    canChangeOrder &&
    order.status !== OrderStatus.CANCELLED &&
    hasRole(role, [
      UserRole.ADMIN,
      UserRole.MANAGER,
      ...(isPendingUnpaid ? [UserRole.CASHIER] : []),
    ]);
  const canReturnToPending =
    isDetail && order.status === OrderStatus.OUT_FOR_DELIVERY;

  // The rider picker in the delivery dialogs. Riders load when one opens, and
  // it starts on the rider already assigned, if they are still active.
  const [riders, setRiders] = useState<Rider[] | null>(null);
  const [ridersFailed, setRidersFailed] = useState(false);
  const [riderId, setRiderId] = useState<number | null>(null);
  // Each open or close starts a new request, so a late reply is ignored.
  const ridersRequest = useRef(0);
  const loadRiders = (open: boolean) => {
    const request = ++ridersRequest.current;
    if (!open) return;
    setRiders(null);
    setRidersFailed(false);
    setRiderId(null);
    getActiveRidersAction().then((res) => {
      if (request !== ridersRequest.current) return;
      const active = res.success ? res.data : [];
      setRidersFailed(!res.success);
      setRiders(active);
      if (active.some((r) => r.riderId === order.riderId)) {
        setRiderId(order.riderId);
      }
    });
  };
  const riderPicker = (required: boolean) => (
    <Field>
      <FieldLabel htmlFor={`order-${order.orderId}-rider`}>
        {required ? "Rider" : "Rider (optional)"}
      </FieldLabel>
      <Select
        value={riderId}
        onValueChange={(value) => setRiderId(value as number | null)}
      >
        <SelectTrigger id={`order-${order.orderId}-rider`}>
          <SelectValue>
            {(value) =>
              riders?.find((r) => r.riderId === value)?.name ??
              (riders ? "Select a rider..." : "Loading riders...")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {riders?.map((r) => (
            <SelectItem key={r.riderId} value={r.riderId}>
              {r.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {ridersFailed ? (
        <FieldDescription>
          Couldn&apos;t load the riders. Close this and try again.
        </FieldDescription>
      ) : (
        riders?.length === 0 && (
          <FieldDescription>
            No active riders. Add one on the Riders page.
          </FieldDescription>
        )
      )}
    </Field>
  );

  // Resolves once the update and refresh are done, so ConfirmDialog can close.
  const handleClick = (status: OrderStatus, rider?: number | null) =>
    new Promise<void>((resolve) =>
      startTransition(async () => {
        try {
          await updateStatus(status, rider);
        } finally {
          resolve();
        }
      }),
    );

  const updateStatus = async (status: OrderStatus, rider?: number | null) => {
    const res = await updateOrderStatusAction(order.orderId, status, rider);
    if (!res.success) {
      toast.add({
        type: "error",
        title: res.error || "Failed to update order status",
      });
      // A refusal usually means someone else changed the order, so show it as
      // it is now.
      router.refresh();
      return;
    }
    toast.add({
      type: "success",
      title:
        status === order.status
          ? `Order #${order.orderId} rider changed`
          : `Order #${order.orderId} status updated to ${status}`,
    });
    router.refresh();
  };

  return (
    <div
      className={cn("flex items-center gap-2", className)}
      onClick={(e) => e.stopPropagation()}
    >
      <RoleGuard
        allowedRoles={[UserRole.ADMIN, UserRole.MANAGER, UserRole.CASHIER]}
      >
        <div className="ml-auto flex items-center gap-2">
          <RoleGuard
            allowedRoles={[UserRole.ADMIN, UserRole.MANAGER, UserRole.CASHIER]}
          >
            {canChangeOrder && showPayment && order.paymentStatus !== PaymentStatus.PAID &&
              order.status !== OrderStatus.CANCELLED && (
                <Button
                  size={size}
                  onClick={() => setPaymentModalOpen(true, order)}
                >
                  <Banknote className="w-4 h-4" /> Payment
                </Button>
              )}
            {canChangeOrder &&
              order.status === OrderStatus.PENDING &&
              order.paymentStatus !== PaymentStatus.PAID && (
                <Button
                  size={size}
                  variant="outline"
                  onClick={() => setOrderFormModalOpen(true, null, order)}
                >
                  <Pencil className="w-4 h-4" /> Edit
                </Button>
              )}
          </RoleGuard>
          {order.status === OrderStatus.PENDING && (
            <ConfirmDialog
              isLoading={isPending}
              onConfirm={() =>
                handleClick(OrderStatus.OUT_FOR_DELIVERY, riderId)
              }
              onOpenChange={loadRiders}
              title="Mark order as out for delivery?"
              description="Assign the rider now, or when it's delivered."
              body={riderPicker(false)}
              actionButtonText="Out For Delivery"
            >
              <Button
                size={size}
                className="bg-orange-500 hover:bg-orange-600"
              >
                <Truck className="w-4 h-4" /> Out For Delivery
              </Button>
            </ConfirmDialog>
          )}
          {order.status === OrderStatus.OUT_FOR_DELIVERY && (
            <ConfirmDialog
              isLoading={isPending}
              onConfirm={() => handleClick(OrderStatus.DELIVERED, riderId)}
              onOpenChange={loadRiders}
              title="Mark order as delivered?"
              description="Confirm or change the rider who delivered it."
              body={riderPicker(true)}
              disabled={riderId === null}
              actionButtonText="Mark as Delivered"
            >
              <Button size={size} className="bg-green-500 hover:bg-green-600">
                <Check className="w-4 h-4" /> Mark as Delivered
              </Button>
            </ConfirmDialog>
          )}
          {(canReturnToPending || canVoid) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    size={size === "sm" ? "icon-sm" : "icon"}
                    variant="outline"
                    aria-label="More actions"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-auto min-w-44">
                {canReturnToPending && (
                  <DropdownMenuItem
                    onClick={() => {
                      setChangeRiderOpen(true);
                      loadRiders(true);
                    }}
                  >
                    <Bike /> Change Rider
                  </DropdownMenuItem>
                )}
                {canReturnToPending && (
                  <DropdownMenuItem onClick={() => setReturnOpen(true)}>
                    <RotateCcw /> Back to Pending
                  </DropdownMenuItem>
                )}
                {canReturnToPending && canVoid && <DropdownMenuSeparator />}
                {canVoid && (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setVoidOpen(true)}
                  >
                    <Ban /> Void Order
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {/* Outside the menu, so they stay open after it closes. */}
        <ConfirmDialog
          open={isChangeRiderOpen}
          onOpenChange={(open) => {
            setChangeRiderOpen(open);
            loadRiders(open);
          }}
          isLoading={isPending}
          onConfirm={() => handleClick(OrderStatus.OUT_FOR_DELIVERY, riderId)}
          title="Change the rider?"
          description="Hand this order to another rider. It stays out for delivery."
          body={riderPicker(true)}
          disabled={riderId === null || riderId === order.riderId}
          actionButtonText="Change Rider"
        />
        <ConfirmDialog
          open={isReturnOpen}
          onOpenChange={setReturnOpen}
          isLoading={isPending}
          onConfirm={() => handleClick(OrderStatus.PENDING)}
          title="Return order to pending?"
          description=""
          actionButtonText="Back to Pending"
        />
        <VoidOrderDialog
          orderId={order.orderId}
          isPaid={order.paymentStatus === PaymentStatus.PAID}
          isOpen={isVoidOpen}
          onClose={() => setVoidOpen(false)}
        />
      </RoleGuard>
    </div>
  );
}
