import { beforeAll, describe, expect, it } from "vitest";
import {
  CustomerService,
  InvoiceService,
  OrderService,
  RetailProductService,
  RetailSaleService,
} from "../../src/backend/services";
import { DashboardService } from "../../src/backend/services/dashboard.service";
import {
  FinanceReportService,
  parseDateRange,
} from "../../src/backend/services/finance-report.service";
import {
  CustomerStatus,
  InvoiceStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RetailStockEntryType,
} from "../../src/lib/definitions";
import { setupTestDatabase } from "../helpers/db.setup";

const USER_ID = 1;
const WEEK = 7 * 24 * 60 * 60 * 1000;

let productId: number;

const newCustomer = async (name: string) =>
  (await CustomerService.create({ name, address: "123 Test Street", phone: "" }))!;

/** A sale of `quantity` units at 250 each, charged to the customer's account. */
const charge = (customerId: number, quantity = 1) =>
  RetailSaleService.create(
    { customerId, items: [{ productId, quantity }], chargeToAccount: true },
    USER_ID,
  );

const invoice = (
  customerId: number,
  retailSaleIds: number[],
  items: number[] = [],
) =>
  InvoiceService.create(
    {
      customerId,
      dateIssued: new Date(),
      dueDate: new Date(Date.now() + WEEK),
      status: InvoiceStatus.UNPAID,
      items,
      retailSaleIds,
    },
    USER_ID,
  );

const payInFull = (invoiceId: number, paymentAmount: number) =>
  InvoiceService.payInvoice(
    { invoiceId, paymentAmount, paymentMethod: PaymentMethod.GCASH },
    USER_ID,
  );

const saleStatus = async (saleId: number) =>
  (await RetailSaleService.get(saleId))!.paymentStatus;

