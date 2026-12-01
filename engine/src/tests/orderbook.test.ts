import { describe, expect, it } from "vitest";
import { Orderbook } from "../trade/Orderbook";
import { addNumbersExact, mulNumbersExact, subNumbersExact } from "../trade/fixedPoint";

describe("Fixed-point arithmetic", () => {
    it("avoids IEEE-754 floating-point drift", () => {
        expect(addNumbersExact(0.1, 0.2)).toBe(0.3);
        expect(subNumbersExact(0.3, 0.1)).toBe(0.2);
        expect(mulNumbersExact(19.99, 3)).toBe(59.97);
    });
});

describe("Orderbook matching invariants", () => {
    it("matches asks in price-time priority and handles partial fills", () => {
        const book = new Orderbook("TATA", [], [], 0, 0, "INR");

        book.addOrder({ orderId: "a1", price: 102, quantity: 5, filled: 0, side: "sell", userId: "2" });
        book.addOrder({ orderId: "a2", price: 100, quantity: 3, filled: 0, side: "sell", userId: "2" });

        const res = book.addOrder({ orderId: "b1", price: 102, quantity: 4, filled: 0, side: "buy", userId: "1" });
        expect(res.executedQty).toBe(4);
        expect(res.fills).toHaveLength(2);
        expect(res.fills[0].price).toBe("100");
        expect(res.fills[0].qty).toBe(3);
        expect(res.fills[1].price).toBe("102");
        expect(res.fills[1].qty).toBe(1);

        const depth = book.getDepth();
        expect(depth.asks).toEqual([["102", "4"]]);
        expect(depth.bids).toEqual([]);
    });

    it("rejects POST_ONLY orders that would cross the spread", () => {
        const book = new Orderbook("TATA", [], [], 0, 0, "INR");
        book.addOrder({ orderId: "a1", price: 100, quantity: 5, filled: 0, side: "sell", userId: "2" });

        const res = book.addOrder({
            orderId: "b1",
            price: 100,
            quantity: 2,
            filled: 0,
            side: "buy",
            userId: "1",
            orderType: "POST_ONLY",
        });
        expect(res.rejected).toBe(true);
        expect(res.executedQty).toBe(0);
    });

    it("fills available liquidity for IOC without resting remainder", () => {
        const book = new Orderbook("TATA", [], [], 0, 0, "INR");
        book.addOrder({ orderId: "a1", price: 100, quantity: 2, filled: 0, side: "sell", userId: "2" });

        const res = book.addOrder({
            orderId: "b1",
            price: 100,
            quantity: 5,
            filled: 0,
            side: "buy",
            userId: "1",
            orderType: "IOC",
        });
        expect(res.executedQty).toBe(2);
        expect(book.getDepth().bids).toEqual([]);
    });

    it("prevents self-trading when stp is CANCEL_TAKER", () => {
        const book = new Orderbook("TATA", [], [], 0, 0, "INR");
        book.addOrder({ orderId: "a1", price: 100, quantity: 5, filled: 0, side: "sell", userId: "1" });

        const res = book.addOrder({
            orderId: "b1",
            price: 100,
            quantity: 3,
            filled: 0,
            side: "buy",
            userId: "1",
            stp: "CANCEL_TAKER",
        });
        expect(res.executedQty).toBe(0);
        expect(book.getDepth().asks).toEqual([["100", "5"]]);
    });
});
