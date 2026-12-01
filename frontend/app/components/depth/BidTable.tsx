
export const BidTable = ({
  bids,
  onSelectPrice,
}: {
  bids: [string, string][];
  onSelectPrice?: (price: string) => void;
}) => {
  let currentTotal = 0;
  const relevantBids = bids.slice(0, 14);
  const bidsWithTotal: [string, string, number][] = relevantBids.map(([price, quantity]) => [
    price,
    quantity,
    (currentTotal += Number(quantity)),
  ]);
  const maxTotal = relevantBids.reduce((acc, [_, quantity]) => acc + Number(quantity), 0);

  return (
    <div className="flex flex-col">
      {bidsWithTotal.map(([price, quantity, total]) => (
        <Bid
          maxTotal={maxTotal}
          total={total}
          key={price}
          price={price}
          quantity={quantity}
          onSelectPrice={onSelectPrice}
        />
      ))}
    </div>
  );
};

function Bid({
  price,
  quantity,
  total,
  maxTotal,
  onSelectPrice,
}: {
  price: string;
  quantity: string;
  total: number;
  maxTotal: number;
  onSelectPrice?: (price: string) => void;
}) {
  const ratio = maxTotal > 0 ? Math.min(1, total / maxTotal) : 0;

  return (
    <div
      onClick={() => onSelectPrice?.(price)}
      className="relative flex w-full overflow-hidden px-3 py-0.5 cursor-pointer hover-row tabular-nums"
    >
      <div
        className="depth-bar absolute inset-y-0 right-0 w-full pointer-events-none"
        style={{
          background: "rgba(0, 194, 120, 0.16)",
          transformOrigin: "right",
          transform: `scaleX(${ratio})`,
        }}
      />
      <div className="relative z-10 flex justify-between text-xs w-full leading-5">
        <span className="text-[#00c278] font-medium">{Number(price).toFixed(2)}</span>
        <span className="text-slate-200">{Number(quantity).toFixed(2)}</span>
        <span className="text-slate-400">{total.toFixed(2)}</span>
      </div>
    </div>
  );
}
