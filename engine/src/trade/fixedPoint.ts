/**
 * Fixed-point arithmetic using BigInt (1e8 scale) to eliminate IEEE-754
 * floating-point drift in order matching and balance accounting.
 */
export const DECIMALS = 8;
export const SCALE = BigInt(10 ** DECIMALS); // 100_000_000n

export function toScaled(value: number | string): bigint {
    const str = typeof value === "number" ? value.toFixed(DECIMALS) : value.trim();
    if (!str || Number.isNaN(Number(str))) {
        throw new Error(`Invalid numeric value: ${value}`);
    }

    const negative = str.startsWith("-");
    const unsigned = negative ? str.slice(1) : str;
    const [intPart = "0", fracPart = ""] = unsigned.split(".");

    const paddedFrac = (fracPart + "0".repeat(DECIMALS)).slice(0, DECIMALS);
    const scaled = BigInt(intPart || "0") * SCALE + BigInt(paddedFrac);
    return negative ? -scaled : scaled;
}

export function fromScaled(amount: bigint): number {
    return Number(amount) / Number(SCALE);
}

/**
 * Multiplies two scaled values (e.g. price * quantity) and divides back by SCALE.
 */
export function mulScaled(a: bigint, b: bigint): bigint {
    return (a * b) / SCALE;
}

export function addNumbersExact(a: number, b: number): number {
    return fromScaled(toScaled(a) + toScaled(b));
}

export function subNumbersExact(a: number, b: number): number {
    return fromScaled(toScaled(a) - toScaled(b));
}

export function mulNumbersExact(a: number, b: number): number {
    return fromScaled(mulScaled(toScaled(a), toScaled(b)));
}
