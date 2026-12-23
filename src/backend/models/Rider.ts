import {
  CreationOptional,
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "sequelize";
import { sequelize } from "../db/database";
import { columns } from "./plain";

/**
 * A delivery rider. Riders don't use the app: staff pick one when an order goes
 * out or is delivered. A rider who leaves is deactivated, never deleted, so past
 * orders keep their name.
 */
export class Rider extends Model<
  InferAttributes<Rider>,
  InferCreationAttributes<Rider>
> {
  declare riderId: CreationOptional<number>;
  declare name: string;
  declare phone: CreationOptional<string | null>;
  declare isActive: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Rider.init(
  columns<Rider>({
    riderId: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
      field: "rider_id",
    },
    name: { type: DataTypes.STRING, allowNull: false, field: "name" },
    phone: { type: DataTypes.STRING, allowNull: true, field: "phone" },
    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      field: "is_active",
    },
  }),
  { sequelize, modelName: "Rider", tableName: "riders", timestamps: true },
);
