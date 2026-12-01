"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { PrimaryButton, SuccessButton } from "./core/Button";
import { onRamp } from "../utils/httpClient";

export const Appbar = () => {
    const route = usePathname();
    const router = useRouter();
    const [showDeposit, setShowDeposit] = useState(false);
    const [amount, setAmount] = useState("10000");
    const [depositMsg, setDepositMsg] = useState<string | null>(null);

    const handleDeposit = async () => {
        try {
            await onRamp(amount, "1");
            setDepositMsg(`+${amount} INR credited`);
            setTimeout(() => {
                setDepositMsg(null);
                setShowDeposit(false);
            }, 1500);
        } catch {
            setDepositMsg("Deposit failed");
        }
    };

    return <div className="text-white border-b border-slate-800 bg-[#0b0e14]">
        <div className="flex justify-between items-center p-2">
            <div className="flex">
                <div className={`text-xl pl-4 flex flex-col justify-center cursor-pointer text-white font-semibold`} onClick={() => router.push('/')}>
                    Exchange
                </div>
                <div className={`text-sm pt-1 flex flex-col justify-center pl-8 cursor-pointer ui-transition ${route === '/' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`} onClick={() => router.push('/')}>
                    Markets
                </div>
                <div className={`text-sm pt-1 flex flex-col justify-center pl-8 cursor-pointer ui-transition ${route.startsWith('/trade') ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`} onClick={() => router.push('/trade/TATA_INR')}>
                    Trade
                </div>
            </div>
            <div className="flex items-center gap-2">
                {showDeposit && (
                    <div className="flex items-center gap-2 bg-[#131722] border border-slate-800 rounded-lg px-2 py-1">
                        <input
                            type="number"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            className="w-24 bg-transparent text-xs text-white text-right tabular-nums focus:outline-none"
                            placeholder="Amount"
                        />
                        <span className="text-xs text-slate-400">INR</span>
                        <button
                            type="button"
                            onClick={handleDeposit}
                            className="px-2 py-1 rounded bg-[#00c278] text-[#0b0e14] text-xs font-semibold ui-transition hover:opacity-90"
                        >
                            Credit
                        </button>
                        {depositMsg && <span className="text-xs text-emerald-400">{depositMsg}</span>}
                    </div>
                )}
                <div className="p-2 mr-2 flex gap-2">
                    <SuccessButton onClick={() => setShowDeposit((s) => !s)}>Deposit</SuccessButton>
                    <PrimaryButton onClick={() => router.push('/trade/TATA_INR')}>Trade</PrimaryButton>
                </div>
            </div>
        </div>
    </div>
}