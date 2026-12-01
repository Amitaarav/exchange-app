import { NextFunction, Request, Response } from "express";

const VALID_SIDES = new Set(["buy", "sell"]);
const VALID_ORDER_TYPES = new Set(["LIMIT", "IOC", "POST_ONLY"]);
const VALID_STP = new Set(["NONE", "CANCEL_TAKER"]);

export function validateCreateOrder(req: Request, res: Response, next: NextFunction) {
    const { market, price, quantity, side, orderType, stp } = req.body || {};

    if (typeof market !== "string" || !market.includes("_")) {
        return res.status(400).json({ error: "Invalid market format (expected BASE_QUOTE)" });
    }
    const numPrice = Number(price);
    const numQty = Number(quantity);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
        return res.status(400).json({ error: "Price must be a positive number" });
    }
    if (!Number.isFinite(numQty) || numQty <= 0) {
        return res.status(400).json({ error: "Quantity must be a positive number" });
    }
    if (!VALID_SIDES.has(side)) {
        return res.status(400).json({ error: "Side must be 'buy' or 'sell'" });
    }
    if (orderType !== undefined && !VALID_ORDER_TYPES.has(orderType)) {
        return res.status(400).json({ error: "Invalid orderType (LIMIT, IOC, POST_ONLY)" });
    }
    if (stp !== undefined && !VALID_STP.has(stp)) {
        return res.status(400).json({ error: "Invalid stp mode (NONE, CANCEL_TAKER)" });
    }

    return next();
}

export function validateCancelOrder(req: Request, res: Response, next: NextFunction) {
    const { orderId, market } = req.body || {};
    if (typeof orderId !== "string" || !orderId.trim()) {
        return res.status(400).json({ error: "orderId is required" });
    }
    if (typeof market !== "string" || !market.includes("_")) {
        return res.status(400).json({ error: "Invalid market format" });
    }
    return next();
}
