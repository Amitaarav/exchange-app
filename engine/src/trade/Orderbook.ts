import { BASE_CURRENCY } from "./Engine";
import { addNumbersExact, fromScaled, subNumbersExact, toScaled } from "./fixedPoint";

export type OrderType = "LIMIT" | "IOC" | "POST_ONLY";
export type StpMode = "NONE" | "CANCEL_TAKER";

export interface Order {
    price: number;
    quantity: number;
    orderId: string;
    filled: number;
    side: "buy" | "sell";
    userId: string;
    orderType?: OrderType;
    stp?: StpMode;
}

export interface Fill {
    price: string;
    qty: number;
    tradeId: number;
    otherUserId: string;
    markerOrderId: string;
}

export class Orderbook {
    bids: Order[];
    asks: Order[];
    baseAsset: string;
    quoteAsset: string;
    lastTradeId: number;
    currentPrice: number;

    constructor(
        baseAsset: string,
        bids: Order[],
        asks: Order[],
        lastTradeId: number,
        currentPrice: number,
        quoteAsset: string = BASE_CURRENCY
    ) {
        this.bids = bids;
        this.asks = asks;
        this.baseAsset = baseAsset;
        this.quoteAsset = quoteAsset;
        this.lastTradeId = lastTradeId || 0;
        this.currentPrice = currentPrice || 0;
    }

    ticker() {
        return `${this.baseAsset}_${this.quoteAsset}`;
    }

    getSnapshot() {
        return {
            baseAsset: this.baseAsset,
            quoteAsset: this.quoteAsset,
            bids: this.bids,
            asks: this.asks,
            lastTradeId: this.lastTradeId,
            currentPrice: this.currentPrice
        }
    }

    private wouldCross(order: Order): boolean {
        if (order.side === "buy") {
            return this.asks.some(a => a.price <= order.price && a.quantity - a.filled > 0);
        }
        return this.bids.some(b => b.price >= order.price && b.quantity - b.filled > 0);
    }

    addOrder(order: Order): {
        executedQty: number,
        fills: Fill[],
        rejected?: boolean
    } {
        const orderType: OrderType = order.orderType || "LIMIT";

        // POST_ONLY orders must rest on the book and never take liquidity
        if (orderType === "POST_ONLY" && this.wouldCross(order)) {
            return {
                executedQty: 0,
                fills: [],
                rejected: true
            };
        }

        if (order.side === "buy") {
            const { executedQty, fills } = this.matchBid(order);
            order.filled = executedQty;
            if (executedQty === order.quantity || orderType === "IOC") {
                return {
                    executedQty,
                    fills
                };
            }
            this.bids.push(order);
            return {
                executedQty,
                fills
            };
        } else {
            const { executedQty, fills } = this.matchAsk(order);
            order.filled = executedQty;
            if (executedQty === order.quantity || orderType === "IOC") {
                return {
                    executedQty,
                    fills
                };
            }
            this.asks.push(order);
            return {
                executedQty,
                fills
            };
        }
    }

    matchBid(order: Order): {fills: Fill[], executedQty: number} {
        const fills: Fill[] = [];
        let executedScaled = 0n;
        const orderQtyScaled = toScaled(order.quantity);

        // Match against lowest asks first (price-time priority)
        this.asks.sort((a, b) => a.price - b.price);

        for (let i = 0; i < this.asks.length; i++) {
            if (executedScaled >= orderQtyScaled) {
                break;
            }

            if (this.asks[i].price <= order.price) {
                if (order.stp === "CANCEL_TAKER" && this.asks[i].userId === order.userId) {
                    break;
                }
                const remainingAskScaled = toScaled(this.asks[i].quantity) - toScaled(this.asks[i].filled);
                const remainingOrderScaled = orderQtyScaled - executedScaled;
                const filledScaled = remainingOrderScaled < remainingAskScaled ? remainingOrderScaled : remainingAskScaled;
                if (filledScaled <= 0n) {
                    continue;
                }
                const filledQty = fromScaled(filledScaled);
                executedScaled += filledScaled;
                this.asks[i].filled = addNumbersExact(this.asks[i].filled, filledQty);
                this.currentPrice = this.asks[i].price;
                fills.push({
                    price: this.asks[i].price.toString(),
                    qty: filledQty,
                    tradeId: this.lastTradeId++,
                    otherUserId: this.asks[i].userId,
                    markerOrderId: this.asks[i].orderId
                });
            }
        }

        for (let i = 0; i < this.asks.length; i++) {
            if (toScaled(this.asks[i].filled) >= toScaled(this.asks[i].quantity)) {
                this.asks.splice(i, 1);
                i--;
            }
        }

        return {
            fills,
            executedQty: fromScaled(executedScaled)
        };
    }

