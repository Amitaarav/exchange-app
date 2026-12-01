import { Router } from "express";
import { RedisManager } from "../RedisManager";
import { CREATE_ORDER, CANCEL_ORDER, GET_OPEN_ORDERS } from "../types";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";
import { validateCancelOrder, validateCreateOrder } from "../middleware/validate";

export const orderRouter = Router();

orderRouter.post("/", requireAuth, validateCreateOrder, async (req: AuthenticatedRequest, res) => {
    const { market, price, quantity, side } = req.body;
    const userId = req.userId || req.body.userId;

    const response = await RedisManager.getInstance().sendAndAwait({
        type: CREATE_ORDER,
        data: {
            market,
            price: price.toString(),
            quantity: quantity.toString(),
            side,
            userId
        }
    });
    res.json(response.payload);
});

orderRouter.delete("/", requireAuth, validateCancelOrder, async (req: AuthenticatedRequest, res) => {
    const { orderId, market } = req.body;
    const response = await RedisManager.getInstance().sendAndAwait({
        type: CANCEL_ORDER,
        data: {
            orderId,
            market
        }
    });
    res.json(response.payload);
});

orderRouter.get("/open", requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.userId || (req.query.userId as string);
    const response = await RedisManager.getInstance().sendAndAwait({
        type: GET_OPEN_ORDERS,
        data: {
            userId,
            market: req.query.market as string
        }
    });
    res.json(response.payload);
});