import { LedgerAccountType } from "@/lib/definitions";
import { sequelize } from "../db/database";
import { Customer } from "./Customer";
import { CustomerEquipmentBalance } from "./CustomerEquipmentBalance";
import { CustomerSpecialPricing } from "./CustomerSpecialPricing";
import { EquipmentLedgerEntry } from "./EquipmentLedgerEntry";
import { Invoice } from "./Invoice";
import { InvoiceDetail } from "./InvoiceDetail";
import { InvoicePayment } from "./InvoicePayment";
import { Order } from "./Order";
import { OrderDetail } from "./OrderDetail";
import { OrderPayment } from "./OrderPayment";
import { ProductInventory } from "./ProductInventory";
import { RetailProduct } from "./RetailProduct";
import { RetailSale } from "./RetailSale";
import { RetailSaleItem } from "./RetailSaleItem";
import { RetailStockEntry } from "./RetailStockEntry";
import { Rider } from "./Rider";
import { User } from "./User";

// In dev, hot reload can re-run this file while some model modules stay cached
// with the associations and hooks from the previous run. Start from a clean
// slate so re-running is safe; on a first load this is a no-op.
const LEDGER_HOOK_NAME = "equipmentLedgerTotals";
const RETAIL_STOCK_HOOK_NAME = "retailStockOnHand";
for (const model of [
  Customer,
  CustomerEquipmentBalance,
  CustomerSpecialPricing,
  EquipmentLedgerEntry,
  Invoice,
  InvoiceDetail,
  InvoicePayment,
  Order,
  OrderDetail,
  OrderPayment,
  ProductInventory,
  RetailProduct,
  RetailSale,
  RetailSaleItem,
  RetailStockEntry,
  Rider,
  User,
]) {
  (model as unknown as { associations: object }).associations = {};
}
EquipmentLedgerEntry.removeHook("afterCreate", LEDGER_HOOK_NAME);
RetailStockEntry.removeHook("afterCreate", RETAIL_STOCK_HOOK_NAME);

Customer.hasMany(CustomerEquipmentBalance, {
  foreignKey: "customerId",
  as: "equipmentBalances",
});
CustomerEquipmentBalance.belongsTo(Customer, {
  foreignKey: "customerId",
  as: "customer",
});

Customer.hasMany(EquipmentLedgerEntry, {
  foreignKey: "fromAccountId",
  as: "outgoingLedgerEntries",
});
Customer.hasMany(EquipmentLedgerEntry, {
  foreignKey: "toAccountId",
  as: "incomingLedgerEntries",
});
EquipmentLedgerEntry.belongsTo(Customer, {
  foreignKey: "toAccountId",
  as: "customer",
});

EquipmentLedgerEntry.belongsTo(ProductInventory, {
  foreignKey: "productId",
  as: "product",
});

EquipmentLedgerEntry.belongsTo(User, {
  foreignKey: "loggedBy",
  as: "user",
});

ProductInventory.hasMany(CustomerEquipmentBalance, {
  foreignKey: "productId",
});
CustomerEquipmentBalance.belongsTo(ProductInventory, {
  foreignKey: "productId",
  as: "product",
});

Customer.hasMany(Order, { foreignKey: "customerId", as: "orders" });
Order.belongsTo(Customer, { foreignKey: "customerId", as: "customer" });

Order.hasMany(OrderDetail, { foreignKey: "orderId", as: "orderDetails" });
OrderDetail.belongsTo(Order, { foreignKey: "orderId", as: "order" });

Order.belongsTo(User, { foreignKey: "createdBy", as: "user" });
Order.belongsTo(User, { foreignKey: "deliveredBy", as: "deliveredByUser" });
Order.belongsTo(User, { foreignKey: "voidedBy", as: "voidedByUser" });
Order.belongsTo(Rider, { foreignKey: "riderId", as: "rider" });
Order.hasMany(OrderPayment, { foreignKey: "orderId", as: "orderPayments" });
OrderPayment.belongsTo(Order, { foreignKey: "orderId", as: "order" });
OrderPayment.belongsTo(User, { foreignKey: "loggedBy", as: "user" });
OrderPayment.belongsTo(User, { foreignKey: "reversedBy", as: "reversedByUser" });
User.hasMany(Order, { foreignKey: "createdBy", as: "orders" });

