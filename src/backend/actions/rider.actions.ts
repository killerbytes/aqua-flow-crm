"use server";

import { revalidatePath } from "next/cache";
import { createProtectedAction } from "../lib/safe-action";
import { RiderFormData, RiderSchema } from "../schemas/zodSchemas";
import { RiderService } from "../services/rider.service";

/** For the rider picker on the order buttons. */
export const getActiveRidersAction = createProtectedAction({
  permission: "UPDATE_DELIVERY_STATUS",
  handler: async () => {
    return await RiderService.getActive();
  },
});

export const createRiderAction = createProtectedAction({
  permission: "MANAGE_RIDERS",
  schema: RiderSchema,
  handler: async (_ctx, input: RiderFormData) => {
    const result = await RiderService.create(input);
    revalidatePath("/riders");
    return result;
  },
});

export const updateRiderAction = createProtectedAction({
  permission: "MANAGE_RIDERS",
  schema: RiderSchema.partial(),
  inputIndex: 1,
  handler: async (
    _ctx,
    id: number | string,
    input: Partial<RiderFormData>,
  ) => {
    const result = await RiderService.update(id, input);
    revalidatePath("/riders");
    return result;
  },
});
