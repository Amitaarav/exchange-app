import { Client } from 'pg';
import { createClient } from 'redis';  
import { DbMessage } from './types';
import dotenv from 'dotenv';

dotenv.config();

const pgClient = new Client({
    user: process.env.POSTGRES_USER,
    host: process.env.HOST,
    database: process.env.POSTGRES_DB,
    password: process.env.POSTGRES_PASSWORD,
    port: (process.env.POSTGRES_PORT as unknown as number),
});

pgClient.connect();

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
    const redisClient = createClient();
    await redisClient.connect();
    console.log("connected to redis");

    while (true) {
        try {
            const response = await redisClient.rPop("db_processor" as string);
            if (!response) {
                await sleep(100);
            } else {
                const data: DbMessage = JSON.parse(response);
                if (data.type === "TRADE_ADDED") {
                    const price = Number(data.data.price);
                    const volume = Number(data.data.quantity);
                    const quoteQuantity = Number(data.data.quoteQuantity);
                    const market = data.data.market;
                    const timestamp = new Date(data.data.timestamp);
                    await pgClient.query(
                        'INSERT INTO tata_prices (time, price, volume, currency_code) VALUES ($1, $2, $3, $4)',
                        [timestamp, price, volume, market]
                    );
                    await pgClient.query(
                        `INSERT INTO trades (id, market, price, quantity, quote_quantity, is_buyer_maker, executed_at)
                         VALUES ($1, $2, $3, $4, $5, $6, $7)
                         ON CONFLICT (id) DO NOTHING`,
                        [data.data.id, market, price, volume, quoteQuantity, data.data.isBuyerMaker, timestamp]
                    );
                } else if (data.type === "ORDER_UPDATE") {
                    const { orderId, executedQty, market, price, quantity, side } = data.data;
                    const numQty = quantity ? Number(quantity) : null;
                    const status = numQty !== null && executedQty >= numQty ? "FILLED" : executedQty > 0 ? "PARTIAL" : "OPEN";
                    if (market && price && quantity && side) {
                        await pgClient.query(
                            `INSERT INTO orders (order_id, market, side, price, quantity, executed_qty, status, updated_at)
                             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
                             ON CONFLICT (order_id) DO UPDATE
                             SET executed_qty = EXCLUDED.executed_qty, status = EXCLUDED.status, updated_at = NOW()`,
                            [orderId, market, side, Number(price), Number(quantity), executedQty, status]
                        );
                    } else {
                        await pgClient.query(
                            `UPDATE orders
                             SET executed_qty = executed_qty + $2,
                                 status = CASE WHEN quantity IS NOT NULL AND executed_qty + $2 >= quantity THEN 'FILLED' ELSE 'PARTIAL' END,
                                 updated_at = NOW()
                             WHERE order_id = $1`,
                            [orderId, executedQty]
                        );
                    }
                }
            }
        } catch (err) {
            console.error("Error processing DB message:", err);
            await sleep(500);
        }
    }
}

main();