Customer.hasMany(Invoice, { foreignKey: "customerId", as: "invoices" });
Invoice.belongsTo(Customer, { foreignKey: "customerId", as: "customer" });

Invoice.hasMany(InvoiceDetail, {
  foreignKey: "invoiceId",
  as: "invoiceDetails",
});
InvoiceDetail.belongsTo(Invoice, { foreignKey: "invoiceId", as: "invoice" });
InvoiceDetail.belongsTo(Order, { foreignKey: "orderId", as: "order" });
InvoiceDetail.belongsTo(RetailSale, {
  foreignKey: "retailSaleId",
  as: "retailSale",
});

Invoice.hasMany(InvoicePayment, {
  foreignKey: "invoiceId",
  as: "invoicePayments",
});
InvoicePayment.belongsTo(Invoice, { foreignKey: "invoiceId", as: "invoice" });

InvoicePayment.belongsTo(User, { foreignKey: "loggedBy", as: "user" });
InvoicePayment.belongsTo(User, {
  foreignKey: "reversedBy",
  as: "reversedByUser",
});
User.hasMany(InvoicePayment, { foreignKey: "loggedBy", as: "invoicePayments" });

Invoice.belongsTo(User, { foreignKey: "loggedBy", as: "user" });
Invoice.belongsTo(User, { foreignKey: "voidedBy", as: "voidedByUser" });
User.hasMany(Invoice, { foreignKey: "loggedBy", as: "invoices" });

ProductInventory.hasMany(OrderDetail, {
  foreignKey: "productId",
  as: "orderDetails",
});
OrderDetail.belongsTo(ProductInventory, {
  foreignKey: "productId",
  as: "product",
});

Customer.hasMany(CustomerSpecialPricing, {
  foreignKey: "customerId",
  as: "specialPricings",
});
CustomerSpecialPricing.belongsTo(Customer, {
  foreignKey: "customerId",
  as: "customer",
});

ProductInventory.hasMany(CustomerSpecialPricing, { foreignKey: "productId" });
CustomerSpecialPricing.belongsTo(ProductInventory, {
  foreignKey: "productId",
  as: "product",
});

ProductInventory.hasMany(EquipmentLedgerEntry, { foreignKey: "productId" });