describe("Integration - Retail Sales on Account", () => {
  beforeAll(async () => {
    await setupTestDatabase();
    const product = (await RetailProductService.create({
      name: "New 5-Gallon",
      basePrice: 250,
    }))!;
    productId = product.productId;
    await RetailProductService.adjustStock(
      { productId, type: RetailStockEntryType.RESTOCK, quantity: 100, notes: "Supplier" },
      USER_ID,
    );
  });

  it("should record the sale unpaid with no payment method, and still take the stock", async () => {
    const buyer = await newCustomer("Account Buyer");
    const before = (await RetailProductService.get(productId))!.stockOnHand;

    const sale = await charge(buyer.customerId, 2);

    expect(sale.paymentStatus).toBe(PaymentStatus.UNPAID);
    expect(sale.paymentMethod).toBeNull();
    expect(sale.totalAmount).toBe(500);
    expect((await RetailProductService.get(productId))!.stockOnHand).toBe(before - 2);
  });

  it("should keep a counter sale paid, and still need its payment method", async () => {
    const buyer = await newCustomer("Counter Buyer");
    const sale = await RetailSaleService.create(
      {
        customerId: buyer.customerId,
        items: [{ productId, quantity: 1 }],
        paymentMethod: PaymentMethod.CASH,
      },
      USER_ID,
    );
    expect(sale.paymentStatus).toBe(PaymentStatus.PAID);

    await expect(
      RetailSaleService.create(
        { customerId: buyer.customerId, items: [{ productId, quantity: 1 }] },
        USER_ID,
      ),
    ).rejects.toThrow(/Payment method is required/);
  });

  it("should refuse to charge the walk-in account", async () => {
    await expect(
      RetailSaleService.create(
        { items: [{ productId, quantity: 1 }], chargeToAccount: true },
        USER_ID,
      ),
    ).rejects.toThrow(/customer on record/);
  });

  it("should bill account sales and orders on one invoice, once", async () => {
    const buyer = await newCustomer("Mixed Buyer");
    const sale = await charge(buyer.customerId, 1);
    const order = await OrderService.create(
      {
        customerId: buyer.customerId,
        status: OrderStatus.DELIVERED,
        paymentStatus: PaymentStatus.UNPAID,
        items: [{ productId: 1, quantity: 1, discount: 0 }],
      },
      USER_ID,
    );
    expect(
      (await RetailSaleService.getUnbilled(buyer.customerId)).map((s) => s.saleId),
    ).toEqual([sale.saleId]);

    const created = await invoice(buyer.customerId, [sale.saleId], [order.orderId]);

    expect(created.amount).toBe(order.totalAmount + 250);
    expect(await RetailSaleService.getUnbilled(buyer.customerId)).toEqual([]);
    const found = await InvoiceService.get(created.invoiceId);
    expect(found?.invoiceDetails?.find((d) => d.retailSaleId)?.retailSale?.saleId).toBe(
      sale.saleId,
    );

    await expect(invoice(buyer.customerId, [sale.saleId])).rejects.toThrow(
      /already on an invoice/,
    );
  });

  it("should refuse paid, voided, or another customer's sales", async () => {
    const buyer = await newCustomer("Refused Buyer");
    const other = await newCustomer("Other Buyer");
    const paid = await RetailSaleService.create(
      {
        customerId: buyer.customerId,
        items: [{ productId, quantity: 1 }],
        paymentMethod: PaymentMethod.CASH,
      },
      USER_ID,
    );
    const voided = await charge(buyer.customerId);
    await RetailSaleService.voidSale(voided.saleId, { reason: "Entered twice" }, USER_ID);
    const theirs = await charge(other.customerId);

    await expect(invoice(buyer.customerId, [paid.saleId])).rejects.toThrow(/already paid/);
    await expect(invoice(buyer.customerId, [voided.saleId])).rejects.toThrow(/Voided/);
    await expect(invoice(buyer.customerId, [theirs.saleId])).rejects.toThrow(/No valid orders or retail sales/);
  });

  it("should mark the sale paid with the invoice, and unpaid again when the payment is reversed", async () => {
    const buyer = await newCustomer("Paying Buyer");
    const sale = await charge(buyer.customerId, 2);
    const created = await invoice(buyer.customerId, [sale.saleId]);

    await payInFull(created.invoiceId, 500);
    expect(await saleStatus(sale.saleId)).toBe(PaymentStatus.PAID);
    // Its payment is on the invoice, not the sale.
    expect((await RetailSaleService.get(sale.saleId))!.paymentMethod).toBeNull();

    const [payment] = await InvoiceService.getPayments(created.invoiceId);
    await InvoiceService.reversePayment(payment.id, { reason: "Wrong invoice" }, USER_ID);
    expect(await saleStatus(sale.saleId)).toBe(PaymentStatus.UNPAID);
  });

  it("should refuse voiding a sale on an invoice, and free it when the invoice is voided", async () => {
    const buyer = await newCustomer("Voiding Buyer");
    const sale = await charge(buyer.customerId);
    const created = await invoice(buyer.customerId, [sale.saleId]);

    await expect(
      RetailSaleService.voidSale(sale.saleId, { reason: "Returned" }, USER_ID),
    ).rejects.toThrow(/on invoice/);

    await InvoiceService.voidInvoice(created.invoiceId, { reason: "Wrong customer" }, USER_ID);
    expect(
      (await RetailSaleService.getUnbilled(buyer.customerId)).map((s) => s.saleId),
    ).toEqual([sale.saleId]);
    await RetailSaleService.voidSale(sale.saleId, { reason: "Returned" }, USER_ID);
  });

  it("should count unbilled account sales as owed, and not as collected", async () => {
    const buyer = await newCustomer("Owing Buyer");
    const before = await DashboardService.getReceivables(new Date());
    const collectedBefore = (await FinanceReportService.getSales(parseDateRange({})))
      .collectionTotal.fromRetail;

    await charge(buyer.customerId, 3);

    const after = await DashboardService.getReceivables(new Date());
    expect(after.unbilled.amount).toBe(before.unbilled.amount + 750);
    expect(after.unbilled.count).toBe(before.unbilled.count + 1);

    const aging = await FinanceReportService.getReceivablesAging(new Date());
    const row = aging.rows.find((r) => r.customerId === buyer.customerId);
    expect(row?.total).toBe(750);
    expect(row?.unbilledOrders).toBe(1);

    const collectedAfter = (await FinanceReportService.getSales(parseDateRange({})))
      .collectionTotal.fromRetail;
    expect(collectedAfter).toBe(collectedBefore);
  });

  it("should leave an account sale out of the dashboard's cash collected until its invoice is paid", async () => {
    const buyer = await newCustomer("Till Buyer");
    const collected = () =>
      DashboardService.getCashCollected(new Date(0), new Date(Date.now() + WEEK));
    const before = await collected();

    const sale = (await charge(buyer.customerId, 2))!;
    const afterSale = await collected();
    expect(afterSale.total).toBe(before.total);
    expect(afterSale.paymentCount).toBe(before.paymentCount);
    expect(afterSale.byMethod.NOT_RECORDED).toBe(before.byMethod.NOT_RECORDED);

    const bill = (await invoice(buyer.customerId, [sale.saleId]))!;
    await payInFull(bill.invoiceId, 500);
    const afterPayment = await collected();
    expect(afterPayment.total).toBe(before.total + 500);
    expect(afterPayment.paymentCount).toBe(before.paymentCount + 1);
    expect(afterPayment.byMethod.GCASH).toBe((before.byMethod.GCASH ?? 0) + 500);
  });

  it("should count a customer's unpaid account sales in the sales summary until paid", async () => {
    const buyer = await newCustomer("Summary Buyer");
    const unpaid = async () =>
      (await RetailSaleService.getAll({ query: { customerId: buyer.customerId } }))
        .summary.unpaid;

    const sale = (await charge(buyer.customerId))!;
    await charge(buyer.customerId);
    expect(await unpaid()).toBe(2);

    const bill = (await invoice(buyer.customerId, [sale.saleId]))!;
    expect(await unpaid()).toBe(2);
    await payInFull(bill.invoiceId, 250);
    expect(await unpaid()).toBe(1);
  });

  it("should keep a customer with an unpaid sale from being deleted or set inactive", async () => {
    const buyer = await newCustomer("Blocked Buyer");
    await charge(buyer.customerId);

    await expect(CustomerService.delete(buyer.customerId)).rejects.toThrow(
      /unpaid retail sale/,
    );
    await expect(
      CustomerService.update(buyer.customerId, { status: CustomerStatus.INACTIVE }),
    ).rejects.toThrow(/unpaid retail sale/);
  });
});
