"use client";
import { useEffect, useState } from "react";
import { getBalance, placeOrder } from "../utils/httpClient";

const DEFAULT_USER_ID = "1";

export function SwapUI({
    market,
    selectedPrice,
    onOrderPlaced,
}: {
    market: string;
    selectedPrice?: string;
    onOrderPlaced?: () => void;
}) {
    const [price, setPrice] = useState("1000");
    const [quantity, setQuantity] = useState("1");
    const [activeTab, setActiveTab] = useState<"buy" | "sell">("buy");
    const [type, setType] = useState("limit");
    const [balances, setBalances] = useState<Record<string, { available: number; locked: number }>>({});
    const [status, setStatus] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const [baseAsset, quoteAsset] = market.split("_");

    const refreshBalance = () => {
        getBalance(DEFAULT_USER_ID).then(setBalances).catch(() => {});
    };

    useEffect(() => {
        refreshBalance();
    }, [market]);

    useEffect(() => {
        if (selectedPrice) {
            setPrice(selectedPrice);
        }
    }, [selectedPrice]);

    const availableBalance = activeTab === "buy"
        ? balances[quoteAsset]?.available ?? 0
        : balances[baseAsset]?.available ?? 0;
    const balanceAsset = activeTab === "buy" ? quoteAsset : baseAsset;

    const handlePercentage = (pct: number) => {
        if (activeTab === "buy") {
            const p = Number(price);
            if (p > 0) {
                setQuantity(((availableBalance * pct) / p).toFixed(2));
            }
        } else {
            setQuantity((availableBalance * pct).toFixed(2));
        }
    };

    const handleSubmit = async () => {
        if (!price || !quantity || Number(price) <= 0 || Number(quantity) <= 0) {
            setStatus("Enter valid price and quantity");
            return;
        }
        setSubmitting(true);
        setStatus(null);
        try {
            const res = await placeOrder({
                market,
                price,
                quantity,
                side: activeTab,
                userId: DEFAULT_USER_ID,
            });
            setStatus(res.orderId ? `Order ${res.orderId} placed (filled: ${res.executedQty})` : "Order rejected");
            refreshBalance();
            onOrderPlaced?.();
        } catch (err) {
            setStatus("Failed to place order");
        } finally {
            setSubmitting(false);
        }
    };

    const estimatedTotal = (Number(price) || 0) * (Number(quantity) || 0);

    return <div>
        <div className="flex flex-col">
            <div className="flex flex-row h-[60px]">
                <BuyButton activeTab={activeTab} setActiveTab={setActiveTab} />
                <SellButton activeTab={activeTab} setActiveTab={setActiveTab} />
            </div>
            <div className="flex flex-col gap-1">
                <div className="px-3">
                    <div className="flex flex-row flex-0 gap-5 undefined">
                        <LimitButton type={type} setType={setType} />
                        <MarketButton type={type} setType={setType} />
                    </div>
                </div>
                <div className="flex flex-col px-3">
                    <div className="flex flex-col flex-1 gap-3 text-baseTextHighEmphasis">
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between flex-row">
                                <p className="text-xs font-normal text-baseTextMedEmphasis">Available Balance</p>
                                <p className="font-medium text-xs text-baseTextHighEmphasis">{availableBalance.toFixed(2)} {balanceAsset}</p>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2">
                            <p className="text-xs font-normal text-baseTextMedEmphasis">
                                Price
                            </p>
                            <div className="flex flex-col relative">
                                <input
                                    step="0.01"
                                    placeholder="0"
                                    className="h-12 rounded-lg border-2 border-solid border-baseBorderLight bg-[var(--background)] pr-12 text-right text-2xl leading-9 text-[$text] placeholder-baseTextMedEmphasis ring-0 transition focus:border-accentBlue focus:ring-0"
                                    type="text"
                                    value={price}
                                    onChange={(e) => setPrice(e.target.value)}
                                />
                                <div className="flex flex-row absolute right-2 top-3 text-xs text-baseTextMedEmphasis">
                                    {quoteAsset}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-col gap-2">
                        <p className="text-xs font-normal text-baseTextMedEmphasis">
                            Quantity
                        </p>
                        <div className="flex flex-col relative">
                            <input
                                step="0.01"
                                placeholder="0"
                                className="h-12 rounded-lg border-2 border-solid border-baseBorderLight bg-[var(--background)] pr-12 text-right text-2xl leading-9 text-[$text] placeholder-baseTextMedEmphasis ring-0 transition focus:border-accentBlue focus:ring-0"
                                type="text"
                                value={quantity}
                                onChange={(e) => setQuantity(e.target.value)}
                            />
                            <div className="flex flex-row absolute right-2 top-3 text-xs text-baseTextMedEmphasis">
                                {baseAsset}
                            </div>
                        </div>
                        <div className="flex justify-end flex-row">
                            <p className="font-medium pr-2 text-xs text-baseTextMedEmphasis">≈ {estimatedTotal.toFixed(2)} {quoteAsset}</p>
                        </div>
                        <div className="flex justify-center flex-row mt-2 gap-3">
                            <div onClick={() => handlePercentage(0.25)} className="flex items-center justify-center flex-row rounded-full px-[16px] py-[6px] text-xs cursor-pointer bg-baseBackgroundL2 hover:bg-baseBackgroundL3">
                                25%
                            </div>
                            <div onClick={() => handlePercentage(0.5)} className="flex items-center justify-center flex-row rounded-full px-[16px] py-[6px] text-xs cursor-pointer bg-baseBackgroundL2 hover:bg-baseBackgroundL3">
                                50%
                            </div>
                            <div onClick={() => handlePercentage(0.75)} className="flex items-center justify-center flex-row rounded-full px-[16px] py-[6px] text-xs cursor-pointer bg-baseBackgroundL2 hover:bg-baseBackgroundL3">
                                75%
                            </div>
                            <div onClick={() => handlePercentage(1)} className="flex items-center justify-center flex-row rounded-full px-[16px] py-[6px] text-xs cursor-pointer bg-baseBackgroundL2 hover:bg-baseBackgroundL3">
                                Max
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSubmit}
                        className={`font-semibold focus:ring-blue-200 focus:none focus:outline-none text-center h-12 rounded-xl text-base px-4 py-2 my-4 active:scale-98 ${activeTab === "buy" ? "bg-greenPrimaryButtonBackground text-greenPrimaryButtonText" : "bg-red-500 text-white"}`}
                        data-rac=""
                    >
                        {submitting ? "Placing..." : activeTab === "buy" ? "Buy" : "Sell"}
                    </button>
                    {status && <p className="text-xs text-center text-slate-300 mb-2">{status}</p>}
                    <div className="flex justify-between flex-row mt-1">
                        <div className="flex flex-row gap-2">
                            <div className="flex items-center">
                                <input className="form-checkbox rounded border border-solid border-baseBorderMed bg-base-950 font-light text-transparent shadow-none shadow-transparent outline-none ring-0 ring-transparent checked:border-baseBorderMed checked:bg-base-900 checked:hover:border-baseBorderMed focus:bg-base-900 focus:ring-0 focus:ring-offset-0 focus:checked:border-baseBorderMed cursor-pointer h-5 w-5" id="postOnly" type="checkbox" data-rac="" />
                                <label className="ml-2 text-xs">Post Only</label>
                            </div>
                            <div className="flex items-center">
                                <input className="form-checkbox rounded border border-solid border-baseBorderMed bg-base-950 font-light text-transparent shadow-none shadow-transparent outline-none ring-0 ring-transparent checked:border-baseBorderMed checked:bg-base-900 checked:hover:border-baseBorderMed focus:bg-base-900 focus:ring-0 focus:ring-offset-0 focus:checked:border-baseBorderMed cursor-pointer h-5 w-5" id="ioc" type="checkbox" data-rac="" />
                                <label className="ml-2 text-xs">IOC</label>
                            </div>
                        </div>
                </div>
            </div>
        </div>
    </div>
