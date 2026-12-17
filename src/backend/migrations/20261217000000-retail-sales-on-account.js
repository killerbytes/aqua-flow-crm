"use strict";

const RETAIL_INDEX = "idx_invoice_details_retail_sale_id";
const ONE_TARGET = "chk_invoice_details_one_target";

/**
 * Retail sales charged to a customer's account: a sale can be recorded unpaid
 * and later put on an invoice, so an invoice line points at either an order or
 * a retail sale. Every change only loosens what the previous version writes
 * (new columns with a default or null, NOT NULL dropped), so it is safe to
 * apply while that version is still serving.
 *
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const postgres = queryInterface.sequelize.getDialect() === "postgres";

    await queryInterface.sequelize.transaction(async (transaction) => {
      // Sales so far were all paid when recorded.
      await queryInterface.addColumn(
        "retail_sales",
        "payment_status",
        { type: Sequelize.STRING, allowNull: false, defaultValue: "PAID" },
        { transaction },
      );
      await queryInterface.addColumn(
        "invoice_details",
        "retail_sale_id",
        {
          type: Sequelize.INTEGER,
          allowNull: true,
          // SQLite keeps this column after its rollback is skipped, and a
          // reference there would break rebuilding the table once retail_sales
          // is dropped.
          ...(postgres
            ? { references: { model: "retail_sales", key: "sale_id" } }
            : {}),
        },
        { transaction },
      );
      // A retail sale can be on one active invoice, like an order.
      await queryInterface.addIndex("invoice_details", ["retail_sale_id"], {
        name: RETAIL_INDEX,
        unique: true,
        where: { voided_at: null },
        transaction,
      });

      // SQLite can't alter a column without rebuilding the table, which drops
      // its indexes. Tests build their schema from the models.
      if (!postgres) return;

      // An unpaid sale has no method until its invoice is paid.
      await queryInterface.sequelize.query(
        `ALTER TABLE retail_sales ALTER COLUMN payment_method DROP NOT NULL`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE invoice_details ALTER COLUMN order_id DROP NOT NULL`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE invoice_details ADD CONSTRAINT ${ONE_TARGET}
         CHECK ((order_id IS NULL) <> (retail_sale_id IS NULL))`,
        { transaction },
      );
    });
  },

  // Fails while any invoice holds a retail sale or any retail sale has no
  // payment method, because the older schema can't represent either.
  async down(queryInterface) {
    // Removing a column in SQLite rebuilds the table and drops its indexes, which
    // earlier rollbacks need. Tests drop the whole tables anyway.
    if (queryInterface.sequelize.getDialect() !== "postgres") return;

    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `ALTER TABLE invoice_details DROP CONSTRAINT ${ONE_TARGET}`,
        { transaction },
      );
      await queryInterface.removeIndex("invoice_details", RETAIL_INDEX, { transaction });
      await queryInterface.removeColumn("invoice_details", "retail_sale_id", { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE invoice_details ALTER COLUMN order_id SET NOT NULL`,
        { transaction },
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE retail_sales ALTER COLUMN payment_method SET NOT NULL`,
        { transaction },
      );
      await queryInterface.removeColumn("retail_sales", "payment_status", { transaction });
    });
  },
};
