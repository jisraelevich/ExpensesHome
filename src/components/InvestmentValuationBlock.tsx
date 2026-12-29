import { useEffect, useState } from 'react';
import { Investment, InvestmentMonthly, InvestmentValuation } from '../types';
import Modal from './Modal';
import MoneyInput from './MoneyInput';
import ConfirmModal from './ConfirmModal';
import DataService from '../services/DataService';
import { formatCurrency, getNextMonth } from '../utils/helpers';

interface Props {
  investment: Investment;
  month: string; // Selected month 'YYYY-MM'
  valuations: InvestmentValuation[]; // All valuations (any investment)
  monthlyItems: InvestmentMonthly[]; // All monthly payments (any investment)
  dollarRate: number; // ARS per USD (today's rate), 0 when unknown
  onAddValuation: (valuation: InvestmentValuation) => Promise<unknown>;
  onUpdateValuation: (id: string, updates: Partial<InvestmentValuation>) => Promise<unknown>;
  onDeleteValuation: (id: string) => Promise<unknown>;
  onAddMonthly: (monthly: InvestmentMonthly) => Promise<unknown>;
  onUpdateMonthly: (id: string, updates: Partial<InvestmentMonthly>) => Promise<unknown>;
  onRefresh: () => void;
}

interface Draft {
  id?: string;
  month: string;
  grossARS: number;
  netARS: number;
}

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  fontSize: '13px',
  border: '1px solid #ddd',
  borderRadius: '4px',
} as const;

const cellInputStyle = { ...inputStyle, padding: '4px 6px', fontSize: '12px', textAlign: 'right' } as const;

const labelStyle = { fontSize: '12px', display: 'block', marginBottom: '4px' } as const;

const GRID_COLUMNS = '80px 1fr 1fr 1fr 36px';
const MAX_GRID_MONTHS = 600;

/** Money field inside the grid: edits freely and saves only when the field is left with a changed value. */
function MoneyCell({ value, onCommit }: { value: number; onCommit: (value: number) => Promise<void> }) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <MoneyInput
      value={local}
      onValueChange={setLocal}
      onBlur={() => {
        if (local !== value) void onCommit(local);
      }}
      style={cellInputStyle}
    />
  );
}

