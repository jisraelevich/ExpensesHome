import { useEffect, useMemo, useState } from 'react';
import { StorageData } from '../types';
import {
  AREAS,
  Amount,
  Currency,
  ITEM_CATEGORIES,
  ITEM_COLORS,
  MonthReport,
  addAmounts,
  availableYears,
  computeItemSeries,
  computeMonth,
  emptyAmount,
  formatAmount,
  getMonthAverageRate,
  listItemOptions,
  monthsOfYear,
  percentChange,
  pick,
  shortMonth,
} from '../utils/reportData';
import { getCurrentMonth, getPreviousMonth } from '../utils/helpers';
import BarChart from '../components/charts/BarChart';
import LineChart from '../components/charts/LineChart';
import DonutChart, { DonutSlice } from '../components/charts/DonutChart';
import './reports.css';

interface ReportsPageProps {
  data: StorageData;
  month: string;
}

type Tab = 'year' | 'category' | 'item' | 'compare' | 'rate';

const EXPENSE_SHADES = ['#0ea5e9', '#38bdf8', '#0284c7', '#22d3ee', '#075985', '#06b6d4', '#7dd3fc', '#0e7490'];

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escape = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = rows.map((row) => row.map(escape).join(',')).join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function ChangeCell({ change }: { change: number | null }) {
  if (change === null) return <td>-</td>;
  const cls = change > 0.05 ? 'change-up' : change < -0.05 ? 'change-down' : '';
  return (
    <td className={cls}>
      {change > 0 ? '+' : ''}
      {change.toFixed(1)}%
    </td>
  );
}

