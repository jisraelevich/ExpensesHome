import { useState } from 'react';
import { useTable } from '../hooks';
import { Holder, HoldingEntry } from '../types';
import Modal from '../components/Modal';
import MoneyInput from '../components/MoneyInput';
import ConfirmModal from '../components/ConfirmModal';
import { formatCurrency, formatDate, generateId, getCurrentDate, round } from '../utils/helpers';

interface HoldingsPageProps {
  month: string;
  onRefresh: () => void;
}

interface EntryDraft {
  id?: string;
  date: string;
  amountUSD: number;
  description: string;
}

const POSITIVE = '#16a34a';
const NEGATIVE = '#dc2626';

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  fontSize: '13px',
  border: '1px solid #ddd',
  borderRadius: '4px',
} as const;

const labelStyle = { fontSize: '12px', display: 'block', marginBottom: '4px' } as const;

const amountColor = (amount: number) => (amount < 0 ? NEGATIVE : POSITIVE);

function lastDayOfMonth(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(year, m, 0).getDate()).padStart(2, '0')}`;
}

export default function HoldingsPage({ month, onRefresh }: HoldingsPageProps) {
  const { items: holders, addItem: addHolder, updateItem: updateHolder, deleteItem: deleteHolder } =
    useTable<Holder>('holders');
  const { items: entries, addItem: addEntry, updateItem: updateEntry, deleteItem: deleteEntry } =
    useTable<HoldingEntry>('holdingEntries');

  const [detailHolderId, setDetailHolderId] = useState<string | null>(null);
  const [holderDraft, setHolderDraft] = useState<{ id?: string; name: string } | null>(null);
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<HoldingEntry | null>(null);
  const [holderToDelete, setHolderToDelete] = useState<Holder | null>(null);
  const [formError, setFormError] = useState('');

  const maxDate = lastDayOfMonth(month);

  // Only movements dated in the selected month or earlier count (balance "as of" that month)
  const visibleEntries = (holderId: string) =>
    entries
      .filter((e) => e.holderId === holderId && e.date.slice(0, 7) <= month)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const totalFor = (holderId: string) =>
    round(visibleEntries(holderId).reduce((sum, e) => sum + e.amountUSD, 0));

  const activeHolders = holders.filter((h) => h.isActive);
  const detailHolder = holders.find((h) => h.id === detailHolderId);
  const detailEntries = detailHolder ? visibleEntries(detailHolder.id) : [];
  const detailTotal = detailHolder ? totalFor(detailHolder.id) : 0;

  const startNewEntry = () => {
    const today = getCurrentDate();
    setFormError('');
    setEntryDraft({
      date: today.slice(0, 7) === month ? today : `${month}-01`,
      amountUSD: 0,
      description: '',
    });
  };

  const handleSaveHolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holderDraft) return;
    const name = holderDraft.name.trim();
    if (!name) {
      setFormError('Name is required');
      return;
    }
    try {
      if (holderDraft.id) {
        await updateHolder(holderDraft.id, { name });
      } else {
        const now = new Date().toISOString();
        await addHolder({ id: generateId(), name, isActive: true, createdAt: now, updatedAt: now });
      }
      setHolderDraft(null);
      onRefresh();
    } catch (error) {
      console.error('Error saving person:', error);
      setFormError('Could not save');
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryDraft || !detailHolder) return;
    const description = entryDraft.description.trim();
    if (!entryDraft.date || entryDraft.date > maxDate) {
      setFormError(`Date must be on or before ${maxDate}`);
      return;
    }
    if (!entryDraft.amountUSD) {
      setFormError('Amount is required (positive or negative)');
      return;
    }
    if (!description) {
      setFormError('Description is required');
      return;
    }
    try {
      if (entryDraft.id) {
        await updateEntry(entryDraft.id, {
          date: entryDraft.date,
          amountUSD: entryDraft.amountUSD,
          description,
        });
      } else {
        const now = new Date().toISOString();
        await addEntry({
          id: generateId(),
          holderId: detailHolder.id,
          date: entryDraft.date,
          amountUSD: entryDraft.amountUSD,
          description,
          createdAt: now,
          updatedAt: now,
        });
      }
      setEntryDraft(null);
      onRefresh();
    } catch (error) {
      console.error('Error saving movement:', error);
      setFormError('Could not save');
    }
  };

  const handleDeleteEntry = async () => {
    if (!entryToDelete) return;
    try {
      await deleteEntry(entryToDelete.id);
      onRefresh();
    } catch (error) {
      console.error('Error deleting movement:', error);
    }
    setEntryToDelete(null);
  };

  const handleDeleteHolder = async () => {
    if (!holderToDelete) return;
    try {
      // Entries first, so a failure never leaves movements without a person
      for (const entry of entries.filter((en) => en.holderId === holderToDelete.id)) {
        await deleteEntry(entry.id);
      }
      await deleteHolder(holderToDelete.id);
      setDetailHolderId(null);
      onRefresh();
    } catch (error) {
      console.error('Error deleting person:', error);
    }
    setHolderToDelete(null);
  };

  return (
    <div className="page">
      <div className="page-header">
        <h2>🏦 Tenencias</h2>
        <button
          className="button button-primary"
          onClick={() => {
            setFormError('');
            setHolderDraft({ name: '' });
          }}
        >
          + Nueva persona
        </button>
      </div>

      {/* Person cards */}
      {activeHolders.length === 0 ? (
        <div className="card">
          <p style={{ textAlign: 'center', color: '#999' }}>No hay personas todavía</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
          {activeHolders.map((holder) => {
            const total = totalFor(holder.id);
            return (
              <div
                key={holder.id}
                role="button"
                tabIndex={0}
                onClick={() => setDetailHolderId(holder.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setDetailHolderId(holder.id);
                }}
                style={{
                  border: '1px solid #ddd',
                  borderRadius: '6px',
                  padding: '16px',
                  background: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ fontSize: '14px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  👤 {holder.name}
                </div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: amountColor(total) }}>
                  {formatCurrency(total, 'USD')}
                </div>
                <div style={{ fontSize: '11px', color: '#999' }}>USD hasta {month}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail (history up to the selected month) */}
      <Modal
        isOpen={!!detailHolder}
        title={detailHolder ? `${detailHolder.name} — hasta ${month}` : ''}
        onClose={() => setDetailHolderId(null)}
        size="medium"
      >
        {detailHolder && (
          <div style={{ display: 'grid', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '20px', fontWeight: 700, color: amountColor(detailTotal) }}>
                Total: {formatCurrency(detailTotal, 'USD')}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="button button-primary" onClick={startNewEntry}>
                  + Agregar
                </button>
                <button
                  className="button button-secondary"
                  onClick={() => {
                    setFormError('');
                    setHolderDraft({ id: detailHolder.id, name: detailHolder.name });
                  }}
                >
                  ✏️ Persona
                </button>
                <button className="button button-danger" onClick={() => setHolderToDelete(detailHolder)}>
                  🗑️
                </button>
              </div>
            </div>

            {detailEntries.length === 0 ? (
              <p style={{ textAlign: 'center', color: '#999' }}>Sin movimientos hasta {month}</p>
            ) : (
              <div style={{ display: 'grid', gap: '4px' }}>
                {detailEntries.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '90px 1fr auto auto',
                      gap: '8px',
                      alignItems: 'center',
                      padding: '6px 8px',
                      borderRadius: '4px',
                      fontSize: '13px',
                      background: entry.date.slice(0, 7) === month ? '#f0f9ff' : '#fafafa',
                    }}
                  >
                    <span style={{ color: '#666' }}>{formatDate(entry.date)}</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.description}</span>
                    <strong style={{ color: amountColor(entry.amountUSD) }}>
                      {formatCurrency(entry.amountUSD, 'USD')}
                    </strong>
                    <span style={{ display: 'flex', gap: '4px' }}>
                      <button
                        className="button button-secondary"
                        title="Edit"
                        onClick={() => {
                          setFormError('');
                          setEntryDraft({
                            id: entry.id,
                            date: entry.date,
                            amountUSD: entry.amountUSD,
                            description: entry.description,
                          });
                        }}
                      >
                        ✏️
                      </button>
                      <button className="button button-danger" title="Delete" onClick={() => setEntryToDelete(entry)}>
                        🗑️
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add / edit movement */}
      <Modal
        isOpen={!!entryDraft}
        title={entryDraft?.id ? 'Editar movimiento' : 'Agregar movimiento'}
        onClose={() => setEntryDraft(null)}
        size="small"
      >
        {entryDraft && (
          <form onSubmit={handleSaveEntry} style={{ display: 'grid', gap: '12px' }}>
            <div>
              <label style={labelStyle}>Fecha *</label>
              <input
                type="date"
                value={entryDraft.date}
                max={maxDate}
                onChange={(e) => setEntryDraft({ ...entryDraft, date: e.target.value })}
                required
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Monto USD * (negativo para restar)</label>
              <MoneyInput
                value={entryDraft.amountUSD}
                onValueChange={(amountUSD) => setEntryDraft({ ...entryDraft, amountUSD })}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Descripción *</label>
              <input
                type="text"
                value={entryDraft.description}
                onChange={(e) => setEntryDraft({ ...entryDraft, description: e.target.value })}
                required
                style={inputStyle}
              />
            </div>
            {formError && <div style={{ color: NEGATIVE, fontSize: '12px' }}>{formError}</div>}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="submit" className="button button-primary" style={{ flex: 1 }}>
                Guardar
              </button>
              <button type="button" className="button button-secondary" style={{ flex: 1 }} onClick={() => setEntryDraft(null)}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* New / rename person */}
      <Modal
        isOpen={!!holderDraft}
        title={holderDraft?.id ? 'Editar persona' : 'Nueva persona'}
        onClose={() => setHolderDraft(null)}
        size="small"
      >
        {holderDraft && (
          <form onSubmit={handleSaveHolder} style={{ display: 'grid', gap: '12px' }}>
            <div>
              <label style={labelStyle}>Nombre *</label>
              <input
                type="text"
                value={holderDraft.name}
                onChange={(e) => setHolderDraft({ ...holderDraft, name: e.target.value })}
                autoFocus
                required
                style={inputStyle}
              />
            </div>
            {formError && <div style={{ color: NEGATIVE, fontSize: '12px' }}>{formError}</div>}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="submit" className="button button-primary" style={{ flex: 1 }}>
                Guardar
              </button>
              <button type="button" className="button button-secondary" style={{ flex: 1 }} onClick={() => setHolderDraft(null)}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        isOpen={!!entryToDelete}
        title="Eliminar movimiento"
        message={
          entryToDelete && (
            <>
              ¿Eliminar "{entryToDelete.description}" ({formatCurrency(entryToDelete.amountUSD, 'USD')})?
            </>
          )
        }
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        danger
        onConfirm={handleDeleteEntry}
        onCancel={() => setEntryToDelete(null)}
      />

      <ConfirmModal
        isOpen={!!holderToDelete}
        title="Eliminar persona"
        message={
          holderToDelete && (
            <>¿Eliminar a {holderToDelete.name} y todos sus movimientos (de todos los meses)? No se puede deshacer.</>
          )
        }
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        danger
        onConfirm={handleDeleteHolder}
        onCancel={() => setHolderToDelete(null)}
      />
    </div>
  );
}
