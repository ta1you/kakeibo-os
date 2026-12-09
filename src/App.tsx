import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BarChart3, Bike, Check, ChevronDown, CircleDollarSign,
  Coins, Download, FileUp, Gauge, House, LayoutDashboard, Moon, Plus, Search, Settings, Shield,
  Sun, Target, Trash2, Wallet, X,
} from 'lucide-react'
import CashDenominationCalculator from './components/CashDenominationCalculator'
import { loadData, replaceData, saveData } from './services/storage'
import type { AppData, Category, CategoryKind, LoanPayment, Salary, Transaction, Transfer } from './types'
import {
  allocationFor, balanceAt, categoryActivity, createInitialData, isValidIntegerAmount, loanSummary, monthExpenseTotal,
  ADJUSTMENT_PREFIX, isSpending, LOAN_CONTRACT, migrateAppData, monthKey, newId, parseBackup, serializeBackup, suggestedAllocation, totalAllocated,
  UNALLOCATED_CATEGORY_ID, yen,
} from './utils/finance'
import './App.css'

const AnalyticsCharts = lazy(() => import('./components/AnalyticsCharts'))
type Page = 'home' | 'salary' | 'categories' | 'transfers' | 'expenses' | 'analytics' | 'savings' | 'loan' | 'settings'

interface BackupFileHandle {
  createWritable: () => Promise<{
    write: (contents: string) => Promise<void>
    close: () => Promise<void>
    abort: () => Promise<void>
  }>
}

interface WindowWithSavePicker extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: { description: string; accept: Record<string, string[]> }[]
  }) => Promise<BackupFileHandle>
}

const navigation: { id: Page; label: string; icon: typeof House }[] = [
  { id: 'home', label: 'ホーム', icon: LayoutDashboard },
  { id: 'salary', label: '給料・配分', icon: CircleDollarSign },
  { id: 'categories', label: '項目管理', icon: Wallet },
  { id: 'transfers', label: 'お金の移動', icon: ArrowLeftRight },
  { id: 'expenses', label: '入出金履歴', icon: ArrowDownLeft },
  { id: 'analytics', label: 'グラフ・分析', icon: BarChart3 },
  { id: 'savings', label: '貯金管理', icon: Target },
  { id: 'loan', label: 'バイクローン', icon: Bike },
  { id: 'settings', label: '設定・バックアップ', icon: Settings },
]

const palette = ['#4978f5', '#16a686', '#f3a94d', '#9373e8', '#eb7188', '#40a9c5', '#92ad47', '#d38c57', '#7b879b']
const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const thisMonth = () => today().slice(0, 7)
const BACKUP_KEY = 'kakeibo-os-last-backup'
const BACKUP_REMIND_DAYS = 14
const readLastBackup = () => {
  try { return localStorage.getItem(BACKUP_KEY) ?? '' } catch { return '' }
}
const daysSince = (date: string) => Math.floor((new Date(`${today()}T00:00:00`).getTime() - new Date(`${date}T00:00:00`).getTime()) / 86400000)
// スマホ下メニューに常時出す項目（残りは「その他」にまとめる）
const MOBILE_MAIN_PAGES: Page[] = ['home', 'expenses', 'salary', 'categories']
const nextPayday = (day: number) => {
  const now = new Date()
  let date = new Date(now.getFullYear(), now.getMonth(), day)
  if (date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) date = new Date(now.getFullYear(), now.getMonth() + 1, day)
  return date.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })
}
const inputAmount = (value: string) => (isValidIntegerAmount(value) ? Number(value) : 0)
const shortDate = (date: string) => date ? new Date(`${date}T00:00:00`).toLocaleDateString('ja-JP', { month: 'short', day: 'numeric' }) : '—'
const labelMode = (mode: Category['allocationMode']) => ({ fixed: '固定金額', free: '自由入力', target: '目標残高補充', scheduled: '目標積立' })[mode]

const readInitial = () => {
  try {
    return { data: loadData(), error: '' }
  } catch (error) {
    return { data: createInitialData(), error: error instanceof Error ? error.message : '保存データを読み込めませんでした。' }
  }
}

