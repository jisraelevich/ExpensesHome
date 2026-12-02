import { useState } from 'react';
import { useTable } from '../hooks';
import { Service } from '../types';
import ServiceForm from '../components/ServiceForm';
import ConfirmModal from '../components/ConfirmModal';
import DataService from '../services/DataService';
import MoneyInput from '../components/MoneyInput';
import { useDialog } from '../components/DialogProvider';
import { getCurrentDate } from '../utils/helpers';
import './admin.css';

interface ServicesPageProps {
  month: string;
  onRefresh: () => void;
}

export default function ServicesPage({ month, onRefresh }: ServicesPageProps) {
  const { items, addItem, updateItem, deleteItem, refresh } = useTable<Service>('services');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState<Service | undefined>();
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { alert } = useDialog();
  
  const currentMonth = items.filter((svc) => svc.month === month);
  const totalAmount = currentMonth.reduce((sum, svc) => sum + svc.amountPesos, 0);

  const normalizeName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const nameExistsInMonth = (name: string, exceptId?: string) =>
    currentMonth.some((s) => s.id !== exceptId && normalizeName(s.description) === normalizeName(name));

  // Renames the service in every month; returns false when the change was rejected
  const handleRename = async (service: Service, newName: string): Promise<boolean> => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === service.description) return false;
    if (nameExistsInMonth(trimmed, service.id)) {
      await alert(`"${trimmed}" already exists in ${month}.`, 'Duplicate service');
      return false;
    }
    await DataService.renameService(service.description, trimmed);
    await refresh();
    onRefresh();
    return true;
  };

  const handleSave = async (service: Service) => {
    try {
      const existing = items.find((svc) => svc.id === service.id);
      if (!existing && nameExistsInMonth(service.description)) {
        await alert(`"${service.description.trim()}" already exists in ${month}.`, 'Duplicate service');
        return;
      }
      if (existing) {
        await updateItem(service.id, service);
      } else {
        await addItem(service);
      }
      setShowForm(false);
      setSelectedService(undefined);
      onRefresh();
    } catch (error) {
      console.error('Error saving service:', error);
    }
  };

  const handleEditDueDay = async (serviceId: string, newDueDay: number) => {
    const service = currentMonth.find((s) => s.id === serviceId);
    if (service) {
      const day = Math.max(1, Math.min(31, newDueDay));
      const dueDate = `${month}-${String(day).padStart(2, '0')}`;
      await updateItem(serviceId, { dueDay: day, dueDate });
      onRefresh();
    }
  };

  const handleEditAmount = async (serviceId: string, newAmount: number) => {
    const service = currentMonth.find((s) => s.id === serviceId);
    if (service) {
      await updateItem(serviceId, { amountPesos: newAmount });
      onRefresh();
    }
  };

  const handleTogglePaid = async (serviceId: string, isPaid: boolean) => {
    const service = currentMonth.find((s) => s.id === serviceId);
    if (service) {
      const paidDate = isPaid ? getCurrentDate().split('T')[0] : undefined;
      await updateItem(serviceId, { isPaid, paidDate });
      onRefresh();
    }
  };

  const handleEditPaidDate = async (serviceId: string, newPaidDate: string) => {
    const service = currentMonth.find((s) => s.id === serviceId);
    if (service) {
      await updateItem(serviceId, { paidDate: newPaidDate });
      onRefresh();
    }
  };

  const closeDeleteDialog = () => {
    setServiceToDelete(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!serviceToDelete) return;
    try {
      const removed = await deleteItem(serviceToDelete.id);
      // Not found in storage: the grid was out of date, reload it from storage
      if (!removed) await refresh();
      // Keep it deleted: carry-forward must not copy it back from an earlier month
      await DataService.skipCarryForward('services', serviceToDelete.month, serviceToDelete.description);
      closeDeleteDialog();
      onRefresh();
    } catch (error) {
      console.error('Error deleting service:', error);
      setDeleteError('Could not delete the service. Please try again.');
    }
  };

  return (
    <div className="page">
      <ConfirmModal
        isOpen={serviceToDelete !== null}
        title="Delete service"
        message={
          <>
            <p style={{ margin: '0 0 8px 0' }}>
              Delete <strong>{serviceToDelete?.description}</strong> for {month}?
            </p>
            <p style={{ margin: 0, color: '#888', fontSize: '12px' }}>This cannot be undone.</p>
            {deleteError && <p style={{ margin: '8px 0 0 0', color: '#c0392b', fontSize: '12px' }}>{deleteError}</p>}
          </>
        }
        confirmLabel="Accept"
        cancelLabel="Cancel"
        danger
        onConfirm={confirmDelete}
        onCancel={closeDeleteDialog}
      />

      <div className="page-header">
        <h2>🧾 Services & Bills</h2>
        <button 
          className="button button-primary"
          onClick={() => {
            setSelectedService(undefined);
            setShowForm(!showForm);
          }}
        >
          {showForm ? 'Cancel' : '+ Add Service'}
        </button>
      </div>

      {showForm && (
        <div className="card">
          <ServiceForm 
            month={month}
            onSave={handleSave}
            onCancel={() => {
              setShowForm(false);
              setSelectedService(undefined);
            }}
            initialData={selectedService}
          />
        </div>
      )}

      {currentMonth.length === 0 ? (
        <div className="card">
          <p style={{ textAlign: 'center', color: '#999' }}>No services for this month</p>
        </div>
      ) : (
        <>
          {/* Summary */}
          <div className="card">
            <p style={{ margin: '0 0 4px 0', fontSize: '12px', color: '#666' }}>Total This Month</p>
            <p style={{ margin: 0, fontSize: '24px', fontWeight: 600 }}>
              ${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>

          {/* List */}
          <div className="card">
            <table className="table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Due Day</th>
                  <th>Amount (ARS)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {currentMonth.map((svc) => (
                  <tr key={svc.id}>
                    <td>
                      <input
                        key={`${svc.id}-${svc.description}`}
                        type="text"
                        defaultValue={svc.description}
                        title="Edit the name (applies to all months)"
                        style={{
                          width: '100%',
                          minWidth: '140px',
                          padding: '4px',
                          border: '1px solid #ccc',
                          borderRadius: '4px',
                        }}
                        onFocus={(e) => e.target.select()}
                        onBlur={async (e) => {
                          const input = e.currentTarget;
                          const renamed = await handleRename(svc, input.value);
                          if (!renamed) input.value = svc.description;
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                          if (e.key === 'Escape') {
                            e.currentTarget.value = svc.description;
                            e.currentTarget.blur();
                          }
                        }}
                      />
                      {svc.paymentUrl && (
                        <>
                          {' '}
                          <a
                            href={svc.paymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open payment link"
                            style={{ marginLeft: '4px' }}
                          >
                            🔗
                          </a>
                        </>
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        style={{
                          width: '50px',
                          padding: '4px',
                          border: '1px solid #ccc',
                          borderRadius: '4px',
                        }}
                        value={svc.dueDay}
                        onChange={(e) => handleEditDueDay(svc.id, parseInt(e.target.value))}
                        min="1"
                        max="31"
                      />
                    </td>
                    <td>
                      <MoneyInput
                        value={svc.amountPesos}
                        onValueChange={(v) => handleEditAmount(svc.id, v)}
                        style={{
                          width: '130px',
                          padding: '4px',
                          border: '1px solid #ccc',
                          borderRadius: '4px',
                        }}
                      />
                    </td>
                    <td>
                      <label style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={svc.isPaid}
                          onChange={(e) => handleTogglePaid(svc.id, e.target.checked)}
                        />
                        {svc.isPaid ? (
                          <span className="badge badge-success">✅ PAID</span>
                        ) : (
                          <span className="badge badge-warning">⏳ PENDING</span>
                        )}
                      </label>
                      {svc.isPaid && svc.paidDate && (
                        <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                          <input
                            type="date"
                            value={svc.paidDate}
                            onChange={(e) => handleEditPaidDate(svc.id, e.target.value)}
                            style={{
                              width: '120px',
                              padding: '4px',
                              border: '1px solid #ccc',
                              borderRadius: '4px',
                            }}
                          />
                        </div>
                      )}
                    </td>
                    <td>
                      <button
                        className="button button-small"
                        title="Delete this service"
                        onClick={() => setServiceToDelete(svc)}
                      >
                        🗑️
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
