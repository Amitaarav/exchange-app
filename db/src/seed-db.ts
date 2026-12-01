import { Client } from 'pg';

import dotenv from 'dotenv';

dotenv.config();

const client = new Client({
    user: process.env.POSTGRES_USER,
    host: process.env.HOST,
    database: process.env.POSTGRES_DB,
    password: process.env.POSTGRES_PASSWORD,
    port: (process.env.POSTGRES_PORT as unknown as number),
});

async function initializeDB() {
    await client.connect();

    await client.query(`
        DROP TABLE IF EXISTS "tata_prices";
        CREATE TABLE "tata_prices"(
            time            TIMESTAMP WITH TIME ZONE NOT NULL,
            price   DOUBLE PRECISION,
            volume      DOUBLE PRECISION,
            currency_code   VARCHAR (10)
        );
        
        SELECT create_hypertable('tata_prices', 'time', 'price', 2);
    `);

    await client.query(`
        CREATE MATERIALIZED VIEW IF NOT EXISTS klines_1m AS
        SELECT
            time_bucket('1 minute', time) AS bucket,
            first(price, time) AS open,
            max(price) AS high,
            min(price) AS low,
            last(price, time) AS close,
            sum(volume) AS volume,
            currency_code
        FROM tata_prices
        GROUP BY bucket, currency_code;
    `);

    await client.query(`
        CREATE MATERIALIZED VIEW IF NOT EXISTS klines_1h AS
        SELECT
            time_bucket('1 hour', time) AS bucket,
            first(price, time) AS open,
            max(price) AS high,
            min(price) AS low,
            last(price, time) AS close,
            sum(volume) AS volume,
            currency_code
        FROM tata_prices
        GROUP BY bucket, currency_code;
    `);

    await client.query(`
        CREATE MATERIALIZED VIEW IF NOT EXISTS klines_1w AS
        SELECT
            time_bucket('1 week', time) AS bucket,
            first(price, time) AS open,
            max(price) AS high,
            min(price) AS low,
            last(price, time) AS close,
            sum(volume) AS volume,
            currency_code
        FROM tata_prices
        GROUP BY bucket, currency_code;
    `);

    await client.query(`
        CREATE TABLE IF NOT EXISTS "users" (
            id              SERIAL PRIMARY KEY,
            email           TEXT UNIQUE NOT NULL,
            password_hash   TEXT NOT NULL,
            created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS "orders" (
            order_id        TEXT PRIMARY KEY,
            market          TEXT NOT NULL,
            side            TEXT NOT NULL,
            price           DOUBLE PRECISION,
            quantity        DOUBLE PRECISION,
            executed_qty    DOUBLE PRECISION NOT NULL DEFAULT 0,
            status          TEXT NOT NULL DEFAULT 'OPEN',
            updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS "trades" (
            id              TEXT PRIMARY KEY,
            market          TEXT NOT NULL,
            price           DOUBLE PRECISION NOT NULL,
            quantity        DOUBLE PRECISION NOT NULL,
            quote_quantity  DOUBLE PRECISION NOT NULL,
            is_buyer_maker  BOOLEAN NOT NULL,
            executed_at     TIMESTAMP WITH TIME ZONE NOT NULL
        );

        CREATE TABLE IF NOT EXISTS "transfers" (
            id              SERIAL PRIMARY KEY,
            user_id         TEXT NOT NULL,
            asset           TEXT NOT NULL,
            amount          DOUBLE PRECISION NOT NULL,
            type            TEXT NOT NULL,
            status          TEXT NOT NULL,
            idempotency_key TEXT UNIQUE,
            created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);

    await client.end();
    console.log("Database initialized successfully");
}

initializeDB().catch(console.error);
