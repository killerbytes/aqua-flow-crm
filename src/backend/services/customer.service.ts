import { toPlain } from "../models/plain";
import {
  CustomerStatus,
  InvoiceStatus,
  OrderStatus,
  PAGINATION,
  PaymentStatus,
} from "@/lib/definitions";
import { toPagination } from "@/lib/pagination";
import {
  Attributes,
  Includeable,
  Op,
  OrderItem,
  Transaction,
  WhereAttributeHash,
} from "sequelize";
import { sequelize } from "../db/database";
import {
  Customer,
  CustomerEquipmentBalance,
  CustomerSpecialPricing,
  Invoice,
  Order,
  ProductInventory,
  RetailSale,
} from "../models";
import {
  CustomerSchema,
  SpecialPricingFormData,
  SpecialPricingSchema,
} from "../schemas/zodSchemas";
import { countContainersOut, countLabel } from "./deleteBlockers";
import { handleServiceError } from "./errorHandler";

export const WALK_IN_CUSTOMER_NAME = "Walk-In / Counter Sales";

/** The walk-in account is found by its name, so no other customer may have it. */
const rejectWalkInName = (name?: string) => {
  if (name === WALK_IN_CUSTOMER_NAME) {
    throw new Error("This name is reserved for the walk-in sales account");
  }
};

/** A customer's container balances and special prices, with product names. */
const CUSTOMER_DETAIL_INCLUDES = [
  {
    model: CustomerEquipmentBalance,
    include: [{ model: ProductInventory, as: "product" }],
    as: "equipmentBalances",
  },
  {
    model: CustomerSpecialPricing,
    include: [{ model: ProductInventory, as: "product" }],
    as: "specialPricings",
  },
];

/** Case-insensitive search. SQLite's LIKE already ignores case; PostgreSQL's doesn't. */
const containsText = (term: string) =>
  sequelize.getDialect() === "postgres"
    ? { [Op.iLike]: `%${term}%` }
    : { [Op.like]: `%${term}%` };

export interface CustomerQueryParams {
  limit?: number;
  page?: number;
  sort?: string;
  order?: string;
  query?: {
    withSpecialPricing?: boolean;
    withBalance?: boolean;
    withTemporaryBalanceOnly?: boolean;
    selectedBarangays?: string[];
    term?: string;
  };
}

export class CustomerService {
  static async getAll(params: CustomerQueryParams = {}) {
    const {
      limit = PAGINATION.PAGE_SIZE,
      page = PAGINATION.PAGE,
      sort,
      order: sortOrder = "ASC",
      query = {
        withSpecialPricing: false,
        withBalance: false,
        withTemporaryBalanceOnly: false,
        selectedBarangays: [],
        term: "",
      },
    } = params;
    const {
      withSpecialPricing = false,
      withBalance = false,
      withTemporaryBalanceOnly = false,
      selectedBarangays,
      term,
    } = query || {};

    const where: WhereAttributeHash<Attributes<Customer>> = {};
    if (selectedBarangays && selectedBarangays.length > 0) {
      where.barangayId = { [Op.in]: selectedBarangays };
    }
    if (term) where.searchText = containsText(term);

    const equipmentBalanceWhere = withTemporaryBalanceOnly
      ? { quantityTemporaryOwed: { [Op.gt]: 0 } }
      : undefined;

    const include: Includeable[] = [
      {
        model: CustomerEquipmentBalance,
        required: Boolean(withTemporaryBalanceOnly || withBalance),
        where: equipmentBalanceWhere,
        include: [{ model: ProductInventory, as: "product" }],
        as: "equipmentBalances",
      },
      {
        model: CustomerSpecialPricing,
        required: Boolean(withSpecialPricing),
        include: [{ model: ProductInventory, as: "product" }],
        as: "specialPricings",
      },
    ];

    const offset = (page - 1) * limit;

    const orderByMap: Record<string, string> = {
      customerId: "customerId",
      name: "name",
      barangay: "barangayId",
      status: "status",
    };

    const orderByField =
      sort && orderByMap[sort] ? orderByMap[sort] : "customerId";
    const orderBy: OrderItem = [orderByField, sortOrder];

    const { rows, count } = await Customer.findAndCountAll({
      where,
      limit,
      offset,
      include,
      order: [orderBy],
      distinct: true,
    });

    return {
      rows: rows.map((r) => toPlain(r)),
      pagination: toPagination(count, limit, page),
    };
  }

  static async get(id: number | string) {
    const customer = await Customer.findByPk(Number(id), {
      include: CUSTOMER_DETAIL_INCLUDES,
    });

    return customer ? toPlain(customer) : undefined;
  }

  static async create(input: unknown) {
    const validatedData = CustomerSchema.parse(input);
    rejectWalkInName(validatedData.name);

    try {
      const customer = await Customer.create(validatedData);
      return toPlain(customer);
    } catch (error) {
      handleServiceError(error);
    }
  }

