import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  adjustRetailStockAction,
  createRetailSaleAction,
  updateRetailProductAction,
  voidRetailSaleAction,
} from "../../../src/backend/actions/retail.actions";
import * as authContext from "../../../src/backend/auth/context";
import {
  RetailProductService,
  RetailSaleService,
} from "../../../src/backend/services/retail.service";
import {
  PaymentMethod,
  RetailStockEntryType,
  UserRole,
} from "../../../src/lib/definitions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../../src/backend/db/database", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/backend/db/database")>()),
  initDatabase: vi.fn().mockResolvedValue(undefined),
}));

const { ADMIN, MANAGER, CASHIER } = UserRole;

const signInAs = (role: UserRole) =>
  vi.spyOn(authContext, "getAuthContext").mockResolvedValue({
    user: { userId: 7, name: "Test", username: "test", role },
  });

const SALE = {
  items: [{ productId: 1, quantity: 2 }],
  discount: 20,
  paymentMethod: PaymentMethod.CASH,
};
const RESTOCK = {
  productId: 1,
  type: RetailStockEntryType.RESTOCK,
  quantity: 5,
};

// Which roles may run each action is in action_permissions.test.ts.
describe("Unit - Retail Server Actions", () => {
  let sell: ReturnType<typeof vi.spyOn>;
  let voidSale: ReturnType<typeof vi.spyOn>;
  let adjust: ReturnType<typeof vi.spyOn>;
  let update: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    sell = vi
      .spyOn(RetailSaleService, "create")
      .mockResolvedValue({ saleId: 1, customerId: 3 } as never);
    voidSale = vi
      .spyOn(RetailSaleService, "voidSale")
      .mockResolvedValue({ saleId: 1, customerId: 3 } as never);
    adjust = vi
      .spyOn(RetailProductService, "adjustStock")
      .mockResolvedValue({ entryId: 1 } as never);
    update = vi
      .spyOn(RetailProductService, "update")
      .mockResolvedValue({ productId: 1 } as never);
  });

  it("should sell, restock, and void as the signed-in user", async () => {
    signInAs(MANAGER);

    expect((await createRetailSaleAction(SALE)).success).toBe(true);
    expect(sell).toHaveBeenCalledWith(SALE, 7);
    expect((await adjustRetailStockAction(RESTOCK)).success).toBe(true);
    expect(adjust).toHaveBeenCalledWith(RESTOCK, 7);
    expect((await voidRetailSaleAction(1, { reason: "Refund" })).success).toBe(true);
    expect(voidSale).toHaveBeenCalledWith(1, { reason: "Refund" }, 7);
  });

  it("should pass the id and the changes to a product update", async () => {
    signInAs(MANAGER);

    expect((await updateRetailProductAction(1, { basePrice: 260 })).success).toBe(true);
    expect(update).toHaveBeenCalledWith(1, { basePrice: 260 });
  });

  it("should need a reason to void", async () => {
    signInAs(ADMIN);

    const res = await voidRetailSaleAction(1, { reason: " " });
    expect(res.success).toBe(false);
    expect(voidSale).not.toHaveBeenCalled();
  });

  it("should refuse a negative discount before reaching the service", async () => {
    signInAs(CASHIER);

    const res = await createRetailSaleAction({ ...SALE, discount: -1 });
    expect(res).toMatchObject({ success: false, fieldErrors: { discount: expect.any(Array) } });
    expect(sell).not.toHaveBeenCalled();
  });

  it("should need a reason to write stock off", async () => {
    signInAs(MANAGER);

    const res = await adjustRetailStockAction({
      ...RESTOCK,
      type: RetailStockEntryType.WRITE_OFF,
    });
    expect(res.success).toBe(false);
    expect(adjust).not.toHaveBeenCalled();
  });

  it("should pass service errors back as a failed response", async () => {
    signInAs(CASHIER);
    sell.mockRejectedValueOnce(new Error("Only 1 Round left in stock"));

    expect(await createRetailSaleAction(SALE)).toEqual({
      success: false,
      error: "Only 1 Round left in stock",
    });
  });
});