function App() {
  const [initial] = useState(readInitial)
  const [data, setData] = useState<AppData>(initial.data)
  const [safeToSave, setSafeToSave] = useState(!initial.error)
  const [loadError, setLoadError] = useState(initial.error)
  const [page, setPage] = useState<Page>('home')
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const backupFileInput = useRef<HTMLInputElement>(null)
  const [month, setMonth] = useState(thisMonth())
  const [lastBackup, setLastBackup] = useState(readLastBackup)
  const [moreOpen, setMoreOpen] = useState(false)
  const [adjustTarget, setAdjustTarget] = useState('')
  const [analyticsCategoryId, setAnalyticsCategoryId] = useState('all')
  const [expenseMonth, setExpenseMonth] = useState(thisMonth())
  const [notice, setNotice] = useState('')
  const [expenseSearch, setExpenseSearch] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('all')
  const [editingTransactionId, setEditingTransactionId] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [salaryMonth, setSalaryMonth] = useState(thisMonth())
  const [salaryDate, setSalaryDate] = useState(`${thisMonth()}-${String(data.settings.payday).padStart(2, '0')}`)
  const [salaryAmount, setSalaryAmount] = useState('')
  const [salaryMemo, setSalaryMemo] = useState('')
  const [editingSalaryId, setEditingSalaryId] = useState('')
  const [allocationDraft, setAllocationDraft] = useState<Record<string, number>>({})
  const [transactionDraft, setTransactionDraft] = useState({ categoryId: UNALLOCATED_CATEGORY_ID, kind: 'expense' as 'income' | 'expense', amount: '', date: today(), title: '', memo: '' })
  const [transferDraft, setTransferDraft] = useState({ fromCategoryId: 'gas', toCategoryId: 'comiket', amount: '', date: today(), memo: '' })
  const [categoryDraft, setCategoryDraft] = useState({
    id: '', name: '', icon: '✨', kind: 'regular' as CategoryKind, allocationMode: 'free' as Category['allocationMode'],
    baseAllocation: '0', targetBalance: '0', targetAmount: '0', deadline: '', initialBalance: '0',
    carryover: true, memo: '', sortOrder: '0',
  })
  const [goalDraft, setGoalDraft] = useState({ categoryId: 'comiket', targetAmount: '50000', deadline: '', monthlyPlan: '0', memo: '' })

  useEffect(() => {
    if (!safeToSave) return
    try {
      saveData(data)
    } catch (error) {
      console.error('家計データを保存できませんでした。', error)
      setNotice('ブラウザへの保存に失敗しました。空き容量とプライバシー設定を確認してください。')
    }
  }, [data, safeToSave])

  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.theme
  }, [data.settings.theme])

  useEffect(() => {
    if (page !== 'salary' || editingSalaryId) return
    const saved = data.salaries.find((salary) => salary.month === salaryMonth)
    const allocationCategories = data.categories.filter((category) => category.id !== UNALLOCATED_CATEGORY_ID)
    setAllocationDraft(saved ? Object.fromEntries(allocationCategories.map((category) => [category.id, saved.allocations[category.id] ?? 0])) : Object.fromEntries(allocationCategories.map((category) => {
      const goal = data.savingsGoals.find((item) => item.categoryId === category.id)
      return [category.id, suggestedAllocation(category, balanceAt(category, data.salaries, data.transactions, data.transfers), `${salaryMonth}-01`, goal?.monthlyPlan)]
    })))
    setSalaryAmount(saved ? String(saved.netAmount) : '')
    setSalaryDate(saved?.payDate ?? `${salaryMonth}-${String(data.settings.payday).padStart(2, '0')}`)
    setSalaryMemo(saved?.memo ?? '')
  }, [salaryMonth, page, editingSalaryId, data.salaries, data.categories, data.savingsGoals, data.transactions, data.transfers, data.settings.payday])

  const activeCategories = useMemo(
    () => data.categories.filter((category) => !category.archived).sort((a, b) => a.sortOrder - b.sortOrder),
    [data.categories],
  )
  const categoryById = (id: string) => data.categories.find((category) => category.id === id)
  const categoryBalance = (category: Category) => balanceAt(category, data.salaries, data.transactions, data.transfers)
  const currentSalary = data.salaries.find((salary) => salary.month === month)
  const currentAllocated = currentSalary ? totalAllocated(currentSalary.allocations) : 0
  const currentIncome = currentSalary?.netAmount ?? 0
  const unallocatedBalance = categoryById(UNALLOCATED_CATEGORY_ID)
    ? categoryBalance(categoryById(UNALLOCATED_CATEGORY_ID)!)
    : 0
  const currentExpenses = monthExpenseTotal(data.transactions, month)
  const totalBalance = activeCategories
    .filter((category) => category.kind !== 'coins')
    .reduce((sum, category) => sum + categoryBalance(category), 0)
  const coinSavingsBalance = activeCategories
    .filter((category) => category.kind === 'coins')
    .reduce((sum, category) => sum + categoryBalance(category), 0)
  const totalIn = data.transactions.filter((item) => item.kind === 'income' && monthKey(item.date) === month).reduce((sum, item) => sum + item.amount, 0)
  const totalOut = data.transactions.filter((item) => isSpending(item) && monthKey(item.date) === month).reduce((sum, item) => sum + item.amount, 0)
  const loan = loanSummary(data.loanPayments)
  const recent = [
    ...data.salaries.map((item) => ({ id: item.id, date: item.payDate, title: '給料を登録', detail: item.memo || '手取り給与', amount: item.netAmount, kind: 'income' as const })),
    ...data.transactions.map((item) => ({ id: item.id, date: item.date, title: item.title, detail: categoryById(item.categoryId)?.name ?? '不明な項目', amount: item.amount, kind: item.kind })),
    ...data.transfers.map((item) => ({ id: item.id, date: item.date, title: '項目間移動', detail: `${categoryById(item.fromCategoryId)?.name ?? '?'} → ${categoryById(item.toCategoryId)?.name ?? '?'}`, amount: item.amount, kind: 'transfer' as const })),
    ...data.loanPayments.filter((item) => item.paid).map((item) => ({ id: item.id, date: item.paidDate, title: 'バイクローン返済', detail: `${item.installment}回目`, amount: item.actualAmount, kind: 'expense' as const })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  const homeAllocation = activeCategories.map((category) => ({
    name: category.name,
    value: currentSalary ? allocationFor(currentSalary, category.id) : 0,
  })).filter((item) => item.value > 0)
  const homeSpending = activeCategories.map((category) => ({
    name: category.name,
    value: data.transactions
      .filter((item) => isSpending(item) && item.categoryId === category.id && monthKey(item.date) === month)
      .reduce((sum, item) => sum + item.amount, 0),
  })).filter((item) => item.value > 0)
  const homeTrend = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(`${month}-01T00:00:00`)
    date.setMonth(date.getMonth() - (5 - index))
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    return { month: `${key.slice(5)}月`, spending: monthExpenseTotal(data.transactions, key) }
  })

  const setDataAndNotice = (next: AppData, message: string) => {
    setData(next)
    setSafeToSave(true)
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3500)
  }

  const setTheme = (theme: AppData['settings']['theme']) =>
    setData((current) => ({ ...current, settings: { ...current.settings, theme } }))

  const updateLoanExpense = (payments: LoanPayment[], enabled = data.settings.loanInBudget, categoryId = data.settings.loanCategoryId) => {
    const loanTransactions = enabled
      ? payments.filter((payment) => payment.paid).map((payment) => ({
        id: `loanpayment-${payment.id}`,
        categoryId,
        kind: 'expense' as const,
        amount: payment.actualAmount,
        date: payment.paidDate || `${payment.dueMonth}-01`,
        title: `バイクローン返済 ${payment.installment}回目`,
        memo: 'ローン返済画面から自動反映',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }))
      : []
    const transactions = data.transactions.filter((item) => !item.id.startsWith('loanpayment-'))
    return [...transactions, ...loanTransactions]
  }

  const submitSalary = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isValidIntegerAmount(salaryAmount)) return setNotice('手取り金額は0円以上の整数で入力してください。')
    const amount = inputAmount(salaryAmount)
    const allocated = totalAllocated(allocationDraft)
    if (allocated > amount) return setNotice('配分合計が手取り金額を超えています。金額を調整してください。')
    const editing = data.salaries.find((salary) => salary.id === editingSalaryId)
    if (editingSalaryId && !editing) return setNotice('編集対象の給料データが見つかりません。履歴を再読み込みしてください。')
    const existing = data.salaries.find((salary) => salary.month === salaryMonth && salary.id !== editingSalaryId)
    if (editing && existing) return setNotice(`${salaryMonth}の給料履歴はすでにあります。別の対象年月を選んでください。`)
    if (!window.confirm(`${salaryMonth}の給料 ${yen(amount)}、配分 ${yen(allocated)} を${editing ? '更新' : '登録'}しますか？`)) return
    const timestamp = new Date().toISOString()
    const salary: Salary = {
      id: editing?.id ?? existing?.id ?? newId(), month: salaryMonth, payDate: salaryDate, netAmount: amount, memo: salaryMemo,
      allocations: { ...allocationDraft }, createdAt: editing?.createdAt ?? existing?.createdAt ?? timestamp, updatedAt: timestamp,
    }
    const salaries = editing
      ? data.salaries.map((item) => item.id === editing.id ? salary : item)
      : [...data.salaries.filter((item) => item.month !== salaryMonth), salary]
    setDataAndNotice({ ...data, salaries }, editing ? '給料・配分履歴を更新しました。' : '給料と配分を保存しました。')
    setEditingSalaryId('')
  }

  const editSalary = (salary: Salary) => {
    setEditingSalaryId(salary.id)
    setSalaryMonth(salary.month)
    setSalaryDate(salary.payDate)
    setSalaryAmount(String(salary.netAmount))
    setSalaryMemo(salary.memo)
    setAllocationDraft({ ...salary.allocations })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteSalary = (salary: Salary) => {
    if (!window.confirm(`${salary.month}の給料・配分履歴を削除しますか？項目残高も再計算されます。支出や移動履歴は削除されません。`)) return
    setDataAndNotice({ ...data, salaries: data.salaries.filter((item) => item.id !== salary.id) }, '給料・配分履歴を削除しました。')
    if (editingSalaryId === salary.id) setEditingSalaryId('')
  }

  const copyPreviousAllocation = () => {
    const previous = new Date(`${salaryMonth}-01T00:00:00`)
    previous.setMonth(previous.getMonth() - 1)
    const key = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`
    const saved = data.salaries.find((salary) => salary.month === key)
    if (!saved) return setNotice('前月の配分データがありません。')
    setAllocationDraft({ ...saved.allocations })
    setNotice(`${key}の配分をコピーしました。`)
  }

  const submitTransaction = (event: FormEvent<HTMLFormElement>, forcedKind?: 'income' | 'expense', forcedCategoryId?: string) => {
    event.preventDefault()
    const categoryId = forcedCategoryId ?? transactionDraft.categoryId
    const { amount, date, title, memo } = transactionDraft
    const kind = forcedKind ?? transactionDraft.kind
    if (!isValidIntegerAmount(amount) || inputAmount(amount) <= 0) return setNotice('金額は1円以上の整数で入力してください。')
    if (!categoryById(categoryId)) return setNotice('項目を選択してください。')
    const existing = page === 'expenses' ? data.transactions.find((item) => item.id === editingTransactionId) : undefined
    const availableBalance = balanceAt(
      categoryById(categoryId)!,
      data.salaries,
      data.transactions.filter((item) => item.id !== editingTransactionId),
      data.transfers,
      date,
    )
    if (kind === 'expense' && inputAmount(amount) > availableBalance) return setNotice('支出日時点の残高が不足しています。')
    const timestamp = new Date().toISOString()
    const transaction: Transaction = { id: existing?.id ?? newId(), categoryId, kind, amount: inputAmount(amount), date, title: title.trim() || (kind === 'expense' ? '支出' : '入金'), memo, createdAt: existing?.createdAt ?? timestamp, updatedAt: timestamp }
    const transactions = existing
      ? data.transactions.map((item) => item.id === existing.id ? transaction : item)
      : [transaction, ...data.transactions]
    setDataAndNotice({ ...data, transactions }, existing ? '取引を更新しました。' : kind === 'expense' ? '支出を記録しました。' : '入金を記録しました。')
    setEditingTransactionId('')
    setTransactionDraft((draft) => ({ ...draft, amount: '', title: '', memo: '' }))
  }

  const editTransaction = (transaction: Transaction) => {
    setEditingTransactionId(transaction.id)
    setTransactionDraft({
      categoryId: transaction.categoryId,
      kind: transaction.kind,
      amount: String(transaction.amount),
      date: transaction.date,
      title: transaction.title,
      memo: transaction.memo,
    })
    setPage('expenses')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteTransaction = (id: string) => {
    if (!window.confirm('この取引を削除しますか？残高も再計算されます。')) return
    setDataAndNotice({ ...data, transactions: data.transactions.filter((item) => item.id !== id) }, '取引を削除しました。')
    if (editingTransactionId === id) setEditingTransactionId('')
  }

  const submitTransfer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const { fromCategoryId, toCategoryId, amount, date, memo } = transferDraft
    const value = inputAmount(amount)
    if (!isValidIntegerAmount(amount) || value <= 0) return setNotice('金額は1円以上の整数で入力してください。')
    if (fromCategoryId === toCategoryId) return setNotice('移動元と移動先には別の項目を選択してください。')
    const from = categoryById(fromCategoryId)
    if (!from || !categoryById(toCategoryId)) return setNotice('移動元と移動先を選択してください。')
    if (value > balanceAt(from, data.salaries, data.transactions, data.transfers, date)) return setNotice('移動日時点で移動元の残高が不足しています。')
    if (!window.confirm(`${from.name}から${categoryById(toCategoryId)?.name}へ${yen(value)}移動しますか？`)) return
    const transfer: Transfer = { id: newId(), fromCategoryId, toCategoryId, amount: value, date, memo, createdAt: new Date().toISOString() }
    setDataAndNotice({ ...data, transfers: [transfer, ...data.transfers] }, '項目間移動を記録しました。支出には計上されません。')
    setTransferDraft((draft) => ({ ...draft, amount: '', memo: '' }))
  }

  const undoTransfer = (id: string) => {
    if (!window.confirm('この移動を取り消しますか？移動元・移動先の残高を再計算します。')) return
    setDataAndNotice({ ...data, transfers: data.transfers.filter((item) => item.id !== id) }, '移動を取り消しました。')
  }

  const saveCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (categoryDraft.id === UNALLOCATED_CATEGORY_ID) return setNotice('未配分残高は自動管理されるため、編集できません。')
    const name = categoryDraft.name.trim()
    if (!name) return setNotice('項目名を入力してください。')
    const fixedFields = [categoryDraft.baseAllocation, categoryDraft.targetBalance, categoryDraft.targetAmount, categoryDraft.initialBalance, categoryDraft.sortOrder]
    if (fixedFields.some((value) => !isValidIntegerAmount(value))) return setNotice('金額は0円以上の整数で入力してください。')
    const previous = data.categories.find((item) => item.id === categoryDraft.id)
    const category: Category = {
      id: previous?.id ?? newId(), name, icon: categoryDraft.icon.trim() || '✨', kind: categoryDraft.kind,
      allocationMode: categoryDraft.allocationMode, baseAllocation: inputAmount(categoryDraft.baseAllocation),
      targetBalance: inputAmount(categoryDraft.targetBalance), targetAmount: inputAmount(categoryDraft.targetAmount),
      deadline: categoryDraft.deadline, initialBalance: inputAmount(categoryDraft.initialBalance), carryover: categoryDraft.carryover,
      memo: categoryDraft.memo, archived: previous?.archived ?? false, sortOrder: inputAmount(categoryDraft.sortOrder),
    }
    const categories = previous ? data.categories.map((item) => item.id === previous.id ? category : item) : [...data.categories, category]
    setDataAndNotice({ ...data, categories }, previous ? '項目を更新しました。' : '項目を追加しました。')
    setCategoryDraft({ id: '', name: '', icon: '✨', kind: 'regular', allocationMode: 'free', baseAllocation: '0', targetBalance: '0', targetAmount: '0', deadline: '', initialBalance: '0', carryover: true, memo: '', sortOrder: String(data.categories.length) })
  }

  const editCategory = (category: Category) => {
    if (category.id === UNALLOCATED_CATEGORY_ID) return setNotice('未配分残高は自動管理されるため、編集できません。')
    setCategoryDraft({
      id: category.id, name: category.name, icon: category.icon, kind: category.kind, allocationMode: category.allocationMode,
      baseAllocation: String(category.baseAllocation), targetBalance: String(category.targetBalance), targetAmount: String(category.targetAmount),
      deadline: category.deadline, initialBalance: String(category.initialBalance), carryover: category.carryover, memo: category.memo,
      sortOrder: String(category.sortOrder),
    })
    setSelectedCategory(category.id)
    document.getElementById('category-form')?.scrollIntoView({ behavior: 'smooth' })
  }

  const archiveCategory = (category: Category) => {
    if (category.id === UNALLOCATED_CATEGORY_ID) return setNotice('未配分残高は自動管理されるため、アーカイブできません。')
    const hasHistory = data.transactions.some((item) => item.categoryId === category.id) ||
      data.transfers.some((item) => item.fromCategoryId === category.id || item.toCategoryId === category.id) ||
      data.salaries.some((item) => item.allocations[category.id] !== undefined)
    const message = hasHistory
      ? `${category.name}には履歴があります。削除せずアーカイブして一覧から非表示にしますか？`
      : `${category.name}を一覧からアーカイブしますか？過去データは保持されます。`
    if (!window.confirm(message)) return
    setDataAndNotice({ ...data, categories: data.categories.map((item) => item.id === category.id ? { ...item, archived: true } : item) }, '項目をアーカイブしました。')
  }

  const saveGoal = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isValidIntegerAmount(goalDraft.targetAmount) || inputAmount(goalDraft.targetAmount) <= 0 || !isValidIntegerAmount(goalDraft.monthlyPlan)) return setNotice('目標金額は1円以上、積立額は0円以上の整数で入力してください。')
    const goal = { categoryId: goalDraft.categoryId, targetAmount: inputAmount(goalDraft.targetAmount), deadline: goalDraft.deadline, monthlyPlan: inputAmount(goalDraft.monthlyPlan), memo: goalDraft.memo }
    const savingsGoals = [...data.savingsGoals.filter((item) => item.categoryId !== goal.categoryId), goal]
    const categories = data.categories.map((category) => category.id === goal.categoryId ? { ...category, kind: 'savings' as const, targetAmount: goal.targetAmount, deadline: goal.deadline, allocationMode: 'scheduled' as const } : category)
    setDataAndNotice({ ...data, savingsGoals, categories }, '貯金目標を保存しました。')
  }

  const updateLoanPayment = (payment: LoanPayment, changes: Partial<LoanPayment>) => {
    const loanPayments = data.loanPayments.map((item) => item.id === payment.id ? { ...item, ...changes } : item)
    const transactions = updateLoanExpense(loanPayments)
    setData({ ...data, loanPayments, transactions })
  }

  const handleImport = async () => {
    if (!backupFile) return
    try {
      const restored = migrateAppData(parseBackup(await backupFile.text()))
      if (!window.confirm('このバックアップで現在のデータを上書きします。復元前のデータはバックアップとしてJSONを保存してから続行しますか？')) {
        return
      }
      downloadBackup()
      replaceData(restored)
      setData(restored)
      setLoadError('')
      setSafeToSave(true)
      setNotice('バックアップを復元しました。')
      setBackupFile(null)
      if (backupFileInput.current) backupFileInput.current.value = ''
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'バックアップを読み込めませんでした。')
    }
  }

  const markBackup = () => {
    const stamp = today()
    try { localStorage.setItem(BACKUP_KEY, stamp) } catch (error) { console.error(error) }
    setLastBackup(stamp)
  }

  const adjustBalance = (category: Category) => {
    if (!isValidIntegerAmount(adjustTarget)) return setNotice('実際の残高は0円以上の整数で入力してください。')
    const target = inputAmount(adjustTarget)
    const current = balanceAt(category, data.salaries, data.transactions, data.transfers, today())
    const diff = target - current
    if (diff === 0) return setNotice('すでに実際の残高と一致しています。')
    const timestamp = new Date().toISOString()
    const transaction: Transaction = {
      id: `${ADJUSTMENT_PREFIX}${newId()}`, categoryId: category.id, kind: diff > 0 ? 'income' : 'expense', amount: Math.abs(diff),
      date: today(), title: '残高調整', memo: `${yen(current)} → ${yen(target)}`, createdAt: timestamp, updatedAt: timestamp,
    }
    setDataAndNotice({ ...data, transactions: [transaction, ...data.transactions] }, `${category.name}の残高を${yen(target)}に調整しました。`)
    setAdjustTarget('')
  }

  const downloadBackup = () => {
    const blob = new Blob([serializeBackup(data)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `money-management-backup-${today()}.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    markBackup()
  }

  const exportBackup = async () => {
    const saveFilePicker = (window as WindowWithSavePicker).showSaveFilePicker
    if (!saveFilePicker) {
      downloadBackup()
      setNotice('このブラウザーは保存先の選択に対応していないため、通常のダウンロードを開始しました。')
      return
    }

    try {
      const handle = await saveFilePicker.call(window, {
        suggestedName: `money-management-backup-${today()}.json`,
        types: [{ description: 'JSONファイル', accept: { 'application/json': ['.json'] } }],
      })
      const writable = await handle.createWritable()
      try {
        await writable.write(serializeBackup(data))
        await writable.close()
      } catch (error) {
        await writable.abort()
        throw error
      }
      markBackup()
      setNotice('バックアップを指定した場所に保存しました。')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('バックアップを保存できませんでした。', error)
      setNotice(error instanceof Error ? `バックアップを保存できませんでした: ${error.message}` : 'バックアップを保存できませんでした。')
    }
  }

  const pageTitle = navigation.find((item) => item.id === page)?.label ?? 'ホーム'

  const hasUserData = data.salaries.length > 0 || data.transactions.length > 0
  const lastBackupDays = lastBackup ? daysSince(lastBackup) : null
  const backupReminder = !hasUserData || loadError ? '' : lastBackupDays === null
    ? 'まだバックアップを保存していません。ブラウザのデータが消えると元に戻せないため、一度JSONを保存してください。'
    : lastBackupDays >= BACKUP_REMIND_DAYS ? `最後のバックアップから${lastBackupDays}日たっています。` : ''

  const renderPage = (): ReactNode => {
    if (page === 'home') return (
      <>
        {backupReminder && <div className="warning-banner backup-reminder"><Shield size={18} /><span>{backupReminder}</span><button className="secondary-button" onClick={() => setPage('settings')}>バックアップする</button></div>}
        <div className="welcome-row">
          <div><p className="eyebrow">{new Date(`${month}-01T00:00:00`).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long' })} の家計</p><h2>お金の流れを、ひと目で。</h2><p className="muted">毎月の配分と、日々の使い道を整理しましょう。</p></div>
          <label className="month-picker"><span>表示月</span><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
        </div>
        <div className="metric-grid">
          <Metric icon={<CircleDollarSign />} label="今月の手取り給与" value={yen(currentIncome)} tone="blue" foot={currentSalary ? `${shortDate(currentSalary.payDate)} 入金` : '給料を登録すると表示されます'} />
          <Metric icon={<Wallet />} label="普段使う総残高" value={yen(totalBalance)} tone="green" foot="500円貯金は含みません" />
          <Metric icon={<ArrowDownLeft />} label="今月の支出" value={yen(currentExpenses)} tone="orange" foot={`${data.transactions.filter((item) => isSpending(item) && monthKey(item.date) === month).length}件の支出`} />
          <Metric icon={<Gauge />} label="未配分残高" value={yen(unallocatedBalance)} tone="purple" foot={currentAllocated > currentIncome ? '配分超過です' : `今月の未配分 ${yen(Math.max(0, currentIncome - currentAllocated))}`} />
        </div>
        {activeCategories.some((category) => category.kind === 'coins') && <section className="coin-reserve-panel" aria-label="別枠の500円貯金">
          <span className="coin-reserve-icon"><Coins size={19} /></span>
          <div><b>500円貯金・別枠</b><strong>{yen(coinSavingsBalance)}</strong><small>普段使う総残高には含めていません。使わない貯金として保管。</small></div>
        </section>}
        <div className="home-charts">
          <section className="panel chart-panel"><div className="panel-head"><div><h3>今月の給料配分</h3><p className="muted">項目ごとの配分割合</p></div></div>{homeAllocation.length ? <div className="simple-chart"><div className="stacked-bar">{homeAllocation.map((item, index) => <span key={item.name} title={`${item.name}: ${yen(item.value)}`} style={{ width: `${item.value / currentAllocated * 100}%`, background: palette[index % palette.length] }} />)}</div>{homeAllocation.map((item, index) => <div className="simple-chart-row" key={item.name}><i style={{ background: palette[index % palette.length] }} /><span>{item.name}</span><b>{yen(item.value)}</b></div>)}</div> : <EmptyState text="給料配分を登録すると表示されます。" />}</section>
          <section className="panel chart-panel"><div className="panel-head"><div><h3>今月の項目別支出</h3><p className="muted">実際の支出のみ</p></div></div>{homeSpending.length ? <div className="simple-chart">{homeSpending.map((item, index) => <div className="horizontal-bar-row" key={item.name}><div><span>{item.name}</span><b>{yen(item.value)}</b></div><i><em style={{ width: `${item.value / Math.max(...homeSpending.map((entry) => entry.value)) * 100}%`, background: palette[index % palette.length] }} /></i></div>)}</div> : <EmptyState text="選択月の支出はありません。" />}</section>
          <section className="panel chart-panel"><div className="panel-head"><div><h3>月別の支出推移</h3><p className="muted">直近6か月</p></div></div><div className="month-bars">{homeTrend.map((item) => <div className="month-bar-item" key={item.month}><div className="month-bar-column"><i style={{ height: `${item.spending ? Math.max(4, item.spending / Math.max(1, ...homeTrend.map((entry) => entry.spending)) * 100) : 0}%` }} title={yen(item.spending)} /></div><small>{item.month}</small></div>)}</div></section>
        </div>
        <div className="dashboard-grid">
          <section className="panel wide-panel">
            <div className="panel-head"><div><h3>項目別残高</h3><p className="muted">現在の残高と目標額</p></div><button className="text-button" onClick={() => setPage('categories')}>すべて見る <ChevronDown size={15} /></button></div>
            <div className="balance-list">{activeCategories.slice(0, 6).map((category, index) => {
              const balance = categoryBalance(category)
              const target = category.kind === 'savings' ? category.targetAmount : category.targetBalance
              const progress = target > 0 ? Math.min(100, Math.max(0, balance / target * 100)) : 0
              return <button className="balance-row" key={category.id} onClick={() => { setSelectedCategory(category.id); setPage('categories') }}>
                <span className="category-icon">{category.icon}</span><span className="balance-name"><b>{category.name}</b><small>{category.kind === 'savings' ? '目的別貯金' : labelMode(category.allocationMode)}</small></span>
                <span className="balance-progress"><i><em style={{ width: `${progress}%`, background: palette[index % palette.length] }} /></i><small>{target ? `${Math.round(progress)}%` : '残高'}</small></span><b className="money">{yen(balance)}</b>
              </button>
            })}</div>
          </section>
          <section className="panel side-panel">
            <div className="panel-head"><div><h3>今月の入出金</h3><p className="muted">取引履歴から集計</p></div></div>
            <div className="flow-item"><span className="flow-icon in"><ArrowDownLeft size={17} /></span><span>追加入金</span><b className="positive">{yen(totalIn)}</b></div>
            <div className="flow-item"><span className="flow-icon out"><ArrowUpRight size={17} /></span><span>支出</span><b>{yen(totalOut)}</b></div>
            <div className="flow-item"><span className="flow-icon in"><CircleDollarSign size={17} /></span><span>次回給料日</span><b>{nextPayday(data.settings.payday)}</b></div>
            <div className="flow-item"><span className="flow-icon loan"><Bike size={17} /></span><span>次回ローン返済</span><b>{loan.nextPayment ? `${loan.nextPayment.dueMonth.replace('-', '年')}月 ${yen(loan.nextPayment.plannedAmount)}` : '完済'}</b></div>
            <div className="flow-item"><span className="flow-icon savings"><Target size={17} /></span><span>貯金目標</span><b>{data.savingsGoals.length}件</b></div>
          </section>
          <section className="panel wide-panel"><div className="panel-head"><div><h3>最近の履歴</h3><p className="muted">給料・支出・入金・移動・返済</p></div><button className="text-button" onClick={() => setPage('expenses')}>履歴を見る</button></div>
            {recent.length ? <div className="activity-list">{recent.map((item) => <div className="activity-row" key={`${item.id}-${item.title}`}><span className={`activity-dot ${item.kind}`} /><span className="activity-main"><b>{item.title}</b><small>{item.detail}</small></span><span className="muted">{shortDate(item.date)}</span><b className={item.kind === 'income' ? 'positive' : item.kind === 'transfer' ? 'neutral' : ''}>{item.kind === 'income' ? '+' : item.kind === 'transfer' ? '⇄ ' : '−'}{yen(item.amount)}</b></div>)}</div> : <EmptyState text="履歴はまだありません。給料や取引を登録してみましょう。" />}</section>
          <section className="panel side-panel"><div className="panel-head"><div><h3>ローン返済</h3><p className="muted">60回払いの進捗</p></div><Bike size={18} className="soft-icon" /></div>
            <div className="loan-card-stat"><b>{loan.paidCount}<small> / 60 回</small></b><span>{yen(loan.remainingAmount)}<small> 残り</small></span></div><Progress value={loan.progress} /><p className="muted small-note">{loan.nextPayment ? `次回 ${loan.nextPayment.dueMonth.replace('-', '年')}月・${yen(loan.nextPayment.plannedAmount)}` : 'すべての返済が完了しました'}</p><button className="secondary-button full-button" onClick={() => setPage('loan')}>返済一覧を確認</button>
          </section>
        </div>
      </>
    )

    if (page === 'salary') {
      const allocated = totalAllocated(allocationDraft)
      const net = inputAmount(salaryAmount)
      const remaining = net - allocated
      return <div className="page-stack">
        <div className="page-intro"><div><p className="eyebrow">PAYDAY PLANNER</p><h2>給料を、目的ごとに配分。</h2><p className="muted">配分と実際の支出は別々に記録されます。配分超過では確定できません。</p></div><button className="secondary-button" onClick={copyPreviousAllocation}>前月の配分をコピー</button></div>
        <form className="panel form-panel" onSubmit={submitSalary}>
          <div className="form-grid three">
            <Field label="対象年月"><input type="month" required value={salaryMonth} onChange={(event) => setSalaryMonth(event.target.value)} /></Field>
            <Field label="給料日"><input type="date" required value={salaryDate} onChange={(event) => setSalaryDate(event.target.value)} /></Field>
            <Field label="手取り金額（円）"><input type="number" min="0" step="1" required value={salaryAmount} onChange={(event) => setSalaryAmount(event.target.value)} placeholder="106928" /></Field>
            <Field label="メモ" className="span-all"><input value={salaryMemo} onChange={(event) => setSalaryMemo(event.target.value)} placeholder="任意" /></Field>
          </div>
          <div className="panel-head allocation-heading"><div><h3>配分を設定</h3><p className="muted">{salaryMonth} 給料分</p></div><span className={`allocation-total ${remaining < 0 ? 'danger-text' : ''}`}>未配分 <b>{yen(remaining)}</b></span></div>
          <p className="muted small-note">未配分分は「未配分残高」に自動で加算され、入出金履歴から使えます。月が変わっても残高は繰り越されます。</p>
          <div className="allocation-table">{activeCategories.filter((category) => category.id !== UNALLOCATED_CATEGORY_ID).map((category) => {
            const balance = categoryBalance(category)
            const suggestion = suggestedAllocation(category, balance, `${salaryMonth}-01`, data.savingsGoals.find((item) => item.categoryId === category.id)?.monthlyPlan)
            return <div className="allocation-row" key={category.id}><span className="category-icon">{category.icon}</span><span className="allocation-name"><b>{category.name}</b><small>{labelMode(category.allocationMode)}{category.allocationMode === 'target' ? `・目標 ${yen(category.targetBalance)}` : category.allocationMode === 'fixed' ? `・基本 ${yen(category.baseAllocation)}` : ''}</small></span><button type="button" className="suggest-button" title="自動入力" onClick={() => setAllocationDraft((draft) => ({ ...draft, [category.id]: suggestion }))}>自動</button><input aria-label={`${category.name}への配分額`} type="number" min="0" step="1" value={allocationDraft[category.id] ?? 0} onChange={(event) => setAllocationDraft((draft) => ({ ...draft, [category.id]: inputAmount(event.target.value) }))} /><span>円</span></div>
          })}</div>
          <div className={`allocation-summary ${remaining < 0 ? 'over' : ''}`}><span>配分合計 <b>{yen(allocated)}</b></span><span>手取り <b>{yen(net)}</b></span><strong>未配分 <b>{yen(remaining)}</b></strong></div>
          {remaining < 0 && <p className="form-warning">配分合計が手取りを {yen(Math.abs(remaining))} 超えています。金額を調整してください。</p>}
          <div className="form-actions"><span className="muted">{editingSalaryId ? '編集内容を確認して保存できます。' : '同じ月のデータは更新保存されます。'}</span><div className="row-actions">{editingSalaryId && <button type="button" className="text-button" onClick={() => setEditingSalaryId('')}>編集をキャンセル</button>}<button className="primary-button" disabled={remaining < 0 || !salaryAmount}>{editingSalaryId ? '変更を確認して保存' : '配分を確認して保存'}</button></div></div>
        </form>
        <section className="panel"><div className="panel-head"><div><h3>給料・配分履歴</h3><p className="muted">配分額は支出として扱いません</p></div></div>
          {data.salaries.length ? <div className="table-scroll"><table><thead><tr><th>対象月</th><th>給料日</th><th>手取り</th><th>配分合計</th><th>未配分</th><th>メモ</th><th></th></tr></thead><tbody>{[...data.salaries].sort((a, b) => b.month.localeCompare(a.month)).map((salary) => <tr key={salary.id}><td>{salary.month}</td><td>{shortDate(salary.payDate)}</td><td>{yen(salary.netAmount)}</td><td>{yen(totalAllocated(salary.allocations))}</td><td>{yen(salary.netAmount - totalAllocated(salary.allocations))}</td><td>{salary.memo || '—'}</td><td className="row-actions"><button type="button" className="text-button" onClick={() => editSalary(salary)}>編集</button><button type="button" className="icon-button danger-icon" title={`${salary.month}の給料・配分履歴を削除`} aria-label={`${salary.month}の給料・配分履歴を削除`} onClick={() => deleteSalary(salary)}><Trash2 size={16} /></button></td></tr>)}</tbody></table></div> : <EmptyState text="給料データはまだありません。" />}
        </section>
      </div>
    }

    if (page === 'categories') {
      const detail = categoryById(selectedCategory) ?? activeCategories[0]
      const detailBalance = detail ? categoryBalance(detail) : 0
      const activity = detail ? categoryActivity(detail.id, month, data.salaries, data.transactions, data.transfers) : null
      const previousMonthDate = new Date(`${month}-01T00:00:00`)
      previousMonthDate.setMonth(previousMonthDate.getMonth() - 1)
      const previousMonth = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}`
      const previousBalance = detail ? balanceAt(detail, data.salaries, data.transactions, data.transfers, `${previousMonth}-31`) : 0
      const detailHistory = detail ? [
        ...data.transactions.filter((item) => item.categoryId === detail.id).map((item) => ({ id: item.id, date: item.date, title: item.title, amount: item.amount, type: item.kind, memo: item.memo })),
        ...data.transfers.filter((item) => item.fromCategoryId === detail.id || item.toCategoryId === detail.id).map((item) => ({ id: item.id, date: item.date, title: item.fromCategoryId === detail.id ? `移動先: ${categoryById(item.toCategoryId)?.name}` : `移動元: ${categoryById(item.fromCategoryId)?.name}`, amount: item.amount, type: item.fromCategoryId === detail.id ? 'expense' : 'income', memo: item.memo })),
      ].sort((a, b) => b.date.localeCompare(a.date)) : []
      return <div className="page-stack">
        <div className="page-intro"><div><p className="eyebrow">YOUR ENVELOPES</p><h2>項目ごとの残高を管理。</h2><p className="muted">配分・入金・支出・移動の履歴から残高を再計算します。</p></div><button className="secondary-button" onClick={() => { setSelectedCategory(''); setCategoryDraft({ id: '', name: '', icon: '✨', kind: 'regular', allocationMode: 'free', baseAllocation: '0', targetBalance: '0', targetAmount: '0', deadline: '', initialBalance: '0', carryover: true, memo: '', sortOrder: String(data.categories.length) }) }}>＋ 新しい項目</button></div>
        <div className="category-layout">
          <section className="panel"><div className="panel-head"><div><h3>管理項目</h3><p className="muted">{activeCategories.length}項目</p></div></div>
            <div className="category-cards">{activeCategories.map((category) => <button className={`category-card ${detail?.id === category.id ? 'selected' : ''}`} key={category.id} onClick={() => { setSelectedCategory(category.id); setAdjustTarget('') }}><span className="category-icon">{category.icon}</span><span><b>{category.name}</b><small>{category.id === UNALLOCATED_CATEGORY_ID ? '給料の未配分・繰越' : labelMode(category.allocationMode)}</small></span><strong>{yen(categoryBalance(category))}</strong></button>)}</div>
          </section>
          {detail && <section className="panel category-detail"><div className="panel-head"><div className="detail-title"><span className="category-icon large">{detail.icon}</span><div><h3>{detail.name}</h3><p className="muted">{detail.id === UNALLOCATED_CATEGORY_ID ? '給料の未配分分を自動加算・翌月繰越' : `${labelMode(detail.allocationMode)}・${detail.carryover ? '繰越あり' : '月ごとにリセット'}`}</p>{detail.id === 'parents' && <span className={`payment-status ${(activity?.expenses ?? 0) >= detail.baseAllocation && detail.baseAllocation > 0 ? 'paid' : ''}`}>{(activity?.expenses ?? 0) >= detail.baseAllocation && detail.baseAllocation > 0 ? '今月支払い済み' : '今月未払い'}</span>}</div></div>{detail.id !== UNALLOCATED_CATEGORY_ID && <div className="category-actions"><button className="icon-button" title="項目を編集" onClick={() => editCategory(detail)}><Settings size={17} /></button><button className="icon-button danger-icon" title="項目をアーカイブ" onClick={() => archiveCategory(detail)}><Trash2 size={16} /></button></div>}</div>
            <p className="big-balance">{yen(detailBalance)}</p><p className="muted">現在残高</p>
            <div className="mini-stats"><span>前月からの繰越 <b>{yen(previousBalance)}</b></span><span>今月配分 <b>{yen(activity?.allocation ?? 0)}</b></span><span>追加入金 <b>{yen(activity?.income ?? 0)}</b></span><span>今月支出 <b>{yen(activity?.expenses ?? 0)}</b></span><span>今月増減 <b className={(activity?.change ?? 0) < 0 ? 'negative' : 'positive'}>{yen(activity?.change ?? 0)}</b></span></div>
            {detail.kind === 'coins' && <div className="coin-count"><Coins size={18} /> 500円玉換算 <b>{Math.floor(detailBalance / 500)} 枚</b></div>}
            <div className="quick-entry balance-adjust">
              <h4>残高を実際の金額に合わせる</h4>
              <p className="muted small-note">財布や口座の実際の金額を入力すると、差額を「残高調整」として記録します（支出の集計には含まれません）。</p>
              <div className="adjust-row">
                <input type="number" min="0" step="1" inputMode="numeric" aria-label="実際の残高" placeholder={`現在 ${detailBalance}`} value={adjustTarget} onChange={(event) => setAdjustTarget(event.target.value)} />
                <button type="button" className="secondary-button" disabled={adjustTarget === ''} onClick={() => adjustBalance(detail)}>調整する</button>
              </div>
            </div>
            <form className="quick-entry" onSubmit={(event) => submitTransaction(event, undefined, detail.id)}>
              <h4>入金・出金を記録</h4>
              <div className="form-grid two">
                <Field label="種別"><select value={transactionDraft.kind} onChange={(event) => setTransactionDraft({ ...transactionDraft, kind: event.target.value as 'income' | 'expense', categoryId: detail.id })}><option value="income">入金</option><option value="expense">支出</option></select></Field>
                <Field label="金額（円）"><input type="number" min="1" step="1" required value={transactionDraft.amount} onChange={(event) => setTransactionDraft({ ...transactionDraft, amount: event.target.value, categoryId: detail.id })} /></Field>
                <Field label="日付"><input type="date" required value={transactionDraft.date} onChange={(event) => setTransactionDraft({ ...transactionDraft, date: event.target.value, categoryId: detail.id })} /></Field>
                <Field label="内容"><input value={transactionDraft.title} onChange={(event) => setTransactionDraft({ ...transactionDraft, title: event.target.value, categoryId: detail.id })} placeholder="例：給油" /></Field>
                  <Field label="メモ"><input value={transactionDraft.memo} onChange={(event) => setTransactionDraft({ ...transactionDraft, memo: event.target.value, categoryId: detail.id })} /></Field>
              </div><CashDenominationCalculator onApply={(amount) => setTransactionDraft((draft) => ({ ...draft, amount: String(amount), categoryId: detail.id }))} /><button className="primary-button full-button"><Plus size={16} /> 履歴に追加</button>
            </form>
            <div className="detail-history"><h4>入出金・移動履歴</h4>{detailHistory.slice(0, 5).map((item) => <div className="history-mini" key={item.id}><span>{shortDate(item.date)}　{item.title}</span><b className={item.type === 'income' ? 'positive' : ''}>{item.type === 'income' ? '+' : '−'}{yen(item.amount)}</b></div>)}{detailHistory.length === 0 && <p className="muted small-note">取引履歴はありません。</p>}</div>
          </section>}
        </div>
        <section className="panel" id="category-form"><div className="panel-head"><div><h3>{categoryDraft.id ? '項目を編集' : '項目を追加'}</h3><p className="muted">初期残高や配分方式、繰越設定を編集できます。</p></div>{categoryDraft.id && <button className="icon-button" title="編集をキャンセル" onClick={() => setCategoryDraft({ id: '', name: '', icon: '✨', kind: 'regular', allocationMode: 'free', baseAllocation: '0', targetBalance: '0', targetAmount: '0', deadline: '', initialBalance: '0', carryover: true, memo: '', sortOrder: String(data.categories.length) })}><X size={17} /></button>}</div>
          <form onSubmit={saveCategory}><div className="form-grid three">
            <Field label="項目名"><input required value={categoryDraft.name} onChange={(event) => setCategoryDraft({ ...categoryDraft, name: event.target.value })} placeholder="例：旅行積立" /></Field>
            <Field label="アイコン"><input value={categoryDraft.icon} onChange={(event) => setCategoryDraft({ ...categoryDraft, icon: event.target.value })} maxLength={8} /></Field>
            <Field label="項目タイプ"><select value={categoryDraft.kind} onChange={(event) => setCategoryDraft({ ...categoryDraft, kind: event.target.value as CategoryKind })}><option value="regular">通常項目</option><option value="savings">目的別貯金</option><option value="coins">500円貯金</option></select></Field>
            <Field label="配分方式"><select value={categoryDraft.allocationMode} onChange={(event) => setCategoryDraft({ ...categoryDraft, allocationMode: event.target.value as Category['allocationMode'] })}><option value="fixed">固定金額</option><option value="free">自由入力</option><option value="target">目標残高補充</option><option value="scheduled">目標期限に合わせて積立</option></select></Field>
            <Field label="基本配分額"><input type="number" min="0" step="1" value={categoryDraft.baseAllocation} onChange={(event) => setCategoryDraft({ ...categoryDraft, baseAllocation: event.target.value })} /></Field>
            <Field label="目標残高"><input type="number" min="0" step="1" value={categoryDraft.targetBalance} onChange={(event) => setCategoryDraft({ ...categoryDraft, targetBalance: event.target.value })} /></Field>
            <Field label="目標金額"><input type="number" min="0" step="1" value={categoryDraft.targetAmount} onChange={(event) => setCategoryDraft({ ...categoryDraft, targetAmount: event.target.value })} /></Field>
            <Field label="目標期限"><input type="date" value={categoryDraft.deadline} onChange={(event) => setCategoryDraft({ ...categoryDraft, deadline: event.target.value })} /></Field>
            <Field label="表示順"><input type="number" min="0" step="1" value={categoryDraft.sortOrder} onChange={(event) => setCategoryDraft({ ...categoryDraft, sortOrder: event.target.value })} /></Field>
            {!categoryDraft.id && <Field label="初期残高"><input type="number" min="0" step="1" value={categoryDraft.initialBalance} onChange={(event) => setCategoryDraft({ ...categoryDraft, initialBalance: event.target.value })} /></Field>}
            <Field label="メモ"><input value={categoryDraft.memo} onChange={(event) => setCategoryDraft({ ...categoryDraft, memo: event.target.value })} /></Field>
            <label className="check-field"><input type="checkbox" checked={categoryDraft.carryover} onChange={(event) => setCategoryDraft({ ...categoryDraft, carryover: event.target.checked })} />翌月に繰り越す</label>
          </div><div className="form-actions"><span className="muted">履歴がある項目は削除せずアーカイブします。</span><button className="primary-button">{categoryDraft.id ? '変更を保存' : '項目を追加'}</button></div></form>
        </section>
        <section className="panel"><div className="panel-head"><div><h3>アーカイブ済み項目</h3><p className="muted">履歴を保持したまま非表示にしています。</p></div></div>{data.categories.filter((item) => item.archived).length ? <div className="archived-list">{data.categories.filter((item) => item.archived).map((category) => <span key={category.id}>{category.icon} {category.name}<button className="text-button" onClick={() => setDataAndNotice({ ...data, categories: data.categories.map((item) => item.id === category.id ? { ...item, archived: false } : item) }, '項目を復元しました。')}>復元</button></span>)}</div> : <p className="muted small-note">アーカイブ済み項目はありません。</p>}</section>
      </div>
    }

    if (page === 'transfers') return <div className="page-stack">
      <div className="page-intro"><div><p className="eyebrow">MOVE MONEY</p><h2>余ったお金を、必要な場所へ。</h2><p className="muted">項目間移動は支出に計上されず、基本配分にも影響しません。</p></div></div>
      <section className="panel form-panel"><div className="panel-head"><div><h3>項目間移動</h3><p className="muted">移動元・移動先を同じ履歴IDで記録します。</p></div><ArrowLeftRight className="soft-icon" /></div>
        <form onSubmit={submitTransfer}><div className="form-grid two">
          <Field label="移動元"><select value={transferDraft.fromCategoryId} onChange={(event) => setTransferDraft({ ...transferDraft, fromCategoryId: event.target.value })}>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.icon} {category.name} — {yen(categoryBalance(category))}</option>)}</select></Field>
          <Field label="移動先"><select value={transferDraft.toCategoryId} onChange={(event) => setTransferDraft({ ...transferDraft, toCategoryId: event.target.value })}>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.icon} {category.name}</option>)}</select></Field>
          <Field label="金額（円）"><input type="number" min="1" step="1" required value={transferDraft.amount} onChange={(event) => setTransferDraft({ ...transferDraft, amount: event.target.value })} /></Field>
          <Field label="移動日"><input type="date" required value={transferDraft.date} onChange={(event) => setTransferDraft({ ...transferDraft, date: event.target.value })} /></Field>
          <Field label="理由・メモ"><input value={transferDraft.memo} onChange={(event) => setTransferDraft({ ...transferDraft, memo: event.target.value })} placeholder="任意" /></Field>
        </div><div className="transfer-preview"><span>{categoryById(transferDraft.fromCategoryId)?.name ?? '—'}</span><ArrowLeftRight size={18} /><b>{transferDraft.amount ? yen(inputAmount(transferDraft.amount)) : '金額を入力'}</b><ArrowLeftRight size={18} /><span>{categoryById(transferDraft.toCategoryId)?.name ?? '—'}</span></div>
          <div className="form-actions"><span className="muted">移動後の総残高は変わりません。</span><button className="primary-button"><ArrowLeftRight size={16} /> 移動内容を確認</button></div></form>
      </section>
      <section className="panel"><div className="panel-head"><div><h3>移動履歴</h3><p className="muted">{data.transfers.length}件</p></div></div>
        {data.transfers.length ? <div className="table-scroll"><table><thead><tr><th>日付</th><th>移動元</th><th>移動先</th><th>金額</th><th>メモ</th><th></th></tr></thead><tbody>{[...data.transfers].sort((a, b) => b.date.localeCompare(a.date)).map((item) => <tr key={item.id}><td>{shortDate(item.date)}</td><td>{categoryById(item.fromCategoryId)?.name ?? '削除済み'}</td><td>{categoryById(item.toCategoryId)?.name ?? '削除済み'}</td><td>{yen(item.amount)}</td><td>{item.memo || '—'}</td><td><button className="icon-button danger-icon" title="移動を取り消す" onClick={() => undoTransfer(item.id)}><Trash2 size={16} /></button></td></tr>)}</tbody></table></div> : <EmptyState text="項目間移動はまだありません。" />}
      </section>
    </div>

    if (page === 'expenses') {
      const filtered = data.transactions
        .filter((item) => monthKey(item.date) === expenseMonth || expenseMonth === 'all')
        .filter((item) => expenseCategory === 'all' || item.categoryId === expenseCategory)
        .filter((item) => `${item.title} ${item.memo} ${categoryById(item.categoryId)?.name ?? ''}`.toLowerCase().includes(expenseSearch.toLowerCase()))
        .sort((a, b) => b.date.localeCompare(a.date))
      const filteredExpenses = filtered.filter((item) => item.kind === 'expense').reduce((sum, item) => sum + item.amount, 0)
      const filteredIncome = filtered.filter((item) => item.kind === 'income').reduce((sum, item) => sum + item.amount, 0)
      return <div className="page-stack">
        <div className="page-intro"><div><p className="eyebrow">INCOME & EXPENSES</p><h2>入出金を記録・確認。</h2><p className="muted">給料の配分・項目間移動は入出金に含まれません。</p></div></div>
        <section className="panel"><div className="panel-head"><div><h3>{editingTransactionId ? '入出金を編集' : '入出金を記録'}</h3><p className="muted">金額・日付・使用項目を入力</p></div>{editingTransactionId && <button type="button" className="text-button" onClick={() => { setEditingTransactionId(''); setTransactionDraft({ ...transactionDraft, kind: 'expense', amount: '', title: '', memo: '' }) }}>編集を取り消す</button>}</div>
          <form onSubmit={(event) => submitTransaction(event)}><div className="form-grid three">
            <Field label="種別"><select value={transactionDraft.kind} onChange={(event) => setTransactionDraft({ ...transactionDraft, kind: event.target.value as 'income' | 'expense' })}><option value="expense">支出</option><option value="income">入金</option></select></Field>
            <Field label="項目"><select value={transactionDraft.categoryId} onChange={(event) => setTransactionDraft({ ...transactionDraft, categoryId: event.target.value })}>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.icon} {category.name}（{yen(categoryBalance(category))}）</option>)}</select></Field>
            <Field label="金額（円）"><input type="number" min="1" step="1" required value={transactionDraft.amount} onChange={(event) => setTransactionDraft({ ...transactionDraft, amount: event.target.value })} /></Field>
            <Field label="日付"><input type="date" required value={transactionDraft.date} onChange={(event) => setTransactionDraft({ ...transactionDraft, date: event.target.value })} /></Field>
            <Field label="内容"><input required value={transactionDraft.title} onChange={(event) => setTransactionDraft({ ...transactionDraft, title: event.target.value })} placeholder={transactionDraft.kind === 'expense' ? '例：昼食' : '例：返金・立替精算'} /></Field>
            <Field label="メモ"><input value={transactionDraft.memo} onChange={(event) => setTransactionDraft({ ...transactionDraft, memo: event.target.value })} /></Field>
          </div><CashDenominationCalculator onApply={(amount) => setTransactionDraft((draft) => ({ ...draft, amount: String(amount) }))} /><div className="form-actions"><span className="muted">{transactionDraft.kind === 'expense' ? '現在残高を超える支出は登録できません。' : '入金額を選択した項目の残高に加算します。'}</span><button className="primary-button"><Plus size={16} /> {transactionDraft.kind === 'expense' ? '支出を追加' : '入金を追加'}</button></div></form>
        </section>
        <section className="panel"><div className="panel-head"><div><h3>入出金一覧</h3><p className="muted">{filtered.length}件・支出 {yen(filteredExpenses)}・入金 {yen(filteredIncome)}</p></div></div>
          <div className="filter-row"><label className="search-field"><Search size={16} /><input placeholder="内容・メモを検索" value={expenseSearch} onChange={(event) => setExpenseSearch(event.target.value)} /></label><label><span className="sr-only">月で絞り込み</span><input type="month" disabled={expenseMonth === 'all'} value={expenseMonth === 'all' ? thisMonth() : expenseMonth} onChange={(event) => setExpenseMonth(event.target.value)} /></label><select aria-label="項目で絞り込み" value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)}><option value="all">すべての項目</option>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><button className="text-button" onClick={() => setExpenseMonth('all')}>全期間</button></div>
          {filtered.length ? <div className="table-scroll"><table><thead><tr><th>日付</th><th>種別</th><th>項目</th><th>内容</th><th>メモ</th><th>金額</th><th></th></tr></thead><tbody>{filtered.map((item) => <tr key={item.id}><td>{shortDate(item.date)}</td><td>{item.kind === 'income' ? '入金' : '支出'}</td><td>{categoryById(item.categoryId)?.name ?? '削除済み'}</td><td>{item.title}</td><td>{item.memo || '—'}</td><td className={item.kind === 'income' ? 'positive' : ''}>{item.kind === 'income' ? '+' : '−'}{yen(item.amount)}</td><td className="row-actions"><button className="text-button" onClick={() => editTransaction(item)}>編集</button><button className="icon-button danger-icon" title={item.kind === 'income' ? '入金を削除' : '支出を削除'} onClick={() => deleteTransaction(item.id)}><Trash2 size={16} /></button></td></tr>)}</tbody></table></div> : <EmptyState text="条件に一致する入出金はありません。" />}
        </section>
      </div>
    }

    if (page === 'analytics') {
      const months = Array.from({ length: 6 }, (_, index) => {
        const date = new Date(`${month}-01T00:00:00`)
        date.setMonth(date.getMonth() - (5 - index))
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      })
      const monthData = months.map((key) => ({
        month: `${key.slice(5)}月`,
        spending: monthExpenseTotal(data.transactions, key),
        salary: data.salaries.find((item) => item.month === key)?.netAmount ?? 0,
      }))
      const analyticsCategories = activeCategories.filter((category) => analyticsCategoryId === 'all' || category.id === analyticsCategoryId)
      const categoryExpenses = analyticsCategories.map((category) => ({ name: category.name, amount: data.transactions.filter((item) => isSpending(item) && item.categoryId === category.id && monthKey(item.date) === month).reduce((sum, item) => sum + item.amount, 0) })).filter((item) => item.amount > 0)
      const distribution = analyticsCategories.map((category) => ({ name: category.name, value: currentSalary ? allocationFor(currentSalary, category.id) : 0 })).filter((item) => item.value > 0)
      const balanceTrend = months.map((key) => {
        const categories = analyticsCategoryId === 'all'
          ? activeCategories.filter((category) => category.kind !== 'coins')
          : analyticsCategories
        return {
          month: `${key.slice(5)}月`,
          balance: categories.reduce((sum, category) => sum + balanceAt(category, data.salaries, data.transactions, data.transfers, `${key}-31`), 0),
        }
      })
      const year = month.slice(0, 4)
      const yearlySalary = data.salaries.filter((item) => item.month.startsWith(year)).reduce((sum, item) => sum + item.netAmount, 0)
      const yearlyAllocated = data.salaries.filter((item) => item.month.startsWith(year)).reduce((sum, item) => sum + totalAllocated(item.allocations), 0)
      const yearlyExpenses = data.transactions.filter((item) => isSpending(item) && item.date.startsWith(year)).reduce((sum, item) => sum + item.amount, 0)
      return <div className="page-stack">
        <div className="page-intro"><div><p className="eyebrow">INSIGHTS</p><h2>数字から、お金の傾向を知る。</h2><p className="muted">給料配分と実際の支出を分けて集計します。項目間移動は支出に含めません。</p></div><div className="analytics-filters"><label className="month-picker"><span>対象年月</span><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label><select aria-label="分析する項目" value={analyticsCategoryId} onChange={(event) => setAnalyticsCategoryId(event.target.value)}><option value="all">すべての項目</option>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div></div>
        <div className="metric-grid three-metrics"><Metric icon={<CircleDollarSign />} label={`${year}年 給料合計`} value={yen(yearlySalary)} tone="blue" /><Metric icon={<Wallet />} label={`${year}年 配分合計`} value={yen(yearlyAllocated)} tone="purple" /><Metric icon={<ArrowDownLeft />} label={`${year}年 支出合計`} value={yen(yearlyExpenses)} tone="orange" /></div>
        <Suspense fallback={<div className="panel chart-loading">分析グラフを読み込んでいます。</div>}>
          <AnalyticsCharts
            distribution={distribution}
            monthData={monthData}
            categoryExpenses={categoryExpenses}
            balanceTrend={balanceTrend}
            month={month}
            selectedCategoryName={analyticsCategoryId === 'all' ? '普段使う項目の合計（500円貯金を除く）' : categoryById(analyticsCategoryId)?.name ?? '項目'}
          />
        </Suspense>
        <section className="panel"><div className="panel-head"><div><h3>項目別年間分析</h3><p className="muted">{year}年</p></div></div><div className="table-scroll"><table><thead><tr><th>項目</th><th>残高</th><th>年間配分</th><th>年間支出</th><th>年間積立額</th></tr></thead><tbody>{analyticsCategories.map((category) => <tr key={category.id}><td>{category.icon} {category.name}</td><td>{yen(categoryBalance(category))}</td><td>{yen(data.salaries.filter((item) => item.month.startsWith(year)).reduce((sum, item) => sum + allocationFor(item, category.id), 0))}</td><td>{yen(data.transactions.filter((item) => item.categoryId === category.id && isSpending(item) && item.date.startsWith(year)).reduce((sum, item) => sum + item.amount, 0))}</td><td>{category.kind === 'savings' ? yen(data.salaries.filter((item) => item.month.startsWith(year)).reduce((sum, item) => sum + allocationFor(item, category.id), 0)) : '—'}</td></tr>)}</tbody></table></div></section>
      </div>
    }

    if (page === 'savings') {
      const goals = data.savingsGoals.map((goal) => {
        const category = categoryById(goal.categoryId)
        const balance = category ? categoryBalance(category) : 0
        const progress = goal.targetAmount > 0 ? Math.min(100, balance / goal.targetAmount * 100) : 0
        const days = goal.deadline ? Math.ceil((new Date(`${goal.deadline}T00:00:00`).getTime() - new Date(`${today()}T00:00:00`).getTime()) / 86400000) : null
        return { goal, category, balance, progress, days }
      })
      return <div className="page-stack">
        <div className="page-intro"><div><p className="eyebrow">SAVING GOALS</p><h2>楽しみのために、少しずつ。</h2><p className="muted">目標金額と期限を設定し、積立状況を見える化します。</p></div></div>
        <div className="savings-grid">{goals.map(({ goal, category, balance, progress, days }) => <section className="panel savings-card" key={goal.categoryId}><div className="saving-title"><span className="category-icon large">{category?.icon ?? '🎯'}</span><div><h3>{category?.name ?? '未設定の貯金'}</h3><p className="muted">{goal.deadline ? `目標期限 ${goal.deadline}` : '期限未設定'}</p></div><button className="icon-button" title="貯金目標を編集" onClick={() => setGoalDraft({ categoryId: goal.categoryId, targetAmount: String(goal.targetAmount), deadline: goal.deadline, monthlyPlan: String(goal.monthlyPlan), memo: goal.memo })}><Settings size={16} /></button></div>
            <p className="savings-current">{yen(balance)} <small>/ {yen(goal.targetAmount)}</small></p><Progress value={progress} /><div className="savings-meta"><span>達成率 <b>{Math.round(progress)}%</b></span><span>あと <b>{yen(Math.max(0, goal.targetAmount - balance))}</b></span></div>{progress >= 100 ? <span className="success-chip"><Check size={14} /> 目標達成</span> : <p className="muted small-note">{days === null ? `毎月の積立予定 ${yen(goal.monthlyPlan)}` : days < 0 ? '期限を過ぎています' : `期限まであと ${days} 日`}</p>}{goal.memo && <p className="muted small-note">{goal.memo}</p>}
          </section>)}</div>
        <section className="panel"><div className="panel-head"><div><h3>貯金目標を追加・編集</h3><p className="muted">新しい貯金項目は「項目管理」から項目タイプを目的別貯金にして追加してください。</p></div></div>
          <form onSubmit={saveGoal}><div className="form-grid two">
            <Field label="貯金項目"><select value={goalDraft.categoryId} onChange={(event) => setGoalDraft({ ...goalDraft, categoryId: event.target.value })}>{activeCategories.filter((category) => category.kind === 'savings').map((category) => <option key={category.id} value={category.id}>{category.icon} {category.name}</option>)}</select></Field>
            <Field label="目標金額"><input type="number" min="1" step="1" required value={goalDraft.targetAmount} onChange={(event) => setGoalDraft({ ...goalDraft, targetAmount: event.target.value })} /></Field>
            <Field label="目標期限"><input type="date" value={goalDraft.deadline} onChange={(event) => setGoalDraft({ ...goalDraft, deadline: event.target.value })} /></Field>
            <Field label="毎月の積立予定"><input type="number" min="0" step="1" value={goalDraft.monthlyPlan} onChange={(event) => setGoalDraft({ ...goalDraft, monthlyPlan: event.target.value })} /></Field>
            <Field label="メモ"><input value={goalDraft.memo} onChange={(event) => setGoalDraft({ ...goalDraft, memo: event.target.value })} /></Field>
          </div><div className="form-actions"><span className="muted">目標達成率は現在残高から自動計算します。</span><button className="primary-button"><Target size={16} /> 目標を保存</button></div></form>
        </section>
      </div>
    }

    if (page === 'loan') return <div className="page-stack">
      <div className="page-intro"><div><p className="eyebrow">MOTORCYCLE LOAN</p><h2>返済予定と実績を管理。</h2><p className="muted">契約上の分割支払額と借入元金を分けて表示します。</p></div><span className="status-chip"><span /> 60回払い</span></div>
      <div className="loan-contract-grid">
        {[
          ['現金価格合計', LOAN_CONTRACT.cashPrice],
          ['頭金', LOAN_CONTRACT.downPayment],
          ['借入元金', LOAN_CONTRACT.principal],
          ['分割払手数料', LOAN_CONTRACT.installmentFee],
          ['分割支払金合計', LOAN_CONTRACT.installmentTotal],
          ['お支払総額', LOAN_CONTRACT.totalCost],
        ].map(([label, amount]) => <div className="panel contract-card" key={label as string}><span>{label}</span><b>{yen(amount as number)}</b></div>)}
      </div>
      <div className="metric-grid three-metrics"><Metric icon={<Check />} label="返済済み回数" value={`${loan.paidCount} / 60 回`} tone="green" /><Metric icon={<Wallet />} label="返済済み合計" value={yen(loan.paidAmount)} tone="blue" /><Metric icon={<Gauge />} label="分割支払金の残額" value={yen(loan.remainingAmount)} tone="orange" /></div>
      <div className="loan-overview panel"><div><span>返済進捗</span><b>{loan.progress.toFixed(1)}%</b></div><Progress value={loan.progress} /><p className="muted">{loan.nextPayment ? `次回返済 ${loan.nextPayment.dueMonth.replace('-', '年')}月　予定額 ${yen(loan.nextPayment.plannedAmount)}` : '返済完了'}</p></div>
      <section className="panel"><div className="panel-head"><div><h3>正式な残債（任意）</h3><p className="muted">金融機関が提示する残債を記録。アプリ計算額とは別に保持します。</p></div></div><div className="official-balance-form"><label>正式な残債（円）<input type="number" min="0" step="1" value={data.settings.officialLoanBalance ?? ''} placeholder="未入力" onChange={(event) => setData({ ...data, settings: { ...data.settings, officialLoanBalance: event.target.value === '' ? null : inputAmount(event.target.value) } })} /></label><span className="muted">アプリ上の分割残額: {yen(loan.remainingAmount)}</span></div></section>
      <section className="panel"><div className="panel-head"><div><h3>家計支出分析への反映</h3><p className="muted">返済済み額を入出金履歴に支出として同期し、二重計上を防ぎます。</p></div></div><div className="form-grid two">
        <label className="check-field"><input type="checkbox" checked={data.settings.loanInBudget} onChange={(event) => { const enabled = event.target.checked; setData({ ...data, settings: { ...data.settings, loanInBudget: enabled }, transactions: updateLoanExpense(data.loanPayments, enabled) }) }} />ローン返済を家計に反映</label>
        <Field label="支払元の項目"><select disabled={!data.settings.loanInBudget} value={data.settings.loanCategoryId} onChange={(event) => { const loanCategoryId = event.target.value; setData({ ...data, settings: { ...data.settings, loanCategoryId }, transactions: updateLoanExpense(data.loanPayments, true, loanCategoryId) }) }}>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
      </div></section>
      <section className="panel"><div className="panel-head"><div><h3>60回分の返済一覧</h3><p className="muted">初回は2026年11月・17,955円、2回目以降は12,600円</p></div></div>
        <div className="table-scroll loan-table"><table><thead><tr><th>回数</th><th>予定年月</th><th>予定額</th><th>状況</th><th>実際の返済日</th><th>実際の返済額</th><th>メモ</th><th></th></tr></thead><tbody>{data.loanPayments.map((payment) => <tr key={payment.id}><td>{payment.installment}回</td><td>{payment.dueMonth}</td><td>{yen(payment.plannedAmount)}</td><td><span className={`payment-status ${payment.paid ? 'paid' : ''}`}>{payment.paid ? payment.actualAmount === payment.plannedAmount ? '返済済み' : payment.actualAmount > payment.plannedAmount ? '臨時返済あり' : '返済額変更' : '未返済'}</span></td><td><input aria-label={`${payment.installment}回目 実際の返済日`} type="date" disabled={!payment.paid} value={payment.paid ? payment.paidDate : ''} onChange={(event) => updateLoanPayment(payment, { paidDate: event.target.value })} /></td><td><input aria-label={`${payment.installment}回目 実際の返済額`} type="number" min="1" step="1" disabled={!payment.paid} value={payment.paid ? payment.actualAmount : ''} placeholder={payment.actualAmount > 0 ? String(payment.actualAmount) : '—'} onChange={(event) => { if (isValidIntegerAmount(event.target.value) && inputAmount(event.target.value) > 0) updateLoanPayment(payment, { actualAmount: inputAmount(event.target.value) }) }} /></td><td><input aria-label={`${payment.installment}回目 メモ`} value={payment.memo} onChange={(event) => updateLoanPayment(payment, { memo: event.target.value })} /></td><td><button className={`payment-toggle ${payment.paid ? 'is-paid' : ''}`} onClick={() => updateLoanPayment(payment, payment.paid ? { paid: false } : { paid: true, paidDate: payment.paidDate || today(), actualAmount: payment.actualAmount || payment.plannedAmount })}>{payment.paid ? '未返済に戻す' : '返済済みにする'}</button></td></tr>)}</tbody></table></div>
      </section>
    </div>

    return <div className="page-stack">
      <div className="page-intro"><div><p className="eyebrow">PREFERENCES</p><h2>データと表示を設定。</h2><p className="muted">データはこのブラウザ内に保存されます。外部サーバーは使用しません。</p></div></div>
      {loadError && <div className="warning-banner"><Shield size={18} /><span>{loadError} 現在のデータを保護するため自動保存は停止中です。JSONを復元すると再開します。</span></div>}
      <section className="panel"><div className="panel-head"><div><h3>アプリ設定</h3><p className="muted">給料日とテーマを変更できます。</p></div></div><div className="settings-grid">
        <Field label="給料日（毎月）"><select value={data.settings.payday} onChange={(event) => setData({ ...data, settings: { ...data.settings, payday: Number(event.target.value) } })}>{Array.from({ length: 28 }, (_, index) => <option key={index + 1} value={index + 1}>毎月{index + 1}日</option>)}</select></Field>
        <div className="setting-item"><span>表示テーマ</span><div className="theme-switch"><button className={data.settings.theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}><Sun size={16} />ライト</button><button className={data.settings.theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}><Moon size={16} />ダーク</button></div></div>
      </div></section>
      <section className="panel backup-panel"><div className="panel-head"><div><h3>バックアップ・復元</h3><p className="muted">全データをバージョン付きJSONで保存・復元します。{lastBackup ? `最後のバックアップ: ${lastBackup}（${lastBackupDays}日前）` : 'まだバックアップしていません。'}</p></div></div><div className="backup-actions"><div className="backup-description"><Download size={21} /><div><b>JSONエクスポート</b><p className="muted">給料、配分、項目、履歴、貯金、ローン、設定を出力</p></div></div><button className="secondary-button" onClick={exportBackup}><Download size={16} /> 保存先を選んでエクスポート</button></div><div className="backup-actions"><div className="backup-description"><FileUp size={21} /><div><b>JSONインポート</b><p className="muted">JSONファイルを指定し、形式と内容を確認してから復元します。</p></div></div><div className="file-import-control"><label className="file-picker"><span>{backupFile ? 'JSONファイルを変更' : 'JSONファイルを選択'}</span><input ref={backupFileInput} type="file" accept="application/json,.json" aria-label="復元するJSONファイル" onChange={(event) => setBackupFile(event.target.files?.[0] ?? null)} /></label>{backupFile && <><span className="selected-file-name" title={backupFile.name}>{backupFile.name}</span><button className="primary-button" onClick={handleImport}><FileUp size={16} /> このファイルから復元</button></>}</div></div></section>
      <section className="panel privacy-panel"><Shield size={20} /><div><b>ローカル保存について</b><p>データはブラウザのlocalStorageに保存されます。ブラウザデータの消去や端末の故障に備え、定期的にJSONをダウンロードしてください。Firebaseや外部サービスへ送信しません。</p></div></section>
    </div>
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Wallet size={19} /></span><span><b>kakei</b><small>MONEY MANAGER</small></span></div>
      <div className="nav-caption">MENU</div><nav>{navigation.map((item) => {
        const Icon = item.icon
        return <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => setPage(item.id)}><Icon size={18} strokeWidth={1.8} /><span>{item.label}</span>{page === item.id && <i />}</button>
      })}</nav>
      <div className="sidebar-bottom"><div className="privacy-badge"><Shield size={15} /><span>データは端末内に保存</span></div><button className="theme-toggle" onClick={() => setTheme(data.settings.theme === 'light' ? 'dark' : 'light')}>{data.settings.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}{data.settings.theme === 'light' ? 'ダークモード' : 'ライトモード'}</button><small>家計簿 OS · v1.0</small></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb"><span>家計管理</span><b>/</b><strong>{pageTitle}</strong></div><div className="topbar-actions"><span className="today-label">{new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })}</span><button className="top-theme" aria-label="テーマを切り替え" onClick={() => setTheme(data.settings.theme === 'light' ? 'dark' : 'light')}>{data.settings.theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}</button><button className="avatar" onClick={() => setPage('settings')} title="設定">K</button></div></header>
      <div className="content-area">{notice && <div className="toast" role="status"><Check size={16} />{notice}<button onClick={() => setNotice('')} aria-label="閉じる"><X size={15} /></button></div>}{renderPage()}</div>
      <footer className="footer-note">kakei · 毎日の選択を、わかりやすく。</footer>
    </main>
    {moreOpen && <div className="mobile-more-backdrop" onClick={() => setMoreOpen(false)} />}
    {moreOpen && <div className="mobile-more-sheet" role="menu">{navigation.filter((item) => !MOBILE_MAIN_PAGES.includes(item.id)).map((item) => { const Icon = item.icon; return <button key={item.id} role="menuitem" className={page === item.id ? 'active' : ''} onClick={() => { setPage(item.id); setMoreOpen(false) }}><Icon size={20} /><span>{item.label}</span></button> })}</div>}
    <nav className="mobile-nav">{MOBILE_MAIN_PAGES.map((id) => { const item = navigation.find((nav) => nav.id === id)!; const Icon = item.icon; const labels: Partial<Record<Page, string>> = { home: 'ホーム', salary: '給料', categories: '項目', expenses: '入出金' }; return <button key={item.id} className={page === item.id && !moreOpen ? 'active' : ''} onClick={() => { setPage(item.id); setMoreOpen(false) }}><Icon size={20} /><span>{labels[item.id] ?? item.label}</span></button> })}<button className={moreOpen || !MOBILE_MAIN_PAGES.includes(page) ? 'active' : ''} aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}><span className="more-dots" aria-hidden="true">•••</span><span>その他</span></button></nav>
  </div>
}

function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`field ${className}`}><span>{label}</span>{children}</label>
}

function Metric({ icon, label, value, tone, foot }: { icon: ReactNode; label: string; value: string; tone: string; foot?: string }) {
  return <div className="panel metric-card"><span className={`metric-icon ${tone}`}>{icon}</span><span className="metric-label">{label}</span><b className="metric-value">{value}</b>{foot && <small className="metric-foot">{foot}</small>}</div>
}

function Progress({ value }: { value: number }) {
  return <div className="progress-track"><span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><span><Wallet size={18} /></span><p>{text}</p></div>
}

export default App
