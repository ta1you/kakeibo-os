import { useRef, useState } from 'react'
import { Calculator, X } from 'lucide-react'
import { CASH_DENOMINATIONS, cashSubtotal, totalCashAmount } from '../utils/cash'

interface CashDenominationCalculatorProps {
  onApply: (amount: number) => void
}

const moneyLabel = (amount: bigint) => `¥${amount.toLocaleString('ja-JP')}`

export default function CashDenominationCalculator({ onApply }: CashDenominationCalculatorProps) {
  const [counts, setCounts] = useState<Record<number, string>>({})
  const dialogRef = useRef<HTMLDialogElement>(null)
  const total = totalCashAmount(counts)

  return (
    <div className="denomination-calculator">
      <button type="button" className="denomination-open" onClick={() => {
        dialogRef.current?.showModal()
        dialogRef.current?.querySelector<HTMLInputElement>('input')?.focus()
      }}><Calculator size={15} /> 金種から金額を計算</button>
      <dialog className="denomination-dialog" ref={dialogRef} aria-labelledby="denomination-dialog-title">
        <div className="denomination-dialog-header">
          <div><h2 id="denomination-dialog-title">金種から金額を計算</h2><p className="muted">枚数・個数を入力すると小計と合計を自動計算します。</p></div>
          <button type="button" className="icon-button" aria-label="金種計算を閉じる" onClick={() => dialogRef.current?.close()}><X size={18} /></button>
        </div>
        <div className="denomination-content">
        <div className="denomination-table-wrap">
          <table className="denomination-table">
            <thead><tr><th scope="col">金種</th><th scope="col">枚数・個数</th><th scope="col">小計</th></tr></thead>
            <tbody>
              {CASH_DENOMINATIONS.map((denomination) => {
                const count = counts[denomination] ?? ''
                const subtotal = cashSubtotal(denomination, count)
                return (
                  <tr key={denomination}>
                    <th scope="row">{denomination.toLocaleString('ja-JP')}円</th>
                    <td><input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      aria-label={`${denomination.toLocaleString('ja-JP')}円の枚数・個数`}
                      value={count}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.preventDefault()
                      }}
                      onChange={(event) => setCounts((current) => ({ ...current, [denomination]: event.target.value }))}
                    /></td>
                    <td>{subtotal === null ? '—' : subtotal === 0n ? '¥-' : moneyLabel(subtotal)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot><tr><th scope="row" colSpan={2}>合計</th><td>{total === null ? '上限超過または入力を確認' : total === 0 ? '¥-' : `¥${total.toLocaleString('ja-JP')}`}</td></tr></tfoot>
          </table>
        </div>
        <div className="denomination-dialog-actions">
        <button type="button" className="secondary-button" onClick={() => dialogRef.current?.close()}>キャンセル</button>
        <button type="button" className="primary-button denomination-apply" disabled={total === null || total === 0} onClick={() => {
          if (total === null) return
          onApply(total)
          dialogRef.current?.close()
        }}>
          合計を金額欄に反映
        </button>
        </div>
      </div>
      </dialog>
    </div>
  )
}
