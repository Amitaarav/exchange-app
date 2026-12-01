
export const AskTable = ({
  asks,
  onSelectPrice,
}: {
  asks: [string, string][];
  onSelectPrice?: (price: string) => void;
}) => {
  let currentTotal = 0;
  const relevantAsks = asks.slice(0, 14);
  const asksWithTotal: [string, string, number][] = relevantAsks.map(([price, quantity]) => [
    price,
    quantity,
    (currentTotal += Number(quantity)),
  ]);
  const maxTotal = relevantAsks.reduce((acc, [_, quantity]) => acc + Number(quantity), 0);
  asksWithTotal.reverse();

  return (
    <div className="flex flex-col">
      {asksWithTotal.map(([price, quantity, total]) => (
        <Ask
          maxTotal={maxTotal}
          key={price}
          price={price}
          quantity={quantity}
          total={total}
          onSelectPrice={onSelectPrice}
        />
      ))}
    </div>
  );
};

function Ask({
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
          background: "rgba(234, 56, 59, 0.16)",
          transformOrigin: "right",
          transform: `scaleX(${ratio})`,
        }}
      />
      <div className="relative z-10 flex justify-between text-xs w-full leading-5">
        <span className="text-[#ea383b] font-medium">{Number(price).toFixed(2)}</span>
        <span className="text-slate-200">{Number(quantity).toFixed(2)}</span>
        <span className="text-slate-400">{total.toFixed(2)}</span>
      </div>
    </div>
  );
}