export default function InvestmentValuationBlock({
  investment,
  month,
  valuations,
  monthlyItems,
  dollarRate,
  onAddValuation,
  onUpdateValuation,
  onDeleteValuation,
  onAddMonthly,
  onUpdateMonthly,
  onRefresh,
}: Props) {
  const [showGrid, setShowGrid] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<InvestmentValuation | null>(null);
  const [error, setError] = useState('');

  const mine = valuations.filter((v) => v.investmentId === investment.id);
  const myPayments = monthlyItems.filter((m) => m.investmentId === investment.id);

  // Last value loaded in the selected month or earlier
  const latest = mine
    .filter((v) => v.month <= month)
    .sort((a, b) => b.month.localeCompare(a.month))[0];

  const totalPaid = myPayments
    .filter((m) => m.month <= month)
    .reduce((sum, m) => sum + (m.amountPerPayment || 0), 0);

  const usd = (ars: number) => (dollarRate > 0 ? formatCurrency(ars / dollarRate, 'USD') : null);

  // One row per month from the start of the investment up to the selected month (newest first)
  const gridMonths = (() => {
    const months = new Set<string>();
    for (const v of mine) months.add(v.month);
    for (const p of myPayments) months.add(p.month);
    let m = investment.startDate?.slice(0, 7) || investment.startMonth;
    for (let i = 0; m && m <= month && i < MAX_GRID_MONTHS; i++) {
      months.add(m);
      m = getNextMonth(m);
    }
    return Array.from(months)
      .filter((x) => x <= month)
      .sort((a, b) => b.localeCompare(a));
  })();

  const commitValuation = async (m: string, field: 'grossARS' | 'netARS', value: number) => {
    const id = `val-${investment.id}-${m}`;
    try {
      if (mine.some((v) => v.id === id)) {
        await onUpdateValuation(id, { [field]: value });
      } else if (value !== 0) {
        const now = new Date().toISOString();
        await onAddValuation({
          id,
          investmentId: investment.id,
          month: m,
          grossARS: field === 'grossARS' ? value : 0,
          netARS: field === 'netARS' ? value : 0,
          createdAt: now,
          updatedAt: now,
        });
      }
      onRefresh();
    } catch (err) {
      console.error('Error saving valuation:', err);
    }
  };

  const commitPayment = async (m: string, value: number) => {
    const existing = myPayments.find((p) => p.month === m);
    try {
      if (existing) {
        await onUpdateMonthly(existing.id, { amountPerPayment: value });
      } else if (value !== 0) {
        const now = new Date().toISOString();
        await onAddMonthly({
          id: `${investment.id}-${m}`,
          investmentId: investment.id,
          month: m,
          currentPaymentNumber: DataService.calculatePaymentNumberFromDate(investment.startDate, `${m}-01`),
          amountPerPayment: value,
          isPaid: false,
          createdAt: now,
          updatedAt: now,
        });
      }
      onRefresh();
    } catch (err) {
      console.error('Error saving payment:', err);
    }
  };

  // Edit from the card: the selected month's value, starting from the last loaded one when the month is empty
  const openEdit = () => {
    const current = mine.find((v) => v.month === month);
    const source = current ?? latest;
    setError('');
    setDraft({
      id: current?.id,
      month,
      grossARS: source?.grossARS ?? 0,
      netARS: source?.netARS ?? 0,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    try {
      const id = draft.id ?? `val-${investment.id}-${draft.month}`;
      if (mine.some((v) => v.id === id)) {
        await onUpdateValuation(id, { grossARS: draft.grossARS, netARS: draft.netARS });
      } else {
        const now = new Date().toISOString();
        await onAddValuation({
          id,
          investmentId: investment.id,
          month: draft.month,
          grossARS: draft.grossARS,
          netARS: draft.netARS,
          createdAt: now,
          updatedAt: now,
        });
      }
      setDraft(null);
      onRefresh();
    } catch (err) {
      console.error('Error saving valuation:', err);
      setError('Could not save');
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await onDeleteValuation(toDelete.id);
      onRefresh();
    } catch (err) {
      console.error('Error deleting valuation:', err);
    }
    setToDelete(null);
  };

  const amountCell = (ars: number) => (
    <div>
      <div style={{ fontWeight: 600 }}>{formatCurrency(ars, 'ARS')}</div>
      <div style={{ fontSize: '10px', color: '#666' }}>{usd(ars) ? `≈ ${usd(ars)}` : 'no USD rate'}</div>
    </div>
  );

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setShowGrid(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setShowGrid(true);
        }}
        title="Click to see the month by month grid"
        style={{
          cursor: 'pointer',
          borderTop: '1px solid #eee',
          paddingTop: '8px',
          fontSize: '12px',
        }}
      >
        {latest ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '10px', color: '#999' }}>Current value</div>
                {amountCell(latest.grossARS)}
              </div>
              <div>
                <div style={{ fontSize: '10px', color: '#999' }}>Net</div>
                {amountCell(latest.netARS)}
              </div>
            </div>
            <div style={{ fontSize: '10px', color: '#999', marginTop: '4px' }}>
              {latest.month === month ? `Loaded for ${month}` : `As of ${latest.month} (last loaded)`}
              {dollarRate > 0 && ` · USD at today's rate $${dollarRate.toLocaleString('en-US')}`}
            </div>
          </>
        ) : (
          <div style={{ color: '#999', textAlign: 'center' }}>No valuation yet</div>
        )}
        <div style={{ marginTop: '6px', fontSize: '11px', color: '#444' }}>
          <strong>Total paid:</strong> {formatCurrency(totalPaid, investment.currency)}
          <span style={{ color: '#999' }}> (payments up to {month})</span>
        </div>
        <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
          <button
            className="button button-secondary"
            style={{ flex: 1, fontSize: '11px', padding: '6px 8px' }}
            onClick={(e) => {
              e.stopPropagation();
              openEdit();
            }}
          >
            ✏️ Edit value & net
          </button>
          <button
            className="button button-secondary"
            style={{ flex: 1, fontSize: '11px', padding: '6px 8px' }}
            onClick={(e) => {
              e.stopPropagation();
              setShowGrid(true);
            }}
          >
            📅 Month by month
          </button>
        </div>
      </div>

      <Modal
        isOpen={showGrid}
        title={`${investment.name} — month by month up to ${month}`}
        onClose={() => setShowGrid(false)}
        size="large"
      >
        <div style={{ display: 'grid', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '13px' }}>
            <span>
              <strong>Total paid:</strong> {formatCurrency(totalPaid, investment.currency)}
            </span>
            {latest && (
              <span>
                <strong>Value:</strong> {formatCurrency(latest.grossARS, 'ARS')} · <strong>Net:</strong>{' '}
                {formatCurrency(latest.netARS, 'ARS')}
              </span>
            )}
          </div>
          <div style={{ fontSize: '11px', color: '#666' }}>
            Edit the amounts right in the row (saved when you leave the field). Payment is in {investment.currency};
            value and net are in ARS.
          </div>

          <div style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: GRID_COLUMNS,
                gap: '6px',
                padding: '4px 8px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#666',
                position: 'sticky',
                top: 0,
                background: '#fff',
              }}
            >
              <span>Month</span>
              <span>Payment ({investment.currency})</span>
              <span>Current value (ARS)</span>
              <span>Net (ARS)</span>
              <span />
            </div>
            {gridMonths.map((m) => {
              const payment = myPayments.find((p) => p.month === m);
              const valuation = mine.find((v) => v.month === m);
              return (
                <div
                  key={m}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: GRID_COLUMNS,
                    gap: '6px',
                    alignItems: 'center',
                    padding: '4px 8px',
                    borderRadius: '4px',
                    background: m === month ? '#f0f9ff' : 'transparent',
                  }}
                >
                  <span style={{ color: '#666', fontSize: '13px' }}>{m}</span>
                  <MoneyCell value={payment?.amountPerPayment ?? 0} onCommit={(v) => commitPayment(m, v)} />
                  <MoneyCell value={valuation?.grossARS ?? 0} onCommit={(v) => commitValuation(m, 'grossARS', v)} />
                  <MoneyCell value={valuation?.netARS ?? 0} onCommit={(v) => commitValuation(m, 'netARS', v)} />
                  {valuation ? (
                    <button
                      className="button button-danger"
                      title="Delete this month's value and net"
                      style={{ padding: '2px 6px' }}
                      onClick={() => setToDelete(valuation)}
                    >
                      🗑️
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!draft}
        title={`Edit value & net — ${draft?.month ?? ''}`}
        onClose={() => setDraft(null)}
        size="small"
      >
        {draft && (
          <form onSubmit={handleSave} style={{ display: 'grid', gap: '12px' }}>
            <div>
              <label style={labelStyle}>Current value (ARS)</label>
              <MoneyInput
                value={draft.grossARS}
                onValueChange={(grossARS) => setDraft({ ...draft, grossARS })}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Net (ARS)</label>
              <MoneyInput
                value={draft.netARS}
                onValueChange={(netARS) => setDraft({ ...draft, netARS })}
                style={inputStyle}
              />
            </div>
            {error && <div style={{ color: '#dc2626', fontSize: '12px' }}>{error}</div>}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="submit" className="button button-primary" style={{ flex: 1 }}>
                Save
              </button>
              <button type="button" className="button button-secondary" style={{ flex: 1 }} onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        isOpen={!!toDelete}
        title="Delete value & net"
        message={toDelete && <>Delete the value and net of {toDelete.month}? The payment of that month is not touched.</>}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
