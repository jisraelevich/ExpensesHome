import { useState } from 'react';
import { Investment, InvestmentValuation } from '../types';
import Modal from './Modal';
import MoneyInput from './MoneyInput';
import ConfirmModal from './ConfirmModal';
import { formatCurrency, generateId } from '../utils/helpers';

interface Props {
  investment: Investment;
  month: string; // Selected month 'YYYY-MM'
  valuations: InvestmentValuation[]; // All valuations (any investment)
  dollarRate: number; // ARS per USD (today's rate), 0 when unknown
  onAdd: (valuation: InvestmentValuation) => Promise<unknown>;
  onUpdate: (id: string, updates: Partial<InvestmentValuation>) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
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

const labelStyle = { fontSize: '12px', display: 'block', marginBottom: '4px' } as const;

export default function InvestmentValuationBlock({
  investment,
  month,
  valuations,
  dollarRate,
  onAdd,
  onUpdate,
  onDelete,
  onRefresh,
}: Props) {
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<InvestmentValuation | null>(null);
  const [error, setError] = useState('');

  // Newest first; only valuations of the selected month or earlier count
  const history = valuations
    .filter((v) => v.investmentId === investment.id && v.month <= month)
    .sort((a, b) => b.month.localeCompare(a.month));
  const latest = history[0];

  const usd = (ars: number) => (dollarRate > 0 ? formatCurrency(ars / dollarRate, 'USD') : null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.month || draft.month > month) {
      setError(`Month must be ${month} or earlier`);
      return;
    }
    try {
      const id = draft.id ?? `val-${investment.id}-${draft.month}`;
      const existing = valuations.find((v) => v.id === id);
      if (existing) {
        await onUpdate(id, { grossARS: draft.grossARS, netARS: draft.netARS });
      } else {
        const now = new Date().toISOString();
        await onAdd({
          id: id || generateId(),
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
      await onDelete(toDelete.id);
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
        onClick={() => setShowHistory(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setShowHistory(true);
        }}
        title="Click to see the valuation history"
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
          <div style={{ color: '#999', textAlign: 'center' }}>No valuation yet — click to add</div>
        )}
      </div>

      <Modal
        isOpen={showHistory}
        title={`${investment.name} — valuation up to ${month}`}
        onClose={() => setShowHistory(false)}
        size="medium"
      >
        <div style={{ display: 'grid', gap: '12px' }}>
          <div>
            <button
              className="button button-primary"
              onClick={() => {
                setError('');
                setDraft({
                  month,
                  grossARS: latest?.grossARS ?? 0,
                  netARS: latest?.netARS ?? 0,
                });
              }}
            >
              + Add
            </button>
          </div>
          {history.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#999' }}>No valuations up to {month}</p>
          ) : (
            <div style={{ display: 'grid', gap: '4px' }}>
              {history.map((v) => (
                <div
                  key={v.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '80px 1fr 1fr auto',
                    gap: '8px',
                    alignItems: 'center',
                    padding: '6px 8px',
                    borderRadius: '4px',
                    fontSize: '13px',
                    background: v.month === month ? '#f0f9ff' : '#fafafa',
                  }}
                >
                  <span style={{ color: '#666' }}>{v.month}</span>
                  <span>
                    <small style={{ color: '#999' }}>Value </small>
                    {formatCurrency(v.grossARS, 'ARS')}
                  </span>
                  <span>
                    <small style={{ color: '#999' }}>Net </small>
                    {formatCurrency(v.netARS, 'ARS')}
                  </span>
                  <span style={{ display: 'flex', gap: '4px' }}>
                    <button
                      className="button button-secondary"
                      title="Edit"
                      onClick={() => {
                        setError('');
                        setDraft({ id: v.id, month: v.month, grossARS: v.grossARS, netARS: v.netARS });
                      }}
                    >
                      ✏️
                    </button>
                    <button className="button button-danger" title="Delete" onClick={() => setToDelete(v)}>
                      🗑️
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={!!draft}
        title={draft?.id ? 'Edit valuation' : 'Add valuation'}
        onClose={() => setDraft(null)}
        size="small"
      >
        {draft && (
          <form onSubmit={handleSave} style={{ display: 'grid', gap: '12px' }}>
            <div>
              <label style={labelStyle}>Month *</label>
              <input
                type="month"
                value={draft.month}
                max={month}
                disabled={!!draft.id}
                onChange={(e) => setDraft({ ...draft, month: e.target.value })}
                required
                style={inputStyle}
              />
              {!draft.id && valuations.some((v) => v.id === `val-${investment.id}-${draft.month}`) && (
                <small style={{ color: '#b45309' }}>This month already has a value: saving will replace it.</small>
              )}
            </div>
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
        title="Delete valuation"
        message={toDelete && <>Delete the valuation of {toDelete.month}?</>}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
