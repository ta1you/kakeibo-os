export type AllocationMode = 'fixed' | 'free' | 'target' | 'scheduled'
export type TransactionKind = 'income' | 'expense'
export type CategoryKind = 'regular' | 'savings' | 'coins'

export interface Category {
  id: string
  name: string
  icon: string
  kind: CategoryKind
  allocationMode: AllocationMode
  baseAllocation: number
  targetBalance: number
  targetAmount: number
  deadline: string
  carryover: boolean
  initialBalance: number
  memo: string
  archived: boolean
  sortOrder: number
}

export interface Salary {
  id: string
  month: string
  payDate: string
  netAmount: number
  memo: string
  allocations: Record<string, number>
  createdAt: string
  updatedAt: string
}

export interface Transaction {
  id: string
  categoryId: string
  kind: TransactionKind
  amount: number
  date: string
  title: string
  memo: string
  createdAt: string
  updatedAt: string
}

export interface Transfer {
  id: string
  fromCategoryId: string
  toCategoryId: string
  amount: number
  date: string
  memo: string
  createdAt: string
}

export interface LoanPayment {
  id: string
  installment: number
  dueMonth: string
  plannedAmount: number
  paid: boolean
  paidDate: string
  actualAmount: number
  memo: string
}

export interface SavingsGoal {
  categoryId: string
  targetAmount: number
  deadline: string
  monthlyPlan: number
  memo: string
}

export interface AppSettings {
  payday: number
  theme: 'light' | 'dark'
  loanInBudget: boolean
  loanCategoryId: string
  officialLoanBalance: number | null
}

export interface AppData {
  version: 1
  categories: Category[]
  salaries: Salary[]
  transactions: Transaction[]
  transfers: Transfer[]
  savingsGoals: SavingsGoal[]
  loanPayments: LoanPayment[]
  settings: AppSettings
}
