import fs from "fs";
import { RedisManager } from "../RedisManager";
import { ORDER_UPDATE, TRADE_ADDED } from "../types/index";
import { CANCEL_ORDER, CREATE_ORDER, GET_BALANCE, GET_DEPTH, GET_OPEN_ORDERS, GET_TICKERS, MessageFromApi, ON_RAMP } from "../types/fromApi";
import { Fill, Order, Orderbook } from "./Orderbook";
import { addNumbersExact, mulNumbersExact, subNumbersExact } from "./fixedPoint";
import { SUPPORTED_MARKETS } from "./markets";
import { WriteAheadLog } from "./wal";

//TODO: Avoid floats everywhere, use a decimal similar to the PayTM project for every currency
export const BASE_CURRENCY = "INR";

interface UserBalance {
    [key: string]: {
        available: number;
        locked: number;
    }
}

export class Engine {
    private orderbooks: Orderbook[] = [];
    private balances: Map<string, UserBalance> = new Map();
    private wal: WriteAheadLog = new WriteAheadLog();
    private lastSequenceId: number = 0;
    private isReplaying: boolean = false;

    constructor() {
        let snapshot = null;
        try {
            if (process.env.WITH_SNAPSHOT) {
                snapshot = fs.readFileSync("./snapshot.json"); // program will be pause until file is completely read
            }
        } catch (e) {
            console.log("No snapshot found");
        }

        if (snapshot) {
            const snapshotSnapshot = JSON.parse(snapshot.toString());
            this.orderbooks = snapshotSnapshot.orderbooks.map((o: any) => new Orderbook(o.baseAsset, o.bids, o.asks, o.lastTradeId, o.currentPrice, o.quoteAsset));
            this.balances = new Map(snapshotSnapshot.balances);
            this.lastSequenceId = snapshotSnapshot.lastSequenceId || 0;

            // Replay any WAL entries written after the last snapshot
            const pending = this.wal.readAfter(this.lastSequenceId);
            if (pending.length > 0) {
                console.log(`Replaying ${pending.length} WAL entries after seq ${this.lastSequenceId}`);
                this.isReplaying = true;
                for (const entry of pending) {
                    this.lastSequenceId = entry.seq;
                    this.process({ message: entry.message, clientId: "wal-replay" });
                }
                this.isReplaying = false;
            }
        } else {
            this.orderbooks = SUPPORTED_MARKETS.map(m => new Orderbook(m.baseAsset, [], [], 0, 0, m.quoteAsset));
            this.setBaseBalances();
        }
        setInterval(() => {
            this.saveSnapshot();
        }, 1000 * 3);
    }

    saveSnapshot() {
        const snapshotSnapshot = {
            lastSequenceId: this.lastSequenceId,
            orderbooks: this.orderbooks.map(o => o.getSnapshot()),
            balances: Array.from(this.balances.entries())
        };
        // Atomic write via temp file + rename to prevent corruption on mid-write crash
        fs.writeFileSync("./snapshot.tmp.json", JSON.stringify(snapshotSnapshot));
        fs.renameSync("./snapshot.tmp.json", "./snapshot.json");
        this.wal.truncate();
    }