  /**
   * Edits a customer. Setting one inactive is refused while they hold any
   * equipment, regular or temporary, so nothing out goes untracked: inactive
   * customers drop out of the reports that chase equipment. The walk-in account
   * is found by its name, so it can't be renamed, and it always stays active.
   */
  static async update(id: number | string, input: unknown) {
    const validatedData = CustomerSchema.partial().parse(input);

    return await sequelize.transaction(async (t) => {
      // Locked, as equipment logging locks it, so nothing can be issued
      // between the count below and the save.
      const customer = await Customer.findByPk(Number(id), {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!customer) throw new Error("Customer not found");

      const deactivating =
        validatedData.status === CustomerStatus.INACTIVE &&
        customer.status !== CustomerStatus.INACTIVE;
      const renaming =
        validatedData.name !== undefined &&
        validatedData.name !== customer.name;
      if (
        customer.name === WALK_IN_CUSTOMER_NAME &&
        (renaming || deactivating)
      ) {
        throw new Error(
          "The walk-in sales account can't be renamed or set to inactive",
        );
      }
      if (renaming) rejectWalkInName(validatedData.name);
      if (deactivating) {
        const containersOut = await countContainersOut(
          { customerId: customer.customerId },
          t,
        );
        if (containersOut > 0) {
          throw new Error(
            `Can't set this customer to inactive: ${countLabel(containersOut, "container")} still out`,
          );
        }
        const unpaidSales = await countUnpaidRetailSales(customer.customerId, t);
        if (unpaidSales > 0) {
          throw new Error(
            `Can't set this customer to inactive: ${countLabel(unpaidSales, "unpaid retail sale")}`,
          );
        }
      }

      try {
        await customer.update(validatedData, { transaction: t });
        return toPlain(customer);
      } catch (error) {
        handleServiceError(error);
      }
    });
  }

  /**
   * Soft-deletes a customer with no business in progress. Their settled orders
   * and invoices stay on record and keep showing their name.
   */
  static async delete(id: number | string) {
    return await sequelize.transaction(async (t) => {
      const customer = await Customer.findByPk(Number(id), {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!customer) throw new Error("Customer not found");

      if (customer.name === WALK_IN_CUSTOMER_NAME) {
        throw new Error("The walk-in sales account can't be deleted");
      }

      const blockers = await getDeleteBlockers(customer.customerId, t);
      if (blockers.length > 0) {
        throw new Error(`Can't delete this customer: ${blockers.join(", ")}`);
      }

      await customer.destroy({ transaction: t });
      return true;
    });
  }

  static async lookup(term: string, isActiveOnly: boolean = false) {
    const where: WhereAttributeHash<Attributes<Customer>> = {
      searchText: containsText(term),
    };
    if (isActiveOnly) {
      where.status = CustomerStatus.ACTIVE;
    }
    const customers = await Customer.findAll({
      where,
      limit: 10,
      include: CUSTOMER_DETAIL_INCLUDES,
    });
    return customers.map((c) => toPlain(c));
  }

  static async getCustomerBalances(customerId: number | string) {
    const balances = await CustomerEquipmentBalance.findAll({
      where: { customerId: Number(customerId) },
      include: [{ model: ProductInventory, as: "product" }],
    });
    return balances.map((b) => toPlain(b));
  }

  static async setSpecialPricing(input: SpecialPricingFormData) {
    const validatedData = SpecialPricingSchema.parse(input);
    const customer = await Customer.findByPk(Number(validatedData.customerId));
    if (!customer) throw new Error("Customer not found");
    const product = await ProductInventory.findByPk(
      Number(validatedData.productId),
    );
    if (!product) throw new Error("Product not found");

    try {
      const [pricing, created] = await CustomerSpecialPricing.findOrCreate({
        where: {
          customerId: Number(validatedData.customerId),
          productId: Number(validatedData.productId),
        },
        defaults: validatedData,
      });
      if (!created) {
        await pricing.update(validatedData);
      }
      return toPlain(pricing);
    } catch (error) {
      handleServiceError(error);
    }
  }

  /**
   * Removes a customer's special discount for good, so one can be set for the
   * same product again later. Orders already priced keep their own discount.
   */
  static async deleteSpecialPricing(pricingId: number | string) {
    const pricing = await CustomerSpecialPricing.findByPk(Number(pricingId));
    if (!pricing) throw new Error("Special discount not found");

    await pricing.destroy({ force: true });
    return { pricingId: pricing.pricingId, customerId: pricing.customerId };
  }

  static async getOrCreateWalkIn() {
    let customer = await Customer.findOne({
      where: { name: WALK_IN_CUSTOMER_NAME },
    });

    if (!customer) {
      customer = await Customer.create({
        name: WALK_IN_CUSTOMER_NAME,
        address: "Over the counter",
        phone: "",
        status: CustomerStatus.ACTIVE,
        notes: "Default system account for daily counter / walk-in sales",
      });
    }

    return toPlain(customer);
  }
}

const getDeleteBlockers = async (customerId: number, transaction: Transaction) => {
  const blockers: string[] = [];

  const activeOrders = await Order.count({
    where: {
      customerId,
      status: { [Op.ne]: OrderStatus.CANCELLED },
      [Op.or]: [
        { paymentStatus: { [Op.ne]: PaymentStatus.PAID } },
        { status: [OrderStatus.PENDING, OrderStatus.OUT_FOR_DELIVERY] },
      ],
    },
    transaction,
  });
  if (activeOrders > 0) {
    blockers.push(countLabel(activeOrders, "unpaid or undelivered order"));
  }

  const openInvoices = await Invoice.count({
    where: {
      customerId,
      status: [InvoiceStatus.UNPAID, InvoiceStatus.PARTIAL],
    },
    transaction,
  });
  if (openInvoices > 0) {
    blockers.push(countLabel(openInvoices, "open invoice"));
  }

  const containersOut = await countContainersOut({ customerId }, transaction);
  if (containersOut > 0) {
    blockers.push(countLabel(containersOut, "container") + " still out");
  }

  const unpaidSales = await countUnpaidRetailSales(customerId, transaction);
  if (unpaidSales > 0) {
    blockers.push(countLabel(unpaidSales, "unpaid retail sale"));
  }

  return blockers;
};

/** Account retail sales still owed, invoiced or not. */
const countUnpaidRetailSales = (customerId: number, transaction: Transaction) =>
  RetailSale.count({
    where: { customerId, paymentStatus: PaymentStatus.UNPAID, voidedAt: null },
    transaction,
  });
