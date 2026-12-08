import { describe, expect, it } from 'vitest'
import { totalCashAmount } from './cash'

describe('cash denomination calculator', () => {
  it('totals the entered bill and coin counts exactly', () => {
    expect(totalCashAmount({
      10000: '0',
      5000: '0',
      1000: '',
      500: '10',
      100: '7',
      50: '7',
      10: '27',
      5: '4',
      1: '12',
    })).toBe(6352)
  })

  it('rejects invalid counts and totals beyond safe integer precision', () => {
    expect(totalCashAmount({ 500: '-1' })).toBeNull()
    expect(totalCashAmount({ 10000: '900719925474100' })).toBeNull()
  })
})
