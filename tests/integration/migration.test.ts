import fs from "fs";
import path from "path";
import { DataTypes, Sequelize } from "sequelize";
import { describe, expect, it } from "vitest";
import { sequelize } from "../../src/backend/models";

describe("Integration - Migration Files Integrity & Execution", () => {
  const migrationsDir = path.resolve(process.cwd(), "src", "backend", "migrations");

  it("should successfully execute up and down migrations for all migration files sequentially on an isolated database", async () => {
    const testDb = new Sequelize("sqlite::memory:", {
      logging: false,
      dialectModule: require("sqlite3"),
    });

    const queryInterface = testDb.getQueryInterface();
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".js") || f.endsWith(".ts")).sort();

    // Execute UP migrations sequentially
    for (const file of files) {
      const migrationPath = path.join(migrationsDir, file);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const migration = require(migrationPath);
      await migration.up(queryInterface, Sequelize);
    }

    // Verify all 11 core tables were created
    const tables = (await queryInterface.showAllTables()) as string[];
    expect(tables).toContain("users");
    expect(tables).toContain("customers");
    expect(tables).toContain("product_inventories");
    expect(tables).toContain("customer_equipment_balances");
    expect(tables).toContain("customer_special_pricings");
    expect(tables).toContain("equipment_ledger_entries");
    expect(tables).toContain("orders");
    expect(tables).toContain("order_details");
    expect(tables).toContain("invoices");
    expect(tables).toContain("invoice_details");
    expect(tables).toContain("invoice_payments");
    expect(tables).toContain("order_payments");
    expect(tables).toContain("retail_products");
    expect(tables).toContain("retail_sales");
    expect(tables).toContain("retail_sale_items");
    expect(tables).toContain("retail_stock_entries");
    expect(tables).toContain("riders");

    // Execute DOWN migrations in reverse order (Rollback)
    for (const file of [...files].reverse()) {
      const migrationPath = path.join(migrationsDir, file);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const migration = require(migrationPath);
      await migration.down(queryInterface, Sequelize);
    }

    const tablesAfterRollback = (await queryInterface.showAllTables()) as string[];
    expect(tablesAfterRollback).not.toContain("invoices");
    expect(tablesAfterRollback).not.toContain("users");
    expect(tablesAfterRollback).not.toContain("customers");
    expect(tablesAfterRollback).not.toContain("orders");
    expect(tablesAfterRollback).not.toContain("retail_sales");
    expect(tablesAfterRollback).not.toContain("retail_products");

    await testDb.close();
  });

  // Tests build their schema from the models, so a column added to a model
  // without a migration would otherwise only fail in production.
  it("should give every model exactly the columns its migrations create", async () => {
    const testDb = new Sequelize("sqlite::memory:", {
      logging: false,
      dialectModule: require("sqlite3"),
    });
    const queryInterface = testDb.getQueryInterface();
    for (const file of fs.readdirSync(migrationsDir).sort()) {
      await require(path.join(migrationsDir, file)).up(queryInterface, Sequelize);
    }

    // Only PostgreSQL models use snake_case names, as the migrations do.
    const toSnakeCase = (name: string) =>
      name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

    const models = Object.values(sequelize.models);
    expect(models.length).toBeGreaterThan(0);
    for (const model of models) {
      const table = await queryInterface.describeTable(
        model.getTableName() as string,
      );
      const columns = Object.values(model.getAttributes())
        .filter((attribute) => !(attribute.type instanceof DataTypes.VIRTUAL))
        .map((attribute) => toSnakeCase(attribute.field!));
      expect(columns.sort(), model.name).toEqual(Object.keys(table).sort());
    }

    await testDb.close();
  });
});