// Pattern 1 Unified Double-Entry Equipment Ledger Hook
EquipmentLedgerEntry.afterCreate(LEDGER_HOOK_NAME, async (entry, options) => {
  const transaction = options.transaction;
  const {
    productId,
    fromAccountType,
    fromAccountId,
    toAccountType,
    toAccountId,
    quantity,
  } = entry;

  // 1. Update Customer Equipment Balance (Regular Owed)
  if (toAccountType === LedgerAccountType.CUSTOMER && toAccountId) {
    const balance = await CustomerEquipmentBalance.findOne({
      where: { customerId: toAccountId, productId },
      transaction,
    });
    if (balance) {
      await balance.increment("quantityOwed", { by: quantity, transaction });
    } else {
      await CustomerEquipmentBalance.create(
        {
          customerId: toAccountId,
          productId,
          quantityOwed: quantity,
          quantityTemporaryOwed: 0,
        },
        { transaction },
      );
    }
  }
  if (fromAccountType === LedgerAccountType.CUSTOMER && fromAccountId) {
    const balance = await CustomerEquipmentBalance.findOne({
      where: { customerId: fromAccountId, productId },
      transaction,
    });
    if (balance) {
      await balance.decrement("quantityOwed", { by: quantity, transaction });
    }
  }

  // 2. Update Customer Equipment Balance (Temporary Owed)
  if (toAccountType === LedgerAccountType.CUSTOMER_TEMP && toAccountId) {
    const balance = await CustomerEquipmentBalance.findOne({
      where: { customerId: toAccountId, productId },
      transaction,
    });
    if (balance) {
      await balance.increment("quantityTemporaryOwed", {
        by: quantity,
        transaction,
      });
    } else {
      await CustomerEquipmentBalance.create(
        {
          customerId: toAccountId,
          productId,
          quantityOwed: 0,
          quantityTemporaryOwed: quantity,
        },
        { transaction },
      );
    }
  }
  if (fromAccountType === LedgerAccountType.CUSTOMER_TEMP && fromAccountId) {
    const balance = await CustomerEquipmentBalance.findOne({
      where: { customerId: fromAccountId, productId },
      transaction,
    });
    if (balance) {
      await balance.decrement("quantityTemporaryOwed", {
        by: quantity,
        transaction,
      });
    }
  }

  // 3. Update Product Station Stock
  if (toAccountType === LedgerAccountType.STATION) {
    await ProductInventory.increment("stockInStation", {
      by: quantity,
      where: { productId },
      transaction,
    });
  }
  if (fromAccountType === LedgerAccountType.STATION) {
    await ProductInventory.decrement("stockInStation", {
      by: quantity,
      where: { productId },
      transaction,
    });
  }

  // 4. Update Product Stock With Customers
  if (
    toAccountType === LedgerAccountType.CUSTOMER ||
    toAccountType === LedgerAccountType.CUSTOMER_TEMP
  ) {
    await ProductInventory.increment("stockWithCustomers", {
      by: quantity,
      where: { productId },
      transaction,
    });
  }
  if (
    fromAccountType === LedgerAccountType.CUSTOMER ||
    fromAccountType === LedgerAccountType.CUSTOMER_TEMP
  ) {
    await ProductInventory.decrement("stockWithCustomers", {
      by: quantity,
      where: { productId },
      transaction,
    });
  }

  // 5. Update Scrap Stock (Damaged / Lost)
  if (toAccountType === LedgerAccountType.SCRAP_DAMAGED) {
    await ProductInventory.increment("stockDamaged", {
      by: quantity,
      where: { productId },
      transaction,
    });
  }
  if (toAccountType === LedgerAccountType.SCRAP_LOST) {
    await ProductInventory.increment("stockLost", {
      by: quantity,
      where: { productId },
      transaction,
    });
  }
});

// Retail: brand-new items sold over the counter, apart from refill orders.
Customer.hasMany(RetailSale, { foreignKey: "customerId", as: "retailSales" });
RetailSale.belongsTo(Customer, { foreignKey: "customerId", as: "customer" });
RetailSale.belongsTo(User, { foreignKey: "soldBy", as: "soldByUser" });
RetailSale.belongsTo(User, { foreignKey: "voidedBy", as: "voidedByUser" });

RetailSale.hasMany(RetailSaleItem, { foreignKey: "saleId", as: "items" });
RetailSaleItem.belongsTo(RetailSale, { foreignKey: "saleId", as: "sale" });
RetailSaleItem.belongsTo(RetailProduct, {
  foreignKey: "productId",
  as: "product",
});

RetailProduct.hasMany(RetailStockEntry, {
  foreignKey: "productId",
  as: "stockEntries",
});
RetailStockEntry.belongsTo(RetailProduct, {
  foreignKey: "productId",
  as: "product",
});
RetailStockEntry.belongsTo(User, { foreignKey: "loggedBy", as: "user" });
RetailStockEntry.belongsTo(RetailSale, { foreignKey: "saleId", as: "sale" });

// A retail product's stock changes only through its entries, so the stored
// count always adds up to them.
RetailStockEntry.afterCreate(
  RETAIL_STOCK_HOOK_NAME,
  async (entry, options) => {
    await RetailProduct.increment("stockOnHand", {
      by: entry.quantityChange,
      where: { productId: entry.productId },
      transaction: options.transaction,
    });
  },
);

export {
  Customer,
  CustomerEquipmentBalance,
  CustomerSpecialPricing,
  EquipmentLedgerEntry,
  Invoice,
  InvoiceDetail,
  InvoicePayment,
  Order,
  OrderDetail,
  OrderPayment,
  ProductInventory,
  RetailProduct,
  RetailSale,
  RetailSaleItem,
  RetailStockEntry,
  Rider,
  sequelize,
  User,
};
