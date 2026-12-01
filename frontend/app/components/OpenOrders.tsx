"use client";

import { useEffect, useState } from "react";
import { cancelOrder, getOpenOrders } from "../utils/httpClient";

interface OpenOrder {
  orderId: string;
  price: number;
  quantity: number;
  filled: number;
  side: "buy" | "sell";
  userId: string;
}

export function OpenOrders({
  market,
  refreshKey,
  onOrderCancelled,
}: {
  market: string;
  refreshKey: number;
  onOrderCancelled?: () => void;
}) {
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadOrders = () => {
    getOpenOrders("1", market)
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .catch(() => {});
  };

  useEffect(() => {
    loadOrders();
  }, [market, refreshKey]);

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await cancelOrder(orderId, market);
      loadOrders();
      onOrderCancelled?.();
    } catch {
      // ignore
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="flex flex-col border-t border-slate-800/80 bg-[#0b0e14]">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800/60">
        <span className="text-xs font-medium text-white">
          Open Orders ({orders.length})
        </span>
        <button
          type="button"
          onClick={loadOrders}
          className="text-xs text-slate-400 hover:text-white ui-transition"
        >
          Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          No open orders on {market.replace("_", "/")}
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[220px] overflow-y-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="text-slate-400 border-b border-slate-800/60">
              <tr>
                <th className="text-left font-normal px-4 py-2">Side</th>
                <th className="text-right font-normal px-4 py-2">Price</th>
                <th className="text-right font-normal px-4 py-2">Amount</th>
                <th className="text-right font-normal px-4 py-2">Filled</th>
                <th className="text-right font-normal px-4 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.orderId} className="border-b border-slate-800/40 hover-row">
                  <td
                    className={`px-4 py-2 font-medium uppercase ${
                      o.side === "buy" ? "text-[#00c278]" : "text-[#ea383b]"
                    }`}
                  >
                    {o.side}
                  </td>
                  <td className="px-4 py-2 text-right text-slate-200">
                    {Number(o.price).toFixed(2)}
                  </td>
                  <td className="px-4 py-2 text-right text-slate-200">
                    {Number(o.quantity).toFixed(2)}
                  </td>
                  <td className="px-4 py-2 text-right text-slate-400">
                    {Number(o.filled).toFixed(2)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      disabled={cancellingId === o.orderId}
                      onClick={() => handleCancel(o.orderId)}
                      className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 ui-transition disabled:opacity-50"
                    >
                      {cancellingId === o.orderId ? "…" : "Cancel"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
