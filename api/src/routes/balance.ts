import { Router } from 'express';
import { RedisManager } from "../RedisManager";
import { GET_BALANCE } from "../types";

export const balanceRouter = Router();

balanceRouter.get("/", async (req, res) => {
    const userId = (req.query.userId as string) || "1";
    const response = await RedisManager.getInstance().sendAndAwait({
        type: GET_BALANCE,
        data: { userId }
    });
    res.json(response.payload);
});