    matchAsk(order: Order): {fills: Fill[], executedQty: number} {
        const fills: Fill[] = [];
        let executedScaled = 0n;
        const orderQtyScaled = toScaled(order.quantity);

        // Match against highest bids first (price-time priority)
        this.bids.sort((a, b) => b.price - a.price);

        for (let i = 0; i < this.bids.length; i++) {
            if (executedScaled >= orderQtyScaled) {
                break;
            }

            if (this.bids[i].price >= order.price) {
                if (order.stp === "CANCEL_TAKER" && this.bids[i].userId === order.userId) {
                    break;
                }
                const remainingBidScaled = toScaled(this.bids[i].quantity) - toScaled(this.bids[i].filled);
                const remainingOrderScaled = orderQtyScaled - executedScaled;
                const filledScaled = remainingOrderScaled < remainingBidScaled ? remainingOrderScaled : remainingBidScaled;
                if (filledScaled <= 0n) {
                    continue;
                }
                const filledQty = fromScaled(filledScaled);
                executedScaled += filledScaled;
                this.bids[i].filled = addNumbersExact(this.bids[i].filled, filledQty);
                this.currentPrice = this.bids[i].price;
                fills.push({
                    price: this.bids[i].price.toString(),
                    qty: filledQty,
                    tradeId: this.lastTradeId++,
                    otherUserId: this.bids[i].userId,
                    markerOrderId: this.bids[i].orderId
                });
            }
        }
        
        for (let i = 0; i < this.bids.length; i++) {
            if (toScaled(this.bids[i].filled) >= toScaled(this.bids[i].quantity)) {
                this.bids.splice(i, 1);
                i--;
            }
        }
        return {
            fills,
            executedQty: fromScaled(executedScaled)
        };
    }

    //TODO: Can you make this faster? Can you compute this during order matches?
    getDepth() {
        const bids: [string, string][] = [];
        const asks: [string, string][] = [];

        const bidsObj: {[key: string]: number} = {};
        const asksObj: {[key: string]: number} = {};

        for (let i = 0; i < this.bids.length; i++) {
            const order = this.bids[i];
            const remaining = subNumbersExact(order.quantity, order.filled);
            if (remaining <= 0) continue;
            if (!bidsObj[order.price]) {
                bidsObj[order.price] = 0;
            }
            bidsObj[order.price] = addNumbersExact(bidsObj[order.price], remaining);
        }

        for (let i = 0; i < this.asks.length; i++) {
            const order = this.asks[i];
            const remaining = subNumbersExact(order.quantity, order.filled);
            if (remaining <= 0) continue;
            if (!asksObj[order.price]) {
                asksObj[order.price] = 0;
            }
            asksObj[order.price] = addNumbersExact(asksObj[order.price], remaining);
        }

        for (const price in bidsObj) {
            bids.push([price, bidsObj[price].toString()]);
        }

        for (const price in asksObj) {
            asks.push([price, asksObj[price].toString()]);
        }

        bids.sort((a, b) => Number(b[0]) - Number(a[0]));
        asks.sort((a, b) => Number(a[0]) - Number(b[0]));

        return {
            bids,
            asks
        };
    }

    getOpenOrders(userId: string): Order[] {
        const asks = this.asks.filter(x => x.userId === userId);
        const bids = this.bids.filter(x => x.userId === userId);
        return [...asks, ...bids];
    }

    cancelBid(order: Order) {
        const index = this.bids.findIndex(x => x.orderId === order.orderId);
        if (index !== -1) {
            const price = this.bids[index].price;
            this.bids.splice(index, 1);
            return price
        }
    }

    cancelAsk(order: Order) {
        const index = this.asks.findIndex(x => x.orderId === order.orderId);
        if (index !== -1) {
            const price = this.asks[index].price;
            this.asks.splice(index, 1);
            return price
        }
    }

}