    process({ message, clientId }: {message: MessageFromApi, clientId: string}) {
        const isMutating = message.type === CREATE_ORDER || message.type === CANCEL_ORDER || message.type === ON_RAMP;
        if (isMutating && !this.isReplaying) {
            this.lastSequenceId += 1;
            this.wal.append({
                seq: this.lastSequenceId,
                timestamp: Date.now(),
                message,
            });
        }

        switch (message.type) {
            case CREATE_ORDER:
                try {
                    const { executedQty, fills, orderId } = this.createOrder(message.data.market, message.data.price, message.data.quantity, message.data.side, message.data.userId);
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "ORDER_PLACED",
                        payload: {
                            orderId,
                            executedQty,
                            fills
                        }
                    });
                } catch (e) {
                    console.log(e);
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "ORDER_CANCELLED",
                        payload: {
                            orderId: "",
                            executedQty: 0,
                            remainingQty: 0
                        }
                    });
                }
                break;
            case CANCEL_ORDER:
                try {
                    const orderId = message.data.orderId;
                    const cancelMarket = message.data.market;
                    const cancelOrderbook = this.orderbooks.find(o => o.ticker() === cancelMarket);
                    const baseAsset = cancelMarket.split("_")[0];
                    const quoteAsset = cancelMarket.split("_")[1];
                    if (!cancelOrderbook) {
                        throw new Error("No orderbook found");
                    }

                    const order = cancelOrderbook.asks.find(o => o.orderId === orderId) || cancelOrderbook.bids.find(o => o.orderId === orderId);
                    if (!order) {
                        throw new Error("No order found");
                    }

                    const remainingQty = subNumbersExact(order.quantity, order.filled);
                    if (order.side === "buy") {
                        const price = cancelOrderbook.cancelBid(order);
                        const lockedQuote = mulNumbersExact(remainingQty, order.price);
                        const balance = this.ensureBalance(order.userId, quoteAsset);
                        balance.available = addNumbersExact(balance.available, lockedQuote);
                        balance.locked = subNumbersExact(balance.locked, lockedQuote);
                        if (price) {
                            this.sendUpdatedDepthAt(price.toString(), cancelMarket);
                        }
                    } else {
                        const price = cancelOrderbook.cancelAsk(order);
                        const balance = this.ensureBalance(order.userId, baseAsset);
                        balance.available = addNumbersExact(balance.available, remainingQty);
                        balance.locked = subNumbersExact(balance.locked, remainingQty);
                        if (price) {
                            this.sendUpdatedDepthAt(price.toString(), cancelMarket);
                        }
                    }

                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "ORDER_CANCELLED",
                        payload: {
                            orderId,
                            executedQty: order.filled,
                            remainingQty
                        }
                    });
                } catch (e) {
                    console.log("Error while cancelling order", e);
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "ORDER_CANCELLED",
                        payload: {
                            orderId: message.data.orderId,
                            executedQty: 0,
                            remainingQty: 0
                        }
                    });
                }
                break;
            case GET_OPEN_ORDERS:
                try {
                    const openOrderbook = this.orderbooks.find(o => o.ticker() === message.data.market);
                    if (!openOrderbook) {
                        throw new Error("No orderbook found");
                    }
                    const openOrders = openOrderbook.getOpenOrders(message.data.userId);

                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "OPEN_ORDERS",
                        payload: openOrders
                    }); 
                } catch(e) {
                    console.log(e);
                }
                break;
            case ON_RAMP:
                const userId = message.data.userId;
                const amount = Number(message.data.amount);
                this.onRamp(userId, amount);
                break;
            case GET_DEPTH:
                try {
                    const market = message.data.market;
                    const orderbook = this.orderbooks.find(o => o.ticker() === market);
                    if (!orderbook) {
                        throw new Error("No orderbook found");
                    }
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "DEPTH",
                        payload: orderbook.getDepth()
                    });
                } catch (e) {
                    console.log(e);
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "DEPTH",
                        payload: {
                            bids: [],
                            asks: []
                        }
                    });
                }
                break;
            case GET_BALANCE:
                RedisManager.getInstance().sendToApi(clientId, {
                    type: "BALANCE",
                    payload: this.balances.get(message.data.userId) || {}
                });
                break;
            case GET_TICKERS:
                RedisManager.getInstance().sendToApi(clientId, {
                    type: "TICKERS",
                    payload: this.orderbooks.map(o => ({
                        firstPrice: o.currentPrice.toString(),
                        high: o.currentPrice.toString(),
                        lastPrice: o.currentPrice.toString(),
                        low: o.currentPrice.toString(),
                        priceChange: "0",
                        priceChangePercent: "0",
                        quoteVolume: "0",
                        symbol: o.ticker(),
                        trades: o.lastTradeId.toString(),
                        volume: "0"
                    }))
                });
                break;
        }
    }

    addOrderbook(orderbook: Orderbook) {
        this.orderbooks.push(orderbook);
    }

    createOrder(market: string, price: string, quantity: string, side: "buy" | "sell", userId: string) {

        const orderbook = this.orderbooks.find(o => o.ticker() === market)
        const baseAsset = market.split("_")[0];
        const quoteAsset = market.split("_")[1];

        if (!orderbook) {
            throw new Error("No orderbook found");
        }

        this.checkAndLockFunds(baseAsset, quoteAsset, side, userId, quoteAsset, price, quantity);

        const order: Order = {
            price: Number(price),
            quantity: Number(quantity),
            orderId: Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15),
            filled: 0,
            side,
            userId
        }
        
        const { fills, executedQty, rejected } = orderbook.addOrder(order);
        if (rejected) {
            // Unlock funds for rejected POST_ONLY order
            if (side === "buy") {
                const locked = mulNumbersExact(Number(quantity), Number(price));
                const bal = this.ensureBalance(userId, quoteAsset);
                bal.available = addNumbersExact(bal.available, locked);
                bal.locked = subNumbersExact(bal.locked, locked);
            } else {
                const locked = Number(quantity);
                const bal = this.ensureBalance(userId, baseAsset);
                bal.available = addNumbersExact(bal.available, locked);
                bal.locked = subNumbersExact(bal.locked, locked);
            }
            throw new Error("POST_ONLY order rejected because it would cross the book");
        }

        this.updateBalance(userId, baseAsset, quoteAsset, side, fills, executedQty);

        // If IOC left an unfilled remainder, unlock the remaining locked funds
        if (order.orderType === "IOC" && executedQty < order.quantity) {
            const unfilled = subNumbersExact(order.quantity, executedQty);
            if (side === "buy") {
                const refund = mulNumbersExact(unfilled, order.price);
                const bal = this.ensureBalance(userId, quoteAsset);
                bal.available = addNumbersExact(bal.available, refund);
                bal.locked = subNumbersExact(bal.locked, refund);
            } else {
                const bal = this.ensureBalance(userId, baseAsset);
                bal.available = addNumbersExact(bal.available, unfilled);
                bal.locked = subNumbersExact(bal.locked, unfilled);
            }
        }

        this.createDbTrades(fills, market, userId);
        this.updateDbOrders(order, executedQty, fills, market);
        this.publisWsDepthUpdates(fills, price, side, market);
        this.publishWsTrades(fills, userId, market);
        if (fills.length > 0) {
            this.publishWsTicker(market, orderbook.currentPrice);
        }
        return { executedQty, fills, orderId: order.orderId };
    }

    publishWsTicker(market: string, lastPrice: number) {
        if (this.isReplaying) return;
        RedisManager.getInstance().publishMessage(`ticker@${market}`, {
            stream: `ticker@${market}`,
            data: {
                c: lastPrice.toString(),
                s: market,
                id: Date.now(),
                e: "ticker"
            }
        });
    }

    updateDbOrders(order: Order, executedQty: number, fills: Fill[], market: string) {
        if (this.isReplaying) return;
        RedisManager.getInstance().pushMessage({
            type: ORDER_UPDATE,
            data: {
                orderId: order.orderId,
                executedQty: executedQty,
                market: market,
                price: order.price.toString(),
                quantity: order.quantity.toString(),
                side: order.side,
            }
        });

        fills.forEach(fill => {
            RedisManager.getInstance().pushMessage({
                type: ORDER_UPDATE,
                data: {
                    orderId: fill.markerOrderId,
                    executedQty: fill.qty
                }
            });
        });
    }

    createDbTrades(fills: Fill[], market: string, userId: string) {
        if (this.isReplaying) return;
        fills.forEach(fill => {
            RedisManager.getInstance().pushMessage({
                type: TRADE_ADDED,
                data: {
                    market: market,
                    id: fill.tradeId.toString(),
                    isBuyerMaker: fill.otherUserId === userId, // TODO: Is this right?
                    price: fill.price,
                    quantity: fill.qty.toString(),
                    quoteQuantity: (fill.qty * Number(fill.price)).toString(),
                    timestamp: Date.now()
                }
            });
        });
    }

    publishWsTrades(fills: Fill[], userId: string, market: string) {
        if (this.isReplaying) return;
        fills.forEach(fill => {
            RedisManager.getInstance().publishMessage(`trade@${market}`, {
                stream: `trade@${market}`,
                data: {
                    e: "trade",
                    t: fill.tradeId,
                    m: fill.otherUserId === userId, // TODO: Is this right?
                    p: fill.price,
                    q: fill.qty.toString(),
                    s: market,
                }
            });
        });
    }

    sendUpdatedDepthAt(price: string, market: string) {
        if (this.isReplaying) return;
        const orderbook = this.orderbooks.find(o => o.ticker() === market);
        if (!orderbook) {
            return;
        }
        const depth = orderbook.getDepth();
        const updatedBids = depth?.bids.filter(x => x[0] === price);
        const updatedAsks = depth?.asks.filter(x => x[0] === price);
        
        RedisManager.getInstance().publishMessage(`depth@${market}`, {
            stream: `depth@${market}`,
            data: {
                a: updatedAsks.length ? updatedAsks : [[price, "0"]],
                b: updatedBids.length ? updatedBids : [[price, "0"]],
                e: "depth"
            }
        });
    }

    publisWsDepthUpdates(fills: Fill[], price: string, side: "buy" | "sell", market: string) {
        if (this.isReplaying) return;
        const orderbook = this.orderbooks.find(o => o.ticker() === market);
        if (!orderbook) {
            return;
        }
        const depth = orderbook.getDepth();
        if (side === "buy") {
            const updatedAsks = depth?.asks.filter(x => fills.map(f => f.price).includes(x[0].toString()));
            const updatedBid = depth?.bids.find(x => x[0] === price);
            console.log("publish ws depth updates")
            RedisManager.getInstance().publishMessage(`depth@${market}`, {
                stream: `depth@${market}`,
                data: {
                    a: updatedAsks,
                    b: updatedBid ? [updatedBid] : [],
                    e: "depth"
                }
            });
        }
        if (side === "sell") {
           const updatedBids = depth?.bids.filter(x => fills.map(f => f.price).includes(x[0].toString()));
           const updatedAsk = depth?.asks.find(x => x[0] === price);
           console.log("publish ws depth updates")
           RedisManager.getInstance().publishMessage(`depth@${market}`, {
               stream: `depth@${market}`,
               data: {
                   a: updatedAsk ? [updatedAsk] : [],
                   b: updatedBids,
                   e: "depth"
               }
           });
        }
    }

    ensureBalance(userId: string, asset: string) {
        let userBalance = this.balances.get(userId);
        if (!userBalance) {
            userBalance = {};
            this.balances.set(userId, userBalance);
        }
        if (!userBalance[asset]) {
            userBalance[asset] = { available: 0, locked: 0 };
        }
        return userBalance[asset];
    }

    updateBalance(userId: string, baseAsset: string, quoteAsset: string, side: "buy" | "sell", fills: Fill[], executedQty: number) {
        if (side === "buy") {
            fills.forEach(fill => {
                const quoteAmount = mulNumbersExact(fill.qty, Number(fill.price));
                const otherQuote = this.ensureBalance(fill.otherUserId, quoteAsset);
                otherQuote.available = addNumbersExact(otherQuote.available, quoteAmount);

                const userQuote = this.ensureBalance(userId, quoteAsset);
                userQuote.locked = subNumbersExact(userQuote.locked, quoteAmount);

                const otherBase = this.ensureBalance(fill.otherUserId, baseAsset);
                otherBase.locked = subNumbersExact(otherBase.locked, fill.qty);

                const userBase = this.ensureBalance(userId, baseAsset);
                userBase.available = addNumbersExact(userBase.available, fill.qty);
            });
        } else {
            fills.forEach(fill => {
                const quoteAmount = mulNumbersExact(fill.qty, Number(fill.price));
                const otherQuote = this.ensureBalance(fill.otherUserId, quoteAsset);
                otherQuote.locked = subNumbersExact(otherQuote.locked, quoteAmount);

                const userQuote = this.ensureBalance(userId, quoteAsset);
                userQuote.available = addNumbersExact(userQuote.available, quoteAmount);

                const otherBase = this.ensureBalance(fill.otherUserId, baseAsset);
                otherBase.available = addNumbersExact(otherBase.available, fill.qty);

                const userBase = this.ensureBalance(userId, baseAsset);
                userBase.locked = subNumbersExact(userBase.locked, fill.qty);
            });
        }
    }

    checkAndLockFunds(baseAsset: string, quoteAsset: string, side: "buy" | "sell", userId: string, asset: string, price: string, quantity: string) {
        if (side === "buy") {
            const required = mulNumbersExact(Number(quantity), Number(price));
            const balance = this.ensureBalance(userId, quoteAsset);
            if (balance.available < required) {
                throw new Error("Insufficient funds");
            }
            balance.available = subNumbersExact(balance.available, required);
            balance.locked = addNumbersExact(balance.locked, required);
        } else {
            const required = Number(quantity);
            const balance = this.ensureBalance(userId, baseAsset);
            if (balance.available < required) {
                throw new Error("Insufficient funds");
            }
            balance.available = subNumbersExact(balance.available, required);
            balance.locked = addNumbersExact(balance.locked, required);
        }
    }

    onRamp(userId: string, amount: number) {
        const userBalance = this.balances.get(userId);
        if (!userBalance) {
            this.balances.set(userId, {
                [BASE_CURRENCY]: {
                    available: amount,
                    locked: 0
                }
            });
        } else {
            userBalance[BASE_CURRENCY].available += amount;
        }
    }

    setBaseBalances() {
        for (const userId of ["1", "2", "5"]) {
            this.balances.set(userId, {
                [BASE_CURRENCY]: { available: 10000000, locked: 0 },
                TATA: { available: 10000000, locked: 0 },
                USDC: { available: 10000000, locked: 0 },
                SOL: { available: 10000000, locked: 0 },
            });
        }
    }

}