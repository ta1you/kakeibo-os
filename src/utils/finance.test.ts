import { describe, expect, it } from 'vitest'
import {
  balanceAt,
  createInitialData,
  defaultCategories,
  defaultLoanPayments,
  LOAN_CONTRACT,
  migrateAppData,
  migrateLoanCategory,
  loanSummary,
  monthExpenseTotal,
  parseBackup,
  serializeBackup,
  suggestedAllocation,
  totalAllocated,
  UNALLOCATED_CATEGORY_ID,
} from './finance'
import type { Salary, Transaction, Transfer } from '../types'

describe('salary allocation calculations', () => {
  it('calculates the allocated total and remaining salary without mixing expenses', () => {
    const allocations = {
      parents: 20000,
      insurance: 10000,
      gas: 5000,
      'bike-reserve': 10000,
      'bike-loan': 12600,
      pachinko: 20000,
      comiket: 10000,
      other: 19328,
    }

    expect(totalAllocated(allocations)).toBe(106928)
    expect(106928 - totalAllocated(allocations)).toBe(0)
    expect(106928 - totalAllocated({ ...allocations, other: 40000 })).toBe(-20672)
    expect(monthExpenseTotal([], '2026-12')).toBe(0)
  })

  it('tops gasoline back up to its target only by the missing amount', () => {
    const gas = defaultCategories().find((category) => category.id === 'gas')!

    expect(suggestedAllocation(gas, 5000, '2026-12-15')).toBe(5000)
    expect(suggestedAllocation(gas, 10000, '2026-12-15')).toBe(0)
    expect(suggestedAllocation(gas, 12000, '2026-12-15')).toBe(0)
  })
})

describe('ledger calculations', () => {
  it('carries unallocated salary money forward and subtracts spending from that balance', () => {
    const categories = defaultCategories()
    const unallocated = categories.find((category) => category.id === UNALLOCATED_CATEGORY_ID)!
    const salaries: Salary[] = [
      {
        id: 'salary-nov',
        month: '2026-11',
        payDate: '2026-11-15',
        netAmount: 50000,
        memo: '',
        allocations: { parents: 20000, gas: 10000 },
        createdAt: '2026-11-15T00:00:00.000Z',
        updatedAt: '2026-11-15T00:00:00.000Z',
      },
      {
        id: 'salary-dec',
        month: '2026-12',
        payDate: '2026-12-15',
        netAmount: 60000,
        memo: '',
        allocations: { parents: 20000 },
        createdAt: '2026-12-15T00:00:00.000Z',
        updatedAt: '2026-12-15T00:00:00.000Z',
      },
    ]
    const expense: Transaction = {
      id: 'unallocated-expense',
      categoryId: UNALLOCATED_CATEGORY_ID,
      kind: 'expense',
      amount: 25000,
      date: '2026-12-20',
      title: '自由支出',
      memo: '',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    }

    expect(balanceAt(unallocated, salaries, [], [], '2026-11-30')).toBe(20000)
    expect(balanceAt(unallocated, salaries, [expense], [], '2026-12-31')).toBe(35000)
    expect(balanceAt(unallocated, salaries, [expense], [], '2027-01-31')).toBe(35000)
  })

  it('moves money between categories without changing total balance or spending', () => {
    const categories = defaultCategories()
    const gas = { ...categories.find((category) => category.id === 'gas')!, initialBalance: 6000 }
    const comiket = { ...categories.find((category) => category.id === 'comiket')!, initialBalance: 15000 }
    const transfer: Transfer = {
      id: 'transfer-1',
      fromCategoryId: gas.id,
      toCategoryId: comiket.id,
      amount: 3000,
      date: '2026-12-01',
      memo: '',
      createdAt: '2026-12-01T00:00:00.000Z',
    }

    const before = balanceAt(gas, [], [], []) + balanceAt(comiket, [], [], [])
    const after = balanceAt(gas, [], [], [transfer]) + balanceAt(comiket, [], [], [transfer])
    expect(balanceAt(gas, [], [], [transfer])).toBe(3000)
    expect(balanceAt(comiket, [], [], [transfer])).toBe(18000)
    expect(after).toBe(before)
    expect(monthExpenseTotal([], '2026-12')).toBe(0)
    expect(gas.baseAllocation).toBe(0)
  })

  it('carries balances into later months once and resets non-carryover categories', () => {
    const carry = { ...defaultCategories()[1], initialBalance: 10000 }
    const noCarry = { ...defaultCategories()[0], initialBalance: 10000 }
    const expense: Transaction = {
      id: 'expense-1',
      categoryId: carry.id,
      kind: 'expense',
      amount: 2000,
      date: '2026-12-10',
      title: '支出',
      memo: '',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    }
    const salary: Salary = {
      id: 'salary-1',
      month: '2026-12',
      payDate: '2026-12-15',
      netAmount: 10000,
      memo: '',
      allocations: { [carry.id]: 3000, [noCarry.id]: 1000 },
      createdAt: '2026-12-15T00:00:00.000Z',
      updatedAt: '2026-12-15T00:00:00.000Z',
    }

    expect(balanceAt(carry, [salary], [expense], [], '2027-01-15')).toBe(11000)
    expect(balanceAt(carry, [salary], [expense], [], '2027-01-15')).toBe(11000)
    expect(balanceAt(noCarry, [salary], [], [], '2027-01-15')).toBe(0)
  })
})

