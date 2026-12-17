"use client";

import { createRiderAction, updateRiderAction } from "@/backend/actions";
import { RiderFormData, RiderSchema } from "@/backend/schemas/zodSchemas";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import type { Rider } from "@/types/models";
import { zodResolver } from "@hookform/resolvers/zod";
import { Bike } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

function RiderForm({ rider, onClose }: { rider?: Rider; onClose: () => void }) {
  const router = useRouter();
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RiderFormData>({
    resolver: zodResolver(RiderSchema),
    defaultValues: {
      name: rider?.name ?? "",
      phone: rider?.phone ?? "",
      isActive: rider?.isActive ?? true,
    },
  });

  const onSubmit = async (data: RiderFormData) => {
    const res = rider
      ? await updateRiderAction(rider.riderId, data)
      : await createRiderAction(data);
    if (!res.success) {
      toast.add({
        type: "error",
        priority: "high",
        title: `Failed to save rider: ${res.error}`,
      });
      return;
    }
    toast.add({ type: "success", title: rider ? "Rider updated" : "Rider added" });
    onClose();
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <FieldSet>
        <Controller
          control={control}
          name="name"
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="rider-name">Name</FieldLabel>
              <Input id="rider-name" {...field} />
              <FieldError>{errors.name?.message}</FieldError>
            </Field>
          )}
        />
        <Controller
          control={control}
          name="phone"
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="rider-phone">Mobile Number</FieldLabel>
              <Input
                id="rider-phone"
                placeholder="Optional"
                {...field}
                value={field.value ?? ""}
              />
              <FieldError>{errors.phone?.message}</FieldError>
            </Field>
          )}
        />
        {rider && (
          <Controller
            control={control}
            name="isActive"
            render={({ field }) => (
              <Field orientation="horizontal">
                <Switch
                  id="rider-active"
                  checked={field.value ?? true}
                  onCheckedChange={field.onChange}
                />
                <FieldLabel htmlFor="rider-active">Active</FieldLabel>
                <FieldDescription>
                  Inactive riders can&apos;t be picked for new deliveries.
                </FieldDescription>
              </Field>
            )}
          />
        )}
      </FieldSet>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : rider ? "Update Rider" : "Add Rider"}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface RiderFormButtonProps extends React.ComponentProps<typeof Button> {
  children: React.ReactNode;
  /** The rider to edit. Without one, the button adds a rider. */
  rider?: Rider;
}

export function RiderFormButton({ children, rider, ...props }: RiderFormButtonProps) {
  const [isOpen, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <Button onClick={() => setOpen(true)} {...props}>
        {children}
      </Button>
      {/* Mounts on open, so each form starts fresh. */}
      {isOpen && (
        <Modal
          isOpen
          onClose={close}
          title={
            <>
              <Bike />
              {rider ? "Edit Rider" : "Add Rider"}
            </>
          }
          description={
            rider
              ? `Update ${rider.name}. Past orders keep their rider.`
              : "Someone who delivers orders. Riders don't sign in."
          }
        >
          <RiderForm rider={rider} onClose={close} />
        </Modal>
      )}
    </>
  );
}
