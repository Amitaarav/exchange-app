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
                    const market = data.data.market;
                    const timestamp = new Date(data.data.timestamp);
                    const query = 'INSERT INTO tata_prices (time, price, volume, currency_code) VALUES ($1, $2, $3, $4)';
                    const values = [timestamp, price, volume, market];
                    await pgClient.query(query, values);
                }
            }
        } catch (err) {
            console.error("Error processing DB message:", err);
            await sleep(500);
        }
    }
}

main();