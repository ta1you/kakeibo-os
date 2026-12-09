import type { AppData, Category, LoanPayment, Salary, Transaction, Transfer } from '../types'

export const UNALLOCATED_CATEGORY_ID = 'unallocated'

export const yen = (amount: number) =>
  `${Math.round(amount).toLocaleString('ja-JP')}円`

export const monthKey = (date: string) => date.slice(0, 7)

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

export const defaultCategories = (): Category[] => [
  { id: 'parents', name: '親への生活費', icon: '🏠', kind: 'regular', allocationMode: 'fixed', baseAllocation: 20000, targetBalance: 0, targetAmount: 0, deadline: '', carryover: false, initialBalance: 0, memo: '', archived: false, sortOrder: 0 },
  { id: 'insurance', name: '任意保険', icon: '🛡️', kind: 'regular', allocationMode: 'fixed', baseAllocation: 10000, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 1 },
  { id: 'gas', name: 'ガソリン代', icon: '⛽', kind: 'regular', allocationMode: 'target', baseAllocation: 0, targetBalance: 10000, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 2 },
  { id: 'bike-reserve', name: 'バイク予備費', icon: '🏍️', kind: 'regular', allocationMode: 'fixed', baseAllocation: 10000, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 3 },
  { id: 'bike-loan', name: 'バイクローン', icon: '🏍️', kind: 'regular', allocationMode: 'fixed', baseAllocation: 12600, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '毎月のローン返済予定額', archived: false, sortOrder: 4 },
  { id: 'pachinko', name: 'パチンコ', icon: '🎯', kind: 'regular', allocationMode: 'free', baseAllocation: 0, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 5 },
  { id: 'comiket', name: 'コミケ貯金', icon: '📚', kind: 'savings', allocationMode: 'scheduled', baseAllocation: 0, targetBalance: 0, targetAmount: 50000, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 6 },
  { id: 'snowboard', name: 'スノボ貯金', icon: '🏂', kind: 'savings', allocationMode: 'scheduled', baseAllocation: 0, targetBalance: 0, targetAmount: 80000, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 7 },
  { id: 'coins', name: '500円貯金', icon: '🪙', kind: 'coins', allocationMode: 'free', baseAllocation: 0, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 8 },
  { id: 'other', name: 'その他', icon: '✨', kind: 'regular', allocationMode: 'free', baseAllocation: 0, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '', archived: false, sortOrder: 9 },
  { id: UNALLOCATED_CATEGORY_ID, name: '未配分残高', icon: '🪙', kind: 'regular', allocationMode: 'free', baseAllocation: 0, targetBalance: 0, targetAmount: 0, deadline: '', carryover: true, initialBalance: 0, memo: '給料の未配分額を自動で加算し、翌月へ繰り越します。', archived: false, sortOrder: 10 },
]

export const migrateLoanCategory = (data: AppData): AppData => {
  if (data.categories.some((category) => category.id === 'bike-loan')) return data
  const loanCategory = defaultCategories().find((category) => category.id === 'bike-loan')!
  const categories = data.categories.map((category) =>
    category.sortOrder >= loanCategory.sortOrder
      ? { ...category, sortOrder: category.sortOrder + 1 }
      : category,
  )
  return {
    ...data,
    categories: [...categories, loanCategory],
    settings: {
      ...data.settings,
      loanCategoryId: data.settings.loanCategoryId === 'other' ? loanCategory.id : data.settings.loanCategoryId,
    },
  }
}

export const migrateUnallocatedCategory = (data: AppData): AppData => {
  if (data.categories.some((category) => category.id === UNALLOCATED_CATEGORY_ID)) return data
  const category = defaultCategories().find((item) => item.id === UNALLOCATED_CATEGORY_ID)!
  const sortOrder = Math.max(-1, ...data.categories.map((item) => item.sortOrder)) + 1
  return { ...data, categories: [...data.categories, { ...category, sortOrder }] }
}

export const migrateAppData = (data: AppData) =>
  migrateUnallocatedCategory(migrateLoanCategory(data))

export const LOAN_CONTRACT = {
  cashPrice: 767070,
  downPayment: 167070,
  principal: 600000,
  installmentFee: 161355,
  installmentTotal: 761355,
  totalCost: 928425,
} as const