export default function ReportsPage({ data, month }: ReportsPageProps) {
  const currentMonth = month || getCurrentMonth();
  const [tab, setTab] = useState<Tab>('year');
  const [currency, setCurrency] = useState<Currency>('ARS');
  const [year, setYear] = useState(Number(currentMonth.slice(0, 4)));
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [catMonth, setCatMonth] = useState(currentMonth);
  const [monthB, setMonthB] = useState(currentMonth);
  const [monthA, setMonthA] = useState(getPreviousMonth(currentMonth));
  const [itemCategory, setItemCategory] = useState('electricity');
  const [itemId, setItemId] = useState('');
  const [itemCurrency, setItemCurrency] = useState<Currency>('ARS');

  // Follow the month selected at the top of the app
  useEffect(() => {
    if (!month) return;
    setCatMonth(month);
    setMonthB(month);
    setMonthA(getPreviousMonth(month));
    setYear(Number(month.slice(0, 4)));
  }, [month]);

  const hasRate = (data.dollarRates ?? []).some((r) => r.realValue > 0);
  const cur: Currency = hasRate ? currency : 'ARS';
  const other: Currency = cur === 'ARS' ? 'USD' : 'ARS';
  const years = useMemo(() => availableYears(data, year), [data, year]);

  const months = useMemo(() => monthsOfYear(year), [year]);
  const reports = useMemo(() => months.map((m) => computeMonth(data, m)), [data, months]);
  const yearTotal = useMemo(() => reports.reduce((sum, r) => addAmounts(sum, r.total), emptyAmount()), [reports]);

  const money = (value: number, c: Currency = cur, decimals = 0) => formatAmount(value, c, decimals);
  const labelOf = (m: string) => `${shortMonth(m)} ${m.slice(0, 4)}`;

  // ---------- Year overview ----------
  const monthsWithData = reports.filter((r) => r.total.arsEq > 0 || r.total.usdEq > 0);
  const average = monthsWithData.length ? pick(yearTotal, cur) / monthsWithData.length : 0;
  const peak = monthsWithData.reduce<MonthReport | null>(
    (best, r) => (!best || pick(r.total, cur) > pick(best.total, cur) ? r : best),
    null
  );

  const exportYearCsv = () => {
    const header = ['Area', 'Currency', ...months, 'Year'];
    const rows: (string | number)[][] = [header];
    const addRows = (label: string, get: (r: MonthReport) => Amount, total: Amount) => {
      rows.push([label, 'ARS', ...reports.map((r) => get(r).arsEq.toFixed(2)), total.arsEq.toFixed(2)]);
      rows.push([label, 'USD', ...reports.map((r) => get(r).usdEq.toFixed(2)), total.usdEq.toFixed(2)]);
    };
    AREAS.forEach((a) =>
      addRows(
        a.label,
        (r) => r.areas[a.key],
        reports.reduce((sum, r) => addAmounts(sum, r.areas[a.key]), emptyAmount())
      )
    );
    addRows('Total', (r) => r.total, yearTotal);
    rows.push(['Dollar rate', 'ARS per USD', ...reports.map((r) => (r.rate ? r.rate.rate : '')), '']);
    downloadCsv(`report_${year}.csv`, rows);
  };

  const renderYear = () => (
    <>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-card-label">Total {year}</div>
          <div className="stat-card-value">{money(pick(yearTotal, cur))}</div>
          <div className="stat-card-change">{hasRate ? `≈ ${money(pick(yearTotal, other), other)}` : 'No dollar rate yet'}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Monthly average</div>
          <div className="stat-card-value">{money(average)}</div>
          <div className="stat-card-change">{monthsWithData.length} months with data</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Highest month</div>
          <div className="stat-card-value">{peak ? money(pick(peak.total, cur)) : '-'}</div>
          <div className="stat-card-change">{peak ? labelOf(peak.month) : ''}</div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Monthly spending by area ({cur})</h3>
        <BarChart
          labels={months.map(shortMonth)}
          series={AREAS.map((a) => ({
            name: a.label,
            color: a.color,
            values: reports.map((r) => pick(r.areas[a.key], cur)),
          }))}
          format={(v) => money(v, cur)}
        />
      </div>

      <div className="card">
        <div className="report-toolbar" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>Detail by month</h3>
          <button className="button button-secondary" onClick={exportYearCsv}>
            Download CSV
          </button>
        </div>
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Area</th>
                {months.map((m) => (
                  <th key={m}>{shortMonth(m)}</th>
                ))}
                <th>Year</th>
              </tr>
            </thead>
            <tbody>
              {AREAS.map((a) => {
                const total = reports.reduce((sum, r) => addAmounts(sum, r.areas[a.key]), emptyAmount());
                return (
                  <tr key={a.key}>
                    <td>
                      <span className="report-dot" style={{ background: a.color }} />
                      {a.label}
                    </td>
                    {reports.map((r) => {
                      const value = pick(r.areas[a.key], cur);
                      return (
                        <td key={r.month}>
                          {value ? money(value) : '-'}
                          {hasRate && value ? <span className="report-secondary">{money(pick(r.areas[a.key], other), other)}</span> : null}
                        </td>
                      );
                    })}
                    <td>
                      <strong>{money(pick(total, cur))}</strong>
                      {hasRate ? <span className="report-secondary">{money(pick(total, other), other)}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {reports.map((r) => (
                  <td key={r.month}>
                    {pick(r.total, cur) ? money(pick(r.total, cur)) : '-'}
                    {hasRate && pick(r.total, cur) ? <span className="report-secondary">{money(pick(r.total, other), other)}</span> : null}
                  </td>
                ))}
                <td>
                  {money(pick(yearTotal, cur))}
                  {hasRate ? <span className="report-secondary">{money(pick(yearTotal, other), other)}</span> : null}
                </td>
              </tr>
              <tr>
                <td>Dollar rate</td>
                {reports.map((r) => (
                  <td
                    key={r.month}
                    title={r.rate ? `${r.rate.date}${r.rate.source === 'month' ? '' : ' (carried from another month)'}` : ''}
                    style={{ fontWeight: 400 }}
                  >
                    {r.rate ? `${r.rate.source === 'month' ? '' : '~'}${money(r.rate.rate, 'ARS', 0)}` : '-'}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p style={{ fontSize: 11, color: '#888', marginBottom: 0 }}>
          Each month uses the latest dollar rate dated in that month. A "~" means the rate was carried from another month.
          Expenses created from credit cards and debts are not counted twice.
        </p>
      </div>
    </>
  );

  // ---------- By category ----------
  const periodReports = period === 'year' ? reports : [computeMonth(data, catMonth)];
  const categoryEntries = useMemo(() => {
    const entries: { label: string; color: string; amount: Amount }[] = [];
    const sumAreas = (key: (typeof AREAS)[number]['key']) =>
      periodReports.reduce((sum, r) => addAmounts(sum, r.areas[key]), emptyAmount());

    AREAS.filter((a) => a.key !== 'expenses').forEach((a) => entries.push({ label: a.label, color: a.color, amount: sumAreas(a.key) }));

    const categories: Record<string, Amount> = {};
    periodReports.forEach((r) =>
      Object.entries(r.expenseCategories).forEach(([name, amount]) => {
        categories[name] = addAmounts(categories[name] ?? emptyAmount(), amount);
      })
    );
    Object.entries(categories).forEach(([name, amount], i) =>
      entries.push({ label: `Expenses · ${name}`, color: EXPENSE_SHADES[i % EXPENSE_SHADES.length], amount })
    );

    return entries.filter((e) => pick(e.amount, cur) > 0).sort((a, b) => pick(b.amount, cur) - pick(a.amount, cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, period, catMonth, year, cur]);

  const categoryTotal = categoryEntries.reduce((sum, e) => sum + pick(e.amount, cur), 0);
  const maxCategory = categoryEntries.length ? pick(categoryEntries[0].amount, cur) : 0;

  const renderCategory = () => (
    <div className="card">
      <div className="report-toolbar">
        <h3 style={{ margin: 0 }}>Where the money goes</h3>
        <div className="report-controls">
          <div className="segmented">
            <button className={period === 'month' ? 'active' : ''} onClick={() => setPeriod('month')}>
              Month
            </button>
            <button className={period === 'year' ? 'active' : ''} onClick={() => setPeriod('year')}>
              Whole year {year}
            </button>
          </div>
          {period === 'month' && <input type="month" value={catMonth} onChange={(e) => e.target.value && setCatMonth(e.target.value)} />}
        </div>
      </div>

      {categoryEntries.length === 0 ? (
        <div className="chart-empty">No data for this period</div>
      ) : (
        <div className="report-grid-2">
          <DonutChart
            slices={categoryEntries.map<DonutSlice>((e) => ({ label: e.label, color: e.color, value: pick(e.amount, cur) }))}
            centerLabel={`Total ${cur}`}
            format={(v) => money(v, cur)}
          />
          <div>
            {categoryEntries.map((e) => {
              const value = pick(e.amount, cur);
              return (
                <div className="report-rank-row" key={e.label}>
                  <div className="report-rank-head">
                    <span>
                      <span className="report-dot" style={{ background: e.color }} />
                      {e.label}
                    </span>
                    <span>
                      <strong>{money(value)}</strong>
                      {hasRate ? <span style={{ color: '#999' }}> · {money(pick(e.amount, other), other)}</span> : null}
                      <span style={{ color: '#666' }}> · {categoryTotal ? ((value / categoryTotal) * 100).toFixed(1) : 0}%</span>
                    </span>
                  </div>
                  <div className="report-rank-bar">
                    <div style={{ width: `${maxCategory ? (value / maxCategory) * 100 : 0}%`, background: e.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  // ---------- By item ----------
  const itemOptions = useMemo(() => listItemOptions(data, itemCategory), [data, itemCategory]);
  const itemSeries = useMemo(() => computeItemSeries(data, itemCategory, itemId, months), [data, itemCategory, itemId, months]);
  const monthRates = useMemo(() => months.map((m) => getMonthAverageRate(data.dollarRates, m)), [data.dollarRates, months]);

  const renderItem = () => {
    const ic: Currency = hasRate ? itemCurrency : 'ARS';
    // Pesos: ARS + USD at the month's average rate. Dollars: USD + ARS / average rate.
    const convert = (ars: number, usd: number, rate: number | null) => {
      if (!rate) return ic === 'ARS' ? ars : usd;
      return ic === 'ARS' ? ars + usd * rate : usd + ars / rate;
    };
    const rows = itemSeries.map((s, i) => ({
      ...s,
      color: ITEM_COLORS[i % ITEM_COLORS.length],
      values: s.months.map((m, mi) => convert(m.ars, m.usd, monthRates[mi]?.rate ?? null)),
    }));
    const monthTotals = months.map((_, mi) => rows.reduce((sum, r) => sum + r.values[mi], 0));
    const grandTotal = monthTotals.reduce((a, b) => a + b, 0);
    const paidMonths = monthTotals.filter((v) => v > 0).length;
    const topIndex = monthTotals.reduce((best, v, i) => (v > monthTotals[best] ? i : best), 0);
    const categoryLabel = ITEM_CATEGORIES.find((c) => c.key === itemCategory)?.label ?? '';

    return (
      <>
        <div className="card">
          <div className="report-toolbar">
            <h3 style={{ margin: 0 }}>Paid by month ({ic === 'ARS' ? 'pesos' : 'dollars'})</h3>
            <div className="report-controls">
              <select
                value={itemCategory}
                onChange={(e) => {
                  setItemCategory(e.target.value);
                  setItemId('');
                }}
              >
                {ITEM_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
                <option value="">All {categoryLabel.toLowerCase()}</option>
                {itemOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select value={ic} onChange={(e) => setItemCurrency(e.target.value as Currency)} disabled={!hasRate}>
                <option value="ARS">Pesos (as paid)</option>
                <option value="USD">Dollars (converted)</option>
              </select>
            </div>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-card-label">Total paid {year}</div>
              <div className="stat-card-value">{money(grandTotal, ic)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-label">Monthly average</div>
              <div className="stat-card-value">{money(paidMonths ? grandTotal / paidMonths : 0, ic)}</div>
              <div className="stat-card-change">{paidMonths} months with payments</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-label">Highest month</div>
              <div className="stat-card-value">{monthTotals[topIndex] > 0 ? money(monthTotals[topIndex], ic) : '-'}</div>
              <div className="stat-card-change">{monthTotals[topIndex] > 0 ? labelOf(months[topIndex]) : ''}</div>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="chart-empty">There are no items in this category</div>
          ) : (
            <BarChart
              labels={months.map(shortMonth)}
              series={rows.map((r) => ({ name: r.label, color: r.color, values: r.values }))}
              format={(v) => money(v, ic)}
            />
          )}
        </div>

        {rows.length > 0 && (
          <div className="card">
            <div className="report-table-wrap">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    {months.map((m) => (
                      <th key={m}>{shortMonth(m)}</th>
                    ))}
                    <th>Year</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="report-dot" style={{ background: r.color }} />
                        {r.label}
                      </td>
                      {r.values.map((v, i) => (
                        <td key={months[i]}>{v ? money(v, ic) : '-'}</td>
                      ))}
                      <td>
                        <strong>{money(r.values.reduce((a, b) => a + b, 0), ic)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    {monthTotals.map((v, i) => (
                      <td key={months[i]}>{v ? money(v, ic) : '-'}</td>
                    ))}
                    <td>{money(grandTotal, ic)}</td>
                  </tr>
                  <tr>
                    <td>Average dollar rate</td>
                    {monthRates.map((r, i) => (
                      <td
                        key={months[i]}
                        title={r ? `${r.date}${r.source === 'month' ? '' : ' (carried from another month)'}` : ''}
                        style={{ fontWeight: 400 }}
                      >
                        {r ? `${r.source === 'month' ? '' : '~'}${money(r.rate, 'ARS', 0)}` : '-'}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <p style={{ fontSize: 11, color: '#888', marginBottom: 0 }}>
              Only paid items are counted, in the month they belong to. Conversions use the average of the dollar rates dated in that month
              (a "~" means the rate was carried from another month).
            </p>
          </div>
        )}
      </>
    );
  };

  // ---------- Month vs month ----------
  const reportA = useMemo(() => computeMonth(data, monthA), [data, monthA]);
  const reportB = useMemo(() => computeMonth(data, monthB), [data, monthB]);

  const renderCompare = () => {
    const rows = [
      ...AREAS.map((a) => ({ key: a.key as string, label: a.label, color: a.color, a: reportA.areas[a.key], b: reportB.areas[a.key] })),
      { key: 'total', label: 'Total', color: '#333', a: reportA.total, b: reportB.total },
    ];
    const rateChange = reportA.rate && reportB.rate ? percentChange(reportA.rate.rate, reportB.rate.rate) : null;

    return (
      <div className="card">
        <div className="report-toolbar">
          <h3 style={{ margin: 0 }}>Month vs month ({cur})</h3>
          <div className="report-controls">
            <input type="month" value={monthA} onChange={(e) => e.target.value && setMonthA(e.target.value)} />
            <span>vs</span>
            <input type="month" value={monthB} onChange={(e) => e.target.value && setMonthB(e.target.value)} />
          </div>
        </div>

        <BarChart
          mode="grouped"
          labels={AREAS.map((a) => a.label)}
          series={[
            { name: labelOf(monthA), color: '#94a3b8', values: AREAS.map((a) => pick(reportA.areas[a.key], cur)) },
            { name: labelOf(monthB), color: '#667eea', values: AREAS.map((a) => pick(reportB.areas[a.key], cur)) },
          ]}
          format={(v) => money(v, cur)}
        />

        <div className="report-table-wrap" style={{ marginTop: 14 }}>
          <table className="report-table" style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th>Area</th>
                <th>{labelOf(monthA)}</th>
                <th>{labelOf(monthB)}</th>
                <th>Change in pesos</th>
                <th>Change in dollars</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className={row.key === 'total' ? 'report-total-row' : ''}>
                  <td>
                    <span className="report-dot" style={{ background: row.color }} />
                    {row.label}
                  </td>
                  <td>{pick(row.a, cur) ? money(pick(row.a, cur)) : '-'}</td>
                  <td>{pick(row.b, cur) ? money(pick(row.b, cur)) : '-'}</td>
                  <ChangeCell change={percentChange(row.a.arsEq, row.b.arsEq)} />
                  <ChangeCell change={hasRate ? percentChange(row.a.usdEq, row.b.usdEq) : null} />
                </tr>
              ))}
              <tr>
                <td>Dollar rate</td>
                <td>{reportA.rate ? money(reportA.rate.rate, 'ARS', 2) : '-'}</td>
                <td>{reportB.rate ? money(reportB.rate.rate, 'ARS', 2) : '-'}</td>
                <ChangeCell change={rateChange} />
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: 11, color: '#888', marginBottom: 0 }}>
          Comparing the pesos change with the dollars change shows how much of an increase is just the dollar moving.
        </p>
      </div>
    );
  };

  // ---------- Dollar rate ----------
  const renderRate = () => {
    if (!hasRate) {
      return (
        <div className="card">
          <div className="chart-empty">Add dollar rates in the Dollar Rates tab to see this report.</div>
        </div>
      );
    }
    const baseArs = reports.find((r) => r.total.arsEq > 0)?.total.arsEq ?? 0;
    const baseUsd = reports.find((r) => r.total.usdEq > 0)?.total.usdEq ?? 0;

    return (
      <>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Dollar rate by month (ARS per USD)</h3>
          <LineChart
            labels={months.map(shortMonth)}
            series={[
              {
                name: 'Dollar rate',
                color: '#f59e0b',
                values: reports.map((r) => (r.rate && r.rate.source === 'month' ? r.rate.rate : null)),
              },
            ]}
            format={(v) => money(v, 'ARS', 2)}
          />
          <p style={{ fontSize: 11, color: '#888', marginBottom: 0 }}>Only months with a rate of their own are plotted (the latest rate of each month).</p>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Spending index (first month with data = 100)</h3>
          <LineChart
            labels={months.map(shortMonth)}
            series={[
              {
                name: 'In pesos',
                color: '#667eea',
                values: reports.map((r) => (baseArs && r.total.arsEq > 0 ? (r.total.arsEq / baseArs) * 100 : null)),
              },
              {
                name: 'In dollars',
                color: '#10b981',
                values: reports.map((r) => (baseUsd && r.total.usdEq > 0 ? (r.total.usdEq / baseUsd) * 100 : null)),
              },
            ]}
            format={(v) => v.toFixed(1)}
          />
          <p style={{ fontSize: 11, color: '#888', marginBottom: 0 }}>
            If the pesos line rises faster than the dollars line, part of the increase comes from the exchange rate.
          </p>
        </div>

        <div className="card">
          <div className="report-table-wrap">
            <table className="report-table" style={{ minWidth: 420 }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Rate used</th>
                  <th>Rate date</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.month}>
                    <td>{labelOf(r.month)}</td>
                    <td>{r.rate ? money(r.rate.rate, 'ARS', 2) : '-'}</td>
                    <td>{r.rate?.date ?? '-'}</td>
                    <td>{!r.rate ? '-' : r.rate.source === 'month' ? 'This month' : r.rate.source === 'carried' ? 'Carried from earlier' : 'Nearest later'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'year', label: '📅 Year overview' },
    { id: 'category', label: '🍩 By category' },
    { id: 'item', label: '🔎 By item' },
    { id: 'compare', label: '⚖️ Month vs month' },
    { id: 'rate', label: '💵 Dollar rate' },
  ];

  return (
    <div className="page">
      <div className="page-header">
        <h2>📋 Reports</h2>
        <div className="page-actions">
          <button className="button button-secondary" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </div>

      <div className="report-toolbar">
        <div className="report-tabs">
          {tabs.map((t) => (
            <button key={t.id} className={`report-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="report-controls">
          {(tab === 'year' || tab === 'rate' || tab === 'item' || (tab === 'category' && period === 'year')) && (
            <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
          {tab !== 'rate' && tab !== 'item' && (
            <div className="segmented" title={hasRate ? 'Show amounts in' : 'Add a dollar rate to see dollars'}>
              <button className={cur === 'ARS' ? 'active' : ''} onClick={() => setCurrency('ARS')}>
                ARS
              </button>
              <button className={cur === 'USD' ? 'active' : ''} onClick={() => setCurrency('USD')} disabled={!hasRate}>
                USD
              </button>
            </div>
          )}
        </div>
      </div>

      {!hasRate && tab !== 'rate' && (
        <div className="report-note">There are no dollar rates yet, so everything is shown in pesos. Add a rate in the Dollar Rates tab to see dollar equivalents.</div>
      )}

      {tab === 'year' && renderYear()}
      {tab === 'category' && renderCategory()}
      {tab === 'item' && renderItem()}
      {tab === 'compare' && renderCompare()}
      {tab === 'rate' && renderRate()}
    </div>
  );
}
