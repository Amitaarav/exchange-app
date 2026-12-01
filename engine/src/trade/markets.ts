export interface MarketConfig {
    symbol: string;
    baseAsset: string;
    quoteAsset: string;
    tickSize: number;
    stepSize: number;
    minOrderSize: number;
}

export const SUPPORTED_MARKETS: MarketConfig[] = [
    {
        symbol: "TATA_INR",
        baseAsset: "TATA",
        quoteAsset: "INR",
        tickSize: 0.1,
        stepSize: 0.01,
        minOrderSize: 0.01,
    },
    {
        symbol: "SOL_USDC",
        baseAsset: "SOL",
        quoteAsset: "USDC",
        tickSize: 0.01,
        stepSize: 0.01,
        minOrderSize: 0.01,
    },
];

export function getMarketConfig(symbol: string): MarketConfig | undefined {
    return SUPPORTED_MARKETS.find((m) => m.symbol === symbol);
}
