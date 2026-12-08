export const CASH_DENOMINATIONS = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1] as const

export const cashSubtotal = (denomination: number, count: string) => {
  if (!count) return 0n
  if (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count))) return null
  return BigInt(denomination) * BigInt(count)
}

export const totalCashAmount = (counts: Record<number, string>): number | null => {
  const total = CASH_DENOMINATIONS.reduce((sum, denomination) => {
    const subtotal = cashSubtotal(denomination, counts[denomination] ?? '')
    return sum === null || subtotal === null ? null : sum + subtotal
  }, 0n as bigint | null)

  if (total === null || total > BigInt(Number.MAX_SAFE_INTEGER)) return null
  return Number(total)
}