</div>
}

function LimitButton({ type, setType }: { type: string, setType: any }) {
    return <div className="flex flex-col cursor-pointer justify-center py-2" onClick={() => setType('limit')}>
    <div className={`text-sm font-medium py-1 border-b-2 ${type === 'limit' ? "border-accentBlue text-baseTextHighEmphasis" : "border-transparent text-baseTextMedEmphasis hover:border-baseTextHighEmphasis hover:text-baseTextHighEmphasis"}`}>
        Limit
    </div>
</div>
}

function MarketButton({ type, setType }: { type: string, setType: any }) {
    return  <div className="flex flex-col cursor-pointer justify-center py-2" onClick={() => setType('market')}>
    <div className={`text-sm font-medium py-1 border-b-2 ${type === 'market' ? "border-accentBlue text-baseTextHighEmphasis" : "border-b-2 border-transparent text-baseTextMedEmphasis hover:border-baseTextHighEmphasis hover:text-baseTextHighEmphasis"} `}>
        Market
    </div>
    </div>
}

function BuyButton({ activeTab, setActiveTab }: { activeTab: string, setActiveTab: any }) {
    return <div className={`flex flex-col mb-[-2px] flex-1 cursor-pointer justify-center border-b-2 p-4 ${activeTab === 'buy' ? 'border-b-greenBorder bg-greenBackgroundTransparent' : 'border-b-baseBorderMed hover:border-b-baseBorderFocus'}`} onClick={() => setActiveTab('buy')}>
        <p className="text-center text-sm font-semibold text-greenText">
            Buy
        </p>
    </div>
}

function SellButton({ activeTab, setActiveTab }: { activeTab: string, setActiveTab: any }) {
    return <div className={`flex flex-col mb-[-2px] flex-1 cursor-pointer justify-center border-b-2 p-4 ${activeTab === 'sell' ? 'border-b-redBorder bg-redBackgroundTransparent' : 'border-b-baseBorderMed hover:border-b-baseBorderFocus'}`} onClick={() => setActiveTab('sell')}>
        <p className="text-center text-sm font-semibold text-redText">
            Sell
        </p>
    </div>
}