"use client";
import { MarketBar } from "@/app/components/MarketBar";
import { OpenOrders } from "@/app/components/OpenOrders";
import { SwapUI } from "@/app/components/SwapUI";
import { TradeView } from "@/app/components/TradeView";
import { Depth } from "@/app/components/depth/Depth";
import { useParams } from "next/navigation";
import { useState } from "react";

export default function Page() {
    const { market } = useParams();
    const marketStr = market as string;
    const [selectedPrice, setSelectedPrice] = useState<string | undefined>();
    const [orderRefreshKey, setOrderRefreshKey] = useState(0);

    const triggerRefresh = () => setOrderRefreshKey((k) => k + 1);

    return (
        <div className="flex flex-col lg:flex-row flex-1 min-h-[calc(100vh-53px)] bg-[#0b0e14]">
            <div className="flex flex-col flex-1 min-w-0">
                <MarketBar market={marketStr} />
                <div className="flex flex-col lg:flex-row flex-1 border-b border-slate-800/80">
                    <div className="flex flex-col flex-1 min-w-0">
                        <TradeView market={marketStr} />
                        <OpenOrders
                            market={marketStr}
                            refreshKey={orderRefreshKey}
                            onOrderCancelled={triggerRefresh}
                        />
                    </div>
                    <div className="flex flex-col w-full lg:w-[280px] border-t lg:border-t-0 lg:border-l border-slate-800/80 overflow-hidden">
                        <Depth market={marketStr} onSelectPrice={setSelectedPrice} />
                    </div>
                </div>
            </div>
            <div className="flex flex-col w-full lg:w-[300px] border-t lg:border-t-0 lg:border-l border-slate-800/80">
                <SwapUI
                    market={marketStr}
                    selectedPrice={selectedPrice}
                    onOrderPlaced={triggerRefresh}
                />
            </div>
        </div>
    );
}