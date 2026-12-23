import { PaymentMethod, PaymentStatus } from "@/lib/definitions";
import {
  CreationOptional,
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from "sequelize";
import { sequelize } from "../db/database";
import type { Customer } from "./Customer";
import { moneyColumn } from "./moneyColumn";
import { columns } from "./plain";
import type { RetailSaleItem } from "./RetailSaleItem";
import type { User } from "./User";

/**
 * An over-the-counter sale of retail products. Most are paid in full when
 * recorded, so their payment lives on this row. One charged to a customer's
 * account is recorded unpaid, with no payment method, and is paid through an
 * invoice: the invoice sets its payment status, and the method stays on the
 * invoice payment, so it stays null here. Voiding it keeps the row as a record and returns
 * its units to stock, so every sum of retail sales filters on `voidedAt: null`.
 */
export class RetailSale extends Model<
  InferAttributes<RetailSale>,
  InferCreationAttributes<RetailSale>
> {
  declare saleId: CreationOptional<number>;
  declare customerId: number;
  /** The lines at their base prices, before the discount. */
  declare subtotal: number;
  /** A peso amount off the bill, set by staff. At most the subtotal. */
  declare discount: CreationOptional<number>;
  /** What is owed or was paid: the subtotal less the discount. */
  declare totalAmount: number;
  declare paymentStatus: CreationOptional<PaymentStatus>;
  /** Null for an account sale, paid or not: its method is on the invoice payment. */
  declare paymentMethod: PaymentMethod | null;
  declare paymentNotes: string | null;
  declare soldAt: Date;
  declare soldBy: number;
  declare voidedAt: CreationOptional<Date | null>;
  declare voidedBy: CreationOptional<number | null>;
  declare voidReason: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;

  declare customer?: NonAttribute<Customer>;
  declare items?: NonAttribute<RetailSaleItem[]>;
  declare soldByUser?: NonAttribute<User>;
  declare voidedByUser?: NonAttribute<User>;
}

RetailSale.init(
  columns<RetailSale>({
    saleId: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
      field: "sale_id",
    },
    customerId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: "customer_id",
    },
    subtotal: moneyColumn("subtotal", { allowNull: false, field: "subtotal" }),
    discount: moneyColumn("discount", {
      allowNull: false,
      defaultValue: 0,
      field: "discount",
    }),
    totalAmount: moneyColumn("totalAmount", {
      allowNull: false,
      field: "total_amount",
    }),
    paymentStatus: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: PaymentStatus.PAID,
      field: "payment_status",
    },
    paymentMethod: {
      type: DataTypes.STRING,
      allowNull: true,
      field: "payment_method",
    },
    paymentNotes: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "payment_notes",
    },
    soldAt: { type: DataTypes.DATE, allowNull: false, field: "sold_at" },
    soldBy: { type: DataTypes.INTEGER, allowNull: false, field: "sold_by" },
    voidedAt: { type: DataTypes.DATE, allowNull: true, field: "voided_at" },
    voidedBy: { type: DataTypes.INTEGER, allowNull: true, field: "voided_by" },
    voidReason: { type: DataTypes.TEXT, allowNull: true, field: "void_reason" },
  }),
  {
    sequelize,
    modelName: "RetailSale",
    tableName: "retail_sales",
    timestamps: true,
  },
);