export const LOAN_TERMS = {
  installments: 60,
  firstPayment: 17955,
  monthlyPayment: 12600,
  firstDueMonth: '2026-11',
} as const

const loanMonth = (installment: number) => {
  const [year, month] = LOAN_TERMS.firstDueMonth.split('-').map(Number)
  const date = new Date(year, month - 1 + installment - 1, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export const defaultLoanPayments = (): LoanPayment[] =>
  Array.from({ length: LOAN_TERMS.installments }, (_, index) => {
    const installment = index + 1
    const paid = installment === 1
    return {
      id: `loan-${installment}`,
      installment,
      dueMonth: loanMonth(installment),
      plannedAmount: installment === 1 ? LOAN_TERMS.firstPayment : LOAN_TERMS.monthlyPayment,
      paid,
      paidDate: paid ? '2026-11-01' : '',
      actualAmount: paid ? 17955 : 0,
      memo: '',
    }
  })

export const createInitialData = (): AppData => ({
  version: 1,
  categories: defaultCategories(),
  salaries: [],
  transactions: [],
  transfers: [],
  savingsGoals: [
    { categoryId: 'comiket', targetAmount: 50000, deadline: '', monthlyPlan: 0, memo: '' },
    { categoryId: 'snowboard', targetAmount: 80000, deadline: '', monthlyPlan: 0, memo: '' },
  ],
  loanPayments: defaultLoanPayments(),
  settings: {
    payday: 15,
    theme: 'light',
    loanInBudget: false,
    loanCategoryId: 'bike-loan',
    officialLoanBalance: null,
  },
})

export const balanceAt = (
  category: Category,
  salaries: Salary[],
  transactions: Transaction[],
  transfers: Transfer[],
  until = new Date().toISOString().slice(0, 10),
) => {
  const events: { date: string; delta: number }[] = []
  for (const salary of salaries) {
    if (salary.payDate <= until) events.push({ date: salary.payDate, delta: allocationFor(salary, category.id) })
  }
  for (const transaction of transactions) {
    if (transaction.categoryId === category.id && transaction.date <= until) {
      events.push({ date: transaction.date, delta: transaction.kind === 'income' ? transaction.amount : -transaction.amount })
    }
  }
  for (const transfer of transfers) {
    if (transfer.date <= until) {
      if (transfer.fromCategoryId === category.id) events.push({ date: transfer.date, delta: -transfer.amount })
      if (transfer.toCategoryId === category.id) events.push({ date: transfer.date, delta: transfer.amount })
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date))

  let balance = category.initialBalance
  let lastMonth = ''
  for (const event of events) {
    const eventMonth = monthKey(event.date)
    if (!category.carryover && lastMonth && eventMonth !== lastMonth) balance = 0
    balance += event.delta
    lastMonth = eventMonth
  }
  if (!category.carryover && lastMonth && monthKey(until) !== lastMonth) balance = 0
  return balance
}

export const totalAllocated = (allocations: Record<string, number>) =>
  Object.values(allocations).reduce((sum, amount) => sum + amount, 0)

export const unallocatedAmount = (salary: Salary) =>
  Math.max(0, salary.netAmount - totalAllocated(salary.allocations))

export const allocationFor = (salary: Salary, categoryId: string) =>
  categoryId === UNALLOCATED_CATEGORY_ID
    ? unallocatedAmount(salary)
    : salary.allocations[categoryId] ?? 0

export const suggestedAllocation = (
  category: Category,
  currentBalance: number,
  payDate: string,
  goalMonthlyPlan = 0,
) => {
  if (category.allocationMode === 'fixed') return category.baseAllocation
  if (category.allocationMode === 'target') return Math.max(0, category.targetBalance - currentBalance)
  if (category.allocationMode === 'scheduled') {
    if (goalMonthlyPlan > 0) return goalMonthlyPlan
    if (!category.deadline || category.targetAmount <= currentBalance) return 0
    const now = new Date(`${monthKey(payDate)}-01T00:00:00`)
    const deadline = new Date(`${category.deadline.slice(0, 7)}-01T00:00:00`)
    const months = Math.max(1, (deadline.getFullYear() - now.getFullYear()) * 12 + deadline.getMonth() - now.getMonth() + 1)
    return Math.ceil((category.targetAmount - currentBalance) / months)
  }
  return 0
}

export const ADJUSTMENT_PREFIX = 'adjust-'
// 残高調整は「支出」ではないので、支出の集計から除外する
export const isSpending = (transaction: Transaction) =>
  transaction.kind === 'expense' && !transaction.id.startsWith(ADJUSTMENT_PREFIX)

export const monthExpenseTotal = (transactions: Transaction[], month: string) =>
  transactions
    .filter((transaction) => isSpending(transaction) && monthKey(transaction.date) === month)
    .reduce((sum, transaction) => sum + transaction.amount, 0)

export const loanSummary = (payments: LoanPayment[]) => {
  const paidPayments = payments.filter((payment) => payment.paid)
  const nextPayment = payments.find((payment) => !payment.paid)
  const paidAmount = paidPayments.reduce((sum, payment) => sum + payment.actualAmount, 0)
  const plannedTotal = payments.reduce((sum, payment) => sum + payment.plannedAmount, 0)
  return {
    paidCount: paidPayments.length,
    remainingCount: payments.length - paidPayments.length,
    paidAmount,
    remainingAmount: Math.max(0, plannedTotal - paidAmount),
    nextPayment,
    progress: plannedTotal ? (paidAmount / plannedTotal) * 100 : 0,
    plannedTotal,
  }
}

export const categoryActivity = (
  categoryId: string,
  month: string,
  salaries: Salary[],
  transactions: Transaction[],
  transfers: Transfer[],
) => {
  const allocation = salaries
    .filter((salary) => salary.month === month)
    .reduce((sum, salary) => sum + allocationFor(salary, categoryId), 0)
  const income = transactions
    .filter((transaction) => transaction.categoryId === categoryId && transaction.kind === 'income' && monthKey(transaction.date) === month)
    .reduce((sum, transaction) => sum + transaction.amount, 0)
  const expenses = transactions
    .filter((transaction) => transaction.categoryId === categoryId && isSpending(transaction) && monthKey(transaction.date) === month)
    .reduce((sum, transaction) => sum + transaction.amount, 0)
  const transferIn = transfers
    .filter((transfer) => transfer.toCategoryId === categoryId && monthKey(transfer.date) === month)
    .reduce((sum, transfer) => sum + transfer.amount, 0)
  const transferOut = transfers
    .filter((transfer) => transfer.fromCategoryId === categoryId && monthKey(transfer.date) === month)
    .reduce((sum, transfer) => sum + transfer.amount, 0)
  return { allocation, income, expenses, transferIn, transferOut, change: allocation + income + transferIn - expenses - transferOut }
}

export const serializeBackup = (data: AppData) => JSON.stringify(data, null, 2)

export const parseBackup = (raw: string): AppData => {
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object') throw new Error('JSONの形式が正しくありません。')
  const data = parsed as Partial<AppData>
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  const isIntegerAmount = (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
  const isText = (value: unknown) => typeof value === 'string'
  const isDate = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  const validCategory = (value: unknown) =>
    isRecord(value) &&
    isText(value.id) &&
    isText(value.name) &&
    isText(value.icon) &&
    ['regular', 'savings', 'coins'].includes(String(value.kind)) &&
    ['fixed', 'free', 'target', 'scheduled'].includes(String(value.allocationMode)) &&
    isIntegerAmount(value.baseAllocation) &&
    isIntegerAmount(value.targetBalance) &&
    isIntegerAmount(value.targetAmount) &&
    isIntegerAmount(value.initialBalance) &&
    isText(value.deadline) &&
    typeof value.carryover === 'boolean' &&
    isText(value.memo) &&
    typeof value.archived === 'boolean' &&
    isIntegerAmount(value.sortOrder)
  const validSalary = (value: unknown) =>
    isRecord(value) &&
    isText(value.id) &&
    typeof value.month === 'string' && /^\d{4}-\d{2}$/.test(value.month) &&
    isDate(value.payDate) &&
    isIntegerAmount(value.netAmount) &&
    isText(value.memo) &&
    isRecord(value.allocations) &&
    Object.values(value.allocations).every(isIntegerAmount) &&
    isText(value.createdAt) &&
    isText(value.updatedAt)
  const validTransaction = (value: unknown) =>
    isRecord(value) &&
    isText(value.id) &&
    isText(value.categoryId) &&
    ['income', 'expense'].includes(String(value.kind)) &&
    isIntegerAmount(value.amount) &&
    Number(value.amount) > 0 &&
    isDate(value.date) &&
    isText(value.title) &&
    isText(value.memo) &&
    isText(value.createdAt) &&
    isText(value.updatedAt)
  const validTransfer = (value: unknown) =>
    isRecord(value) &&
    isText(value.id) &&
    isText(value.fromCategoryId) &&
    isText(value.toCategoryId) &&
    value.fromCategoryId !== value.toCategoryId &&
    isIntegerAmount(value.amount) &&
    Number(value.amount) > 0 &&
    isDate(value.date) &&
    isText(value.memo) &&
    isText(value.createdAt)
  const validGoal = (value: unknown) =>
    isRecord(value) &&
    isText(value.categoryId) &&
    isIntegerAmount(value.targetAmount) &&
    isText(value.deadline) &&
    isIntegerAmount(value.monthlyPlan) &&
    isText(value.memo)
  const validPayment = (value: unknown) =>
    isRecord(value) &&
    isText(value.id) &&
    Number.isInteger(value.installment) &&
    Number(value.installment) >= 1 &&
    Number(value.installment) <= 60 &&
    typeof value.dueMonth === 'string' && /^\d{4}-\d{2}$/.test(value.dueMonth) &&
    isIntegerAmount(value.plannedAmount) &&
    typeof value.paid === 'boolean' &&
    isText(value.paidDate) &&
    isIntegerAmount(value.actualAmount) &&
    (!value.paid || Number(value.actualAmount) > 0) &&
    isText(value.memo)
  const validSettings = isRecord(data.settings) &&
    Number.isInteger(data.settings.payday) &&
    Number(data.settings.payday) >= 1 &&
    Number(data.settings.payday) <= 28 &&
    ['light', 'dark'].includes(String(data.settings.theme)) &&
    typeof data.settings.loanInBudget === 'boolean' &&
    isText(data.settings.loanCategoryId) &&
    (data.settings.officialLoanBalance === null || isIntegerAmount(data.settings.officialLoanBalance))
  const payments = Array.isArray(data.loanPayments) ? data.loanPayments : []
  const installments = payments.filter(isRecord).map((payment) => payment.installment)
  if (
    data.version !== 1 ||
    !Array.isArray(data.categories) || !data.categories.every(validCategory) ||
    !Array.isArray(data.salaries) || !data.salaries.every(validSalary) ||
    !Array.isArray(data.transactions) || !data.transactions.every(validTransaction) ||
    !Array.isArray(data.transfers) || !data.transfers.every(validTransfer) ||
    !Array.isArray(data.savingsGoals) || !data.savingsGoals.every(validGoal) ||
    payments.length !== 60 || !payments.every(validPayment) ||
    new Set(installments).size !== 60 ||
    installments.some((number, index) => number !== index + 1) ||
    !validSettings
  ) {
    throw new Error('バックアップのバージョンまたはデータ項目が正しくありません。')
  }
  const restored = data as AppData
  const categoryIds = new Set(restored.categories.map((category) => category.id))
  const unique = (values: string[]) => new Set(values).size === values.length
  if (
    !unique(restored.categories.map((category) => category.id)) ||
    !unique(restored.salaries.map((salary) => salary.id)) ||
    !unique(restored.salaries.map((salary) => salary.month)) ||
    !unique(restored.transactions.map((transaction) => transaction.id)) ||
    !unique(restored.transfers.map((transfer) => transfer.id)) ||
    !unique(restored.savingsGoals.map((goal) => goal.categoryId)) ||
    !unique(restored.loanPayments.map((payment) => payment.id)) ||
    restored.salaries.some((salary) => Object.keys(salary.allocations).some((id) => !categoryIds.has(id))) ||
    restored.transactions.some((transaction) => !categoryIds.has(transaction.categoryId)) ||
    restored.transfers.some((transfer) => !categoryIds.has(transfer.fromCategoryId) || !categoryIds.has(transfer.toCategoryId)) ||
    restored.savingsGoals.some((goal) => !categoryIds.has(goal.categoryId)) ||
    !categoryIds.has(restored.settings.loanCategoryId)
  ) {
    throw new Error('バックアップ内で項目IDが重複しているか、参照先が存在しません。')
  }
  return restored
}

export const isValidIntegerAmount = (value: string) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
