import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { yen } from '../utils/finance'

interface DistributionPoint {
  name: string
  value: number
}

interface MonthlyPoint {
  month: string
  spending: number
  salary: number
}

interface CategoryExpense {
  name: string
  amount: number
}

interface BalancePoint {
  month: string
  balance: number
}

const palette = ['#4978f5', '#16a686', '#f3a94d', '#9373e8', '#eb7188', '#40a9c5', '#92ad47', '#d38c57', '#7b879b']

interface AnalyticsChartsProps {
  distribution: DistributionPoint[]
  monthData: MonthlyPoint[]
  categoryExpenses: CategoryExpense[]
  balanceTrend: BalancePoint[]
  month: string
  selectedCategoryName: string
}

export default function AnalyticsCharts({
  distribution,
  monthData,
  categoryExpenses,
  balanceTrend,
  month,
  selectedCategoryName,
}: AnalyticsChartsProps) {
  return (
    <>
      <div className="chart-grid">
        <section className="panel chart-panel">
          <div className="panel-head"><div><h3>給料の配分割合</h3><p className="muted">{month}・各項目の配分額</p></div></div>
          {distribution.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={66} outerRadius={102} paddingAngle={3}>
                    {distribution.map((item, index) => <Cell key={item.name} fill={palette[index % palette.length]} />)}
                  </Pie>
                  <Tooltip formatter={(value) => yen(Number(value))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState text="選択月の給料配分がありません。" />}
        </section>
        <section className="panel chart-panel">
          <div className="panel-head"><div><h3>月別の支出推移</h3><p className="muted">直近6か月</p></div></div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={monthData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} />
                <Tooltip formatter={(value) => yen(Number(value))} />
                <Line type="monotone" dataKey="spending" name="支出" stroke="#ef8c45" strokeWidth={3} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="salary" name="給料" stroke="#5480ed" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
      <section className="panel chart-panel full-chart">
        <div className="panel-head"><div><h3>項目別支出</h3><p className="muted">{month}の支出だけを集計</p></div></div>
        {categoryExpenses.length ? (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={categoryExpenses} margin={{ left: 10, right: 12, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" interval={0} angle={-15} textAnchor="end" height={58} />
                <YAxis />
                <Tooltip formatter={(value) => yen(Number(value))} />
                <Bar dataKey="amount" name="支出額" fill="#6084ee" radius={[7, 7, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : <EmptyState text="選択月の支出データはありません。" />}
      </section>
      <section className="panel chart-panel full-chart">
        <div className="panel-head"><div><h3>項目別残高の推移</h3><p className="muted">{selectedCategoryName}</p></div></div>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={balanceTrend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip formatter={(value) => yen(Number(value))} />
              <Line type="monotone" dataKey="balance" name="月末残高" stroke="#19a281" strokeWidth={3} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  )
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><p>{text}</p></div>
}
