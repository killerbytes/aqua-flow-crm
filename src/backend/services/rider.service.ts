import type { Transaction } from "sequelize";
import { Rider } from "../models";
import { toPlain } from "../models/plain";
import { RiderSchema } from "../schemas/zodSchemas";
import { handleServiceError } from "./errorHandler";

export class RiderService {
  /** Every rider, active first, then by name. */
  static async getAll() {
    const riders = await Rider.findAll({
      order: [
        ["isActive", "DESC"],
        ["name", "ASC"],
      ],
    });
    return riders.map((r) => toPlain(r));
  }

  static async get(id: number | string) {
    const rider = await Rider.findByPk(Number(id));
    return rider ? toPlain(rider) : undefined;
  }

  /** The riders staff can pick for an order. */
  static async getActive() {
    const riders = await Rider.findAll({
      where: { isActive: true },
      order: [["name", "ASC"]],
    });
    return riders.map((r) => toPlain(r));
  }

  static async create(input: unknown) {
    const { phone, ...data } = RiderSchema.parse(input);
    try {
      return toPlain(await Rider.create({ ...data, phone: phone || null }));
    } catch (error) {
      handleServiceError(error);
    }
  }

  /** Changes the name or phone, or deactivates a rider who has left. */
  static async update(id: number | string, input: unknown) {
    const { phone, ...data } = RiderSchema.partial().parse(input);
    const rider = await Rider.findByPk(Number(id));
    if (!rider) throw new Error("Rider not found");

    try {
      await rider.update({
        ...data,
        ...(phone !== undefined ? { phone: phone || null } : {}),
      });
      return toPlain(rider);
    } catch (error) {
      handleServiceError(error);
    }
  }

  /** Refuses an id that isn't an active rider, so orders only get real riders. */
  static async requireActive(id: number, transaction?: Transaction) {
    const rider = Number.isInteger(id)
      ? await Rider.findByPk(id, { transaction })
      : null;
    if (!rider?.isActive) throw new Error("Pick an active rider");
    return rider;
  }
}