describe('loan schedule and JSON backup', () => {
  it('creates the exact 60-payment schedule and initial paid status', () => {
    const payments = defaultLoanPayments()
    const summary = loanSummary(payments)

    expect(LOAN_CONTRACT).toEqual({
      cashPrice: 767070,
      downPayment: 167070,
      principal: 600000,
      installmentFee: 161355,
      installmentTotal: 761355,
      totalCost: 928425,
    })
    expect(LOAN_CONTRACT.cashPrice).toBe(LOAN_CONTRACT.downPayment + LOAN_CONTRACT.principal)
    expect(LOAN_CONTRACT.installmentTotal).toBe(LOAN_CONTRACT.principal + LOAN_CONTRACT.installmentFee)
    expect(LOAN_CONTRACT.totalCost).toBe(LOAN_CONTRACT.downPayment + LOAN_CONTRACT.installmentTotal)
    expect(payments).toHaveLength(60)
    expect(payments.reduce((sum, payment) => sum + payment.plannedAmount, 0)).toBe(761355)
    expect(payments[0]).toMatchObject({ dueMonth: '2026-11', plannedAmount: 17955, paid: true })
    expect(payments[1]).toMatchObject({ dueMonth: '2026-12', plannedAmount: 12600, paid: false })
    expect(payments[59]).toMatchObject({ dueMonth: '2031-10', plannedAmount: 12600 })
    expect(summary.paidCount).toBe(1)
    expect(summary.nextPayment?.installment).toBe(2)
    expect(summary.remainingAmount).toBe(743400)
  })

  it('round-trips the complete app state and rejects malformed backup files', () => {
    const data = createInitialData()
    const restored = parseBackup(serializeBackup(data))

    expect(restored).toEqual(data)
    expect(() => parseBackup('{"version":1}')).toThrow()
    expect(() => parseBackup(JSON.stringify({ ...data, loanPayments: [] }))).toThrow()
    expect(() => parseBackup(JSON.stringify({
      ...data,
      transfers: [{ ...data.transfers[0], fromCategoryId: 'missing-category' }],
    }))).toThrow()
  })

  it('adds the new loan allocation category to older saved data without duplicating it', () => {
    const data = createInitialData()
    data.categories = data.categories
      .filter((category) => category.id !== 'bike-loan')
      .map((category) => category.sortOrder > 4 ? { ...category, sortOrder: category.sortOrder - 1 } : category)
    data.settings.loanCategoryId = 'other'

    const migrated = migrateLoanCategory(data)
    const loanCategory = migrated.categories.find((category) => category.id === 'bike-loan')

    expect(loanCategory).toMatchObject({
      name: 'バイクローン',
      allocationMode: 'fixed',
      baseAllocation: 12600,
      carryover: true,
    })
    expect(migrated.settings.loanCategoryId).toBe('bike-loan')
    expect(migrateLoanCategory(migrated).categories.filter((category) => category.id === 'bike-loan')).toHaveLength(1)
  })

  it('migrates older data with a carryover balance for unallocated salary money', () => {
    const data = createInitialData()
    data.categories = data.categories.filter((category) => category.id !== UNALLOCATED_CATEGORY_ID)

    const migrated = migrateAppData(data)
    const category = migrated.categories.find((item) => item.id === UNALLOCATED_CATEGORY_ID)

    expect(category).toMatchObject({
      name: '未配分残高',
      carryover: true,
      archived: false,
    })
    expect(migrateAppData(migrated).categories.filter((item) => item.id === UNALLOCATED_CATEGORY_ID)).toHaveLength(1)
  })
})
