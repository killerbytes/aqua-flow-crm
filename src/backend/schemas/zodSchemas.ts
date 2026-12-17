import {
  CustomerStatus,
  EquipmentActionType,
  InventoryAdjustmentType,
  InvoiceStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RetailStockEntryType,
  UserRole,
} from "@/lib/definitions";
import { z } from "zod";

export const CustomerSchema = z.object({
  name: z.string().min(2, "Customer name must be at least 2 characters"),
  address: z.string().min(5, "Address must be at least 5 characters"),
  phone: z
    .string()
    .min(11, "Mobile number must be 11 digits")
    .regex(/^(?:\+63|0)\s?9\d{2}[\s-]?\d{3}[\s-]?\d{4}$/, {
      message: "Invalid mobile number",
    })
    .or(z.literal(""))
    .or(z.null())
    .or(z.undefined()),
  notes: z.string().optional(),
  barangayId: z.string().optional(),
  status: z.nativeEnum(CustomerStatus).optional(),
});

export const SpecialPricingSchema = z.object({
  customerId: z.number().int().positive(),
  productId: z.number().int().positive("Product is required"),
  discountAmount: z.coerce.number<number>().positive("Discount amount is required"),
});

export const ProductInventorySchema = z.object({
  name: z.string().min(2, "Product name required"),
  unitPrice: z.coerce.number<number>().nonnegative(),
  stockInStation: z.coerce.number<number>().optional(),
  stockWithCustomers: z.coerce.number<number>().optional(),
  stockDamaged: z.coerce.number<number>().optional(),
  stockLost: z.coerce.number<number>().optional(),
  isLendOnly: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  lowStockThreshold: z
    .number()
    .int("Use a whole number")
    .min(0, "Can't be negative")
    .nullable()
    .optional(),
});

/** What a product's own form may change. Stock moves only through the ledger. */
export const ProductDetailsSchema = ProductInventorySchema.omit({
  stockInStation: true,
  stockWithCustomers: true,
  stockDamaged: true,
  stockLost: true,
});

export const EquipmentLogSchema = z.object({
  customerId: z.number().int().positive(),
  productId: z.number().int().positive("Equipment / Product is required"),
  actionType: z.nativeEnum(EquipmentActionType),
  quantity: z.number().int().positive("Quantity must be greater than 0"),
  notes: z.string().optional(),
});

export const OrderItemsSchema = z
  .array(
    z.object({
      productId: z.number().int().positive("Product is required"),
      quantity: z.number().int().positive(),
      unitPrice: z.number().optional(),
      discount: z.number().min(0).optional().default(0),
    }),
  )
  .min(1, "At least one item is required");

export const OrderSchema = z.object({
  customerId: z.number().int().positive("Customer is required"),
  status: z.nativeEnum(OrderStatus),
  paymentStatus: z.nativeEnum(PaymentStatus),
  createdAt: z.union([z.date(), z.string()]).optional(),
  items: OrderItemsSchema,
  /** A flat fee on the whole order, set by staff. Zero or missing means none. */
  surcharge: z
    .number("Surcharge must be a number")
    .min(0, "Surcharge can't be negative")
    .optional(),
});

/**
 * Walk-in counter sales as the cashier records them: one cash total, not
 * itemized. Several can go on the same day. The date follows the same
 * backdating rules as an order's.
 */
export const WalkInSaleSchema = z.object({
  amount: z
    .number("Enter the total sales")
    .positive("Enter the total sales"),
  createdAt: z.union([z.date(), z.string()]).optional(),
});

/** What staff can change on a pending order: its items, surcharge, and date. */
export const OrderUpdateSchema = OrderSchema.pick({
  items: true,
  surcharge: true,
  createdAt: true,
});

export const PaymentSchema = OrderSchema.omit({
  customerId: true,
  status: true,
  items: true,
  paymentStatus: true,
}).extend({
  paymentMethod: z.nativeEnum(PaymentMethod),
  paymentNotes: z.string().optional(),
});

export const UserSchema = z.object({
  name: z.string().min(2),
  username: z.string().min(2),
  password: z.string().min(4, "Password must be at least 4 characters"),
  role: z.nativeEnum(UserRole),
  isActive: z.boolean().optional(),
});

export const LoginSchema = UserSchema.omit({
  name: true,
  role: true,
  isActive: true,
});

