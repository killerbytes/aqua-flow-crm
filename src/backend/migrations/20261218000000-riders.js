"use strict";

/**
 * Delivery riders: people staff assign to an order, who don't use the app. Adds
 * the riders table and a nullable orders.rider_id, which the previous version
 * never writes, so it is safe to apply while that version is still serving.
 *
 * The Delivery role is gone, so any user who still has it is deactivated.
 * Rolling back does not reactivate them.
 *
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const postgres = queryInterface.sequelize.getDialect() === "postgres";

    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        "riders",
        {
          riderId: {
            type: Sequelize.INTEGER,
            autoIncrement: true,
            primaryKey: true,
            field: "rider_id",
          },
          name: { type: Sequelize.STRING, allowNull: false },
          phone: { type: Sequelize.STRING, allowNull: true },
          isActive: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
            field: "is_active",
          },
          createdAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
            field: "created_at",
          },
          updatedAt: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
            field: "updated_at",
          },
        },
        { transaction },
      );

      // Set when the order goes out or is delivered; cleared back at pending.
      await queryInterface.addColumn(
        "orders",
        "rider_id",
        {
          type: Sequelize.INTEGER,
          allowNull: true,
          // SQLite keeps this column after its rollback is skipped, and a
          // reference there would break rebuilding the table once riders is
          // dropped.
          ...(postgres
            ? { references: { model: "riders", key: "rider_id" } }
            : {}),
        },
        { transaction },
      );

      await queryInterface.sequelize.query(
        `UPDATE users SET is_active = false WHERE role = 'DELIVERY'`,
        { transaction },
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      // Removing a column in SQLite rebuilds the table and drops its indexes,
      // which earlier rollbacks need. Tests drop the whole tables anyway.
      if (queryInterface.sequelize.getDialect() === "postgres") {
        await queryInterface.removeColumn("orders", "rider_id", { transaction });
      }
      await queryInterface.dropTable("riders", { transaction });
    });
  },
};
