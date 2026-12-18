import { beforeAll, describe, expect, it } from "vitest";
import { Order, User } from "../../src/backend/models";
import { AuthService } from "../../src/backend/services/auth.service";
import { OrderService } from "../../src/backend/services/order.service";
import { RiderService } from "../../src/backend/services/rider.service";
import { hashPassword } from "../../src/lib/auth";
import { OrderStatus, PaymentStatus } from "../../src/lib/definitions";
import { setupTestDatabase } from "../helpers/db.setup";

const USER = { userId: 1 } as Parameters<typeof OrderService.updateStatus>[2];

const pendingOrder = async () =>
  (await OrderService.create(
    {
      customerId: 1,
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.UNPAID,
      items: [{ productId: 1, quantity: 1 }],
    } as never,
    1,
  ))!;

const newRider = async (name: string) => (await RiderService.create({ name }))!;

const riderOf = async (orderId: number) =>
  (await Order.findByPk(orderId))?.riderId;

describe("Integration - Order Riders", () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  describe("RiderService", () => {
    it("should store an empty phone as null and list only active riders to pick", async () => {
      const rider = await newRider("Ana Active");
      const gone = (await RiderService.create({ name: "Gil Gone", phone: "" }))!;
      expect(gone.phone).toBeNull();

      await RiderService.update(gone.riderId, { isActive: false });

      const active = (await RiderService.getActive()).map((r) => r.riderId);
      expect(active).toContain(rider.riderId);
      expect(active).not.toContain(gone.riderId);
      expect((await RiderService.getAll()).map((r) => r.riderId)).toContain(
        gone.riderId,
      );
    });

    it("should refuse a rider without a name", async () => {
      await expect(RiderService.create({ name: " " })).rejects.toThrow();
    });
  });

  describe("assigning a rider", () => {
    it("should allow going out for delivery without a rider, then require one to deliver", async () => {
      const order = await pendingOrder();
      await OrderService.updateStatus(order.orderId, OrderStatus.OUT_FOR_DELIVERY, USER);
      expect(await riderOf(order.orderId)).toBeNull();

      await expect(
        OrderService.updateStatus(order.orderId, OrderStatus.DELIVERED, USER),
      ).rejects.toThrow("Pick the rider who delivered this order");
      expect((await Order.findByPk(order.orderId))?.status).toBe(
        OrderStatus.OUT_FOR_DELIVERY,
      );

      const rider = await newRider("Ben Late");
      await OrderService.updateStatus(
        order.orderId,
        OrderStatus.DELIVERED,
        USER,
        rider.riderId,
      );
      expect(await riderOf(order.orderId)).toBe(rider.riderId);
    });

    it("should keep the assigned rider on delivery, or change it", async () => {
      const first = await newRider("Cara First");
      const second = await newRider("Dino Second");

      const kept = await pendingOrder();
      await OrderService.updateStatus(kept.orderId, OrderStatus.OUT_FOR_DELIVERY, USER, first.riderId);
      await OrderService.updateStatus(kept.orderId, OrderStatus.DELIVERED, USER);
      expect(await riderOf(kept.orderId)).toBe(first.riderId);

      const changed = await pendingOrder();
      await OrderService.updateStatus(changed.orderId, OrderStatus.OUT_FOR_DELIVERY, USER, first.riderId);
      await OrderService.updateStatus(changed.orderId, OrderStatus.DELIVERED, USER, second.riderId);
      expect(await riderOf(changed.orderId)).toBe(second.riderId);
      // The staff member who marked it delivered is still recorded apart.
      expect((await Order.findByPk(changed.orderId))?.deliveredBy).toBe(1);
    });

    it("should clear the rider when the order goes back to pending", async () => {
      const rider = await newRider("Eva Back");
      const order = await pendingOrder();
      await OrderService.updateStatus(order.orderId, OrderStatus.OUT_FOR_DELIVERY, USER, rider.riderId);

      await OrderService.updateStatus(order.orderId, OrderStatus.PENDING, USER);

      expect(await riderOf(order.orderId)).toBeNull();
    });

    it("should refuse an inactive or unknown rider", async () => {
      const rider = await newRider("Fe Inactive");
      await RiderService.update(rider.riderId, { isActive: false });
      const order = await pendingOrder();

      await expect(
        OrderService.updateStatus(order.orderId, OrderStatus.OUT_FOR_DELIVERY, USER, rider.riderId),
      ).rejects.toThrow("Pick an active rider");
      await expect(
        OrderService.updateStatus(order.orderId, OrderStatus.OUT_FOR_DELIVERY, USER, 99999),
      ).rejects.toThrow("Pick an active rider");
      expect((await Order.findByPk(order.orderId))?.status).toBe(OrderStatus.PENDING);
    });

    it("should refuse delivering with an assigned rider who has since been deactivated", async () => {
      const rider = await newRider("Ivo Left");
      const order = await pendingOrder();
      await OrderService.updateStatus(
        order.orderId,
        OrderStatus.OUT_FOR_DELIVERY,
        USER,
        rider.riderId,
      );
      await RiderService.update(rider.riderId, { isActive: false });

      await expect(
        OrderService.updateStatus(order.orderId, OrderStatus.DELIVERED, USER),
      ).rejects.toThrow("Pick an active rider");
      expect((await Order.findByPk(order.orderId))?.status).toBe(
        OrderStatus.OUT_FOR_DELIVERY,
      );
    });

    it("should change the rider of an order that is out for delivery", async () => {
      const first = await newRider("Jo First");
      const second = await newRider("Kai Second");
      const order = await pendingOrder();
      await OrderService.updateStatus(
        order.orderId,
        OrderStatus.OUT_FOR_DELIVERY,
        USER,
        first.riderId,
      );

      await OrderService.updateStatus(
        order.orderId,
        OrderStatus.OUT_FOR_DELIVERY,
        USER,
        second.riderId,
      );
      const changed = await Order.findByPk(order.orderId);
      expect(changed?.riderId).toBe(second.riderId);
      expect(changed?.status).toBe(OrderStatus.OUT_FOR_DELIVERY);

      await RiderService.update(first.riderId, { isActive: false });
      await expect(
        OrderService.updateStatus(
          order.orderId,
          OrderStatus.OUT_FOR_DELIVERY,
          USER,
          first.riderId,
        ),
      ).rejects.toThrow("Pick an active rider");
      expect(await riderOf(order.orderId)).toBe(second.riderId);
    });

    it("should let an order be delivered straight from pending with no rider", async () => {
      const order = await pendingOrder();
      await OrderService.updateStatus(order.orderId, OrderStatus.DELIVERED, USER);
      expect(await riderOf(order.orderId)).toBeNull();
    });
  });

  it("should list only a rider's orders, with the rider's name", async () => {
    const rider = await newRider("Gio Filter");
    const other = await newRider("Hana Other");
    const mine = await pendingOrder();
    const theirs = await pendingOrder();
    await OrderService.updateStatus(mine.orderId, OrderStatus.DELIVERED, USER, rider.riderId);
    await OrderService.updateStatus(theirs.orderId, OrderStatus.DELIVERED, USER, other.riderId);

    const { rows } = await OrderService.getAll({
      query: { riderId: rider.riderId, status: OrderStatus.DELIVERED },
    });

    expect(rows.map((o) => o.orderId)).toEqual([mine.orderId]);
    expect(rows[0].rider?.name).toBe("Gio Filter");
  });

  it("should refuse to sign in a user whose role the app no longer has", async () => {
    await User.create({
      name: "Old Driver",
      username: "olddriver",
      passwordHash: await hashPassword("pass"),
      role: "DELIVERY" as never,
    });

    await expect(AuthService.login("olddriver", "pass")).rejects.toThrow(
      "This account can't sign in",
    );
  });
});
