import { useState } from 'react';
import { Service } from '../types';
import { generateId, getCurrentDate, normalizeUrl } from '../utils/helpers';
import MoneyInput from './MoneyInput';
import './forms.css';

interface ServiceFormProps {
  month: string;
  onSave: (service: Service) => Promise<void>;
  onCancel: () => void;
  initialData?: Service;
}

export default function ServiceForm({ month, onSave, onCancel, initialData }: ServiceFormProps) {
  const [loading, setLoading] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<Service>>(
    initialData || {
      type: 'electricity',
      description: '',
      dueDay: 15,
      dueDate: `${month}-15`,
      amountPesos: 0,
      isPaid: false,
      month,
    }
  );

  const handleDueDayChange = (dueDay: number) => {
    // Clamp to valid day range
    const day = Math.max(1, Math.min(31, dueDay));
    const dueDate = `${month}-${String(day).padStart(2, '0')}`;
    setFormData({ ...formData, dueDay: day, dueDate });
  };

  const handleIsPaidChange = (isPaid: boolean) => {
    if (isPaid && !formData.paidDate) {
      // Auto-set paidDate to today when marking as paid
      setFormData({ ...formData, isPaid, paidDate: getCurrentDate().split('T')[0] });
    } else {
      setFormData({ ...formData, isPaid });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const paymentUrl = normalizeUrl(formData.paymentUrl || '');
    if (paymentUrl === null) {
      setLinkError('Enter a valid web address (http or https), for example edesa.com.ar');
      return;
    }
    setLinkError(null);
    setLoading(true);

    try {
      const now = getCurrentDate();
      const service: Service = {
        id: initialData?.id || generateId(),
        serviceBaseId: initialData?.serviceBaseId,
        type: (formData.type as any) || 'electricity',
        description: (formData.description || '').trim(),
        dueDay: formData.dueDay || 15,
        dueDate: formData.dueDate || `${month}-15`,
        amountPesos: formData.amountPesos || 0,
        isPaid: formData.isPaid || false,
        paidDate: formData.paidDate,
        month: formData.month || month,
        paymentUrl: paymentUrl || undefined,
        identification: (formData.identification || '').trim().slice(0, 30) || undefined,
        createdAt: initialData?.createdAt || now,
        updatedAt: now,
      };

      await onSave(service);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form-container">
      <div className="form-grid">
        <div className="form-group">
          <label>Service name *</label>
          <input
            type="text"
            className="input-field"
            value={formData.description || ''}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            onFocus={(e) => e.target.select()}
            placeholder="e.g., EDESA, CLARO, AFIP"
            required
          />
        </div>

        <div className="form-group">
          <label>Type *</label>
          <select
            className="input-field"
            value={formData.type || 'electricity'}
            onChange={(e) => setFormData({ ...formData, type: e.target.value as Service['type'] })}
          >
            <option value="electricity">Electricity</option>
            <option value="gas">Gas</option>
            <option value="water">Water</option>
            <option value="phone">Phone</option>
            <option value="internet">Internet</option>
            <option value="taxes">Taxes</option>
            <option value="other">Other</option>
          </select>
        </div>

        <div className="form-group">
          <label>ID (account / customer number)</label>
          <input
            type="text"
            className="input-field"
            maxLength={30}
            value={formData.identification || ''}
            onChange={(e) => setFormData({ ...formData, identification: e.target.value })}
            placeholder="Optional"
          />
        </div>

        <div className="form-group">
          <label>Payment page link</label>
          <input
            type="text"
            inputMode="url"
            className="input-field"
            value={formData.paymentUrl || ''}
            onChange={(e) => setFormData({ ...formData, paymentUrl: e.target.value })}
            placeholder="e.g., edesa.com.ar"
          />
          {linkError && <small style={{ color: '#c0392b' }}>{linkError}</small>}
        </div>

        <div className="form-group">
          <label>Due Day of Month *</label>
          <input
            type="number"
            className="input-field"
            value={formData.dueDay || 15}
            onChange={(e) => handleDueDayChange(parseInt(e.target.value) || 15)}
            min="1"
            max="31"
            required
          />
        </div>

        <div className="form-group">
          <label>Amount (Pesos) *</label>
          <MoneyInput
            className="input-field"
            value={formData.amountPesos || 0}
            onValueChange={(amountPesos) => setFormData({ ...formData, amountPesos })}
            required
          />
        </div>

        <div className="form-group">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={formData.isPaid || false}
              onChange={(e) => handleIsPaidChange(e.target.checked)}
            />
            Mark as Paid
          </label>
        </div>

        {formData.isPaid && (
          <div className="form-group">
            <label>Paid Date</label>
            <input
              type="date"
              className="input-field"
              value={formData.paidDate || ''}
              onChange={(e) => setFormData({ ...formData, paidDate: e.target.value })}
              onFocus={(e) => e.target.select()}
            />
          </div>
        )}
      </div>

      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={loading}>
          {loading ? 'Saving...' : initialData ? 'Update Service' : 'Add Service'}
        </button>
        <button type="button" className="button button-secondary" onClick={onCancel} disabled={loading}>
          Cancel
        </button>
      </div>
    </form>
  );
}