export const UserFormSchema = UserSchema.extend({
  confirmPassword: z.string().min(4, "Password must be at least 4 characters"),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export const UserFormUpdateSchema = UserSchema.omit({
  password: true,
});

export const ChangePasswordSchema = UserSchema.extend({
  confirmPassword: z.string().min(4, "Password must be at least 4 characters"),
})
  .omit({
    name: true,
    username: true,
    role: true,
    isActive: true,
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const AdjustmentSchema = z.object({
  productId: z.number().int().positive("Product is required"),
  adjustmentType: z.nativeEnum(InventoryAdjustmentType),
  quantity: z
    .number()
    .int("Quantity must be a whole number")
    .positive("Quantity must be greater than 0"),
  reason: z.string().optional(),
});

export const InvoiceSchema = z.object({
  customerId: z.number().int().positive("Customer is required"),
  dateIssued: z.union([z.date(), z.string()]).optional(),
  dueDate: z.union([z.date(), z.string()]).optional(),
  paymentDate: z.union([z.date(), z.string()]).optional(),
  status: z.nativeEnum(InvoiceStatus),
  /** Order ids. */
  items: z.array(z.number()),
  retailSaleIds: z.array(z.number()).optional(),
}).refine((invoice) => invoice.items.length + (invoice.retailSaleIds?.length ?? 0) > 0, {
  message: "At least one order or retail sale is required",
  path: ["items"],
});

export const VoidInvoiceSchema = z.object({
  reason: z.string().trim().min(3, "Please give a reason"),
});

export const VoidOrderSchema = z.object({
  reason: z.string().trim().min(3, "Please give a reason"),
});

export const ReversePaymentSchema =z.object({
  reason: z.string().trim().min(3, "Please give a reason"),
});

export const RetailProductSchema = z.object({
  name: z.string().trim().min(2, "Product name required"),
  basePrice: z.coerce
    .number<number>("Price must be a number")
    .min(0, "Price can't be negative"),
  lowStockThreshold: z
    .number()
    .int("Use a whole number")
    .min(0, "Can't be negative")
    .nullable()
    .optional(),
});

/** A delivery rider. An empty phone is stored as null. */
export const RiderSchema = z.object({
  name: z.string().trim().min(2, "Rider name must be at least 2 characters"),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+63|0)\s?9\d{2}[\s-]?\d{3}[\s-]?\d{4}$/, {
      message: "Invalid mobile number",
    })
    .or(z.literal(""))
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
});

/**
 * A retail sale as staff record it. Prices always come from the database, so
 * there is no price field; the discount is the one amount staff set. Without
 * a customer the sale goes on the walk-in account.
 */
export const RetailSaleSchema = z.object({
  customerId: z.number().int().positive().optional(),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive("Product is required"),
        quantity: z
          .number("Quantity must be a number")
          .int("Use a whole number")
          .positive("Quantity must be at least 1"),
      }),
    )
    .min(1, "Add at least one item"),
  discount: z
    .number("Discount must be a number")
    .min(0, "Discount can't be negative")
    .optional(),
  /** Record it unpaid on the customer's account, to be invoiced later. */
  chargeToAccount: z.boolean().optional(),
  paymentMethod: z.nativeEnum(PaymentMethod).optional(),
  paymentNotes: z.string().optional(),
}).refine((sale) => sale.chargeToAccount || sale.paymentMethod, {
  message: "Payment method is required",
  path: ["paymentMethod"],
});

export const RetailStockAdjustmentSchema = z
  .object({
    productId: z.number().int().positive("Product is required"),
    type: z.enum([RetailStockEntryType.RESTOCK, RetailStockEntryType.WRITE_OFF]),
    quantity: z
      .number("Quantity must be a number")
      .int("Quantity must be a whole number")
      .positive("Quantity must be greater than 0"),
    notes: z.string().optional(),
  })
  .refine(
    (data) =>
      data.type !== RetailStockEntryType.WRITE_OFF ||
      (data.notes ?? "").trim().length >= 3,
    { message: "Please give a reason for the write-off", path: ["notes"] },
  );

export const VoidRetailSaleSchema = z.object({
  reason: z.string().trim().min(3, "Please give a reason"),
});

export const InvoicePaymentSchema = z.object({
  invoiceId: z.number().int().positive("Invoice is required"),
  paymentAmount: z.number().positive("Payment amount is required"),
  paymentMethod: z.nativeEnum(PaymentMethod),
  paymentNotes: z.string().optional(),
  paymentDate: z.union([z.date(), z.string()]).optional(),
});

export type AdjustmentFormData = z.infer<typeof AdjustmentSchema>;
export type ProductFormData = z.infer<typeof ProductInventorySchema>;
export type CustomerFormData = z.infer<typeof CustomerSchema>;
export type LoginFormData = z.infer<typeof LoginSchema>;
export type UserFormData = z.infer<typeof UserFormSchema>;
export type UserUpdateFormData = z.infer<typeof UserFormUpdateSchema>;
export type ChangePasswordData = z.infer<typeof ChangePasswordSchema>;
export type EquipmentLogFormData = z.infer<typeof EquipmentLogSchema>;
export type SpecialPricingFormData = z.infer<typeof SpecialPricingSchema>;
export type PaymentFormData = z.infer<typeof PaymentSchema>;
export type OrderFormData = z.infer<typeof OrderSchema>;
export type OrderUpdateFormData = z.infer<typeof OrderUpdateSchema>;
export type WalkInSaleFormData = z.infer<typeof WalkInSaleSchema>;
export type OrderItemsFormData =z.infer<typeof OrderItemsSchema>;
export type InvoiceFormData = z.infer<typeof InvoiceSchema>;
export type InvoicePaymentFormData = z.infer<typeof InvoicePaymentSchema>;
export type VoidInvoiceFormData = z.infer<typeof VoidInvoiceSchema>;
export type VoidOrderFormData = z.infer<typeof VoidOrderSchema>;
export type ReversePaymentFormData =z.infer<typeof ReversePaymentSchema>;
export type RetailProductFormData = z.infer<typeof RetailProductSchema>;
export type RetailSaleFormData = z.infer<typeof RetailSaleSchema>;
export type RetailStockAdjustmentFormData = z.infer<
  typeof RetailStockAdjustmentSchema
>;
export type VoidRetailSaleFormData = z.infer<typeof VoidRetailSaleSchema>;
export type RiderFormData = z.infer<typeof RiderSchema>;
