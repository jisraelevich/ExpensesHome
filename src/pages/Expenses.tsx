import React, { useState, useEffect } from 'react';
import { useTable, useAppData } from '../hooks';
import { Expense, CreditCardMonthly, DebtMonthly, Debt } from '../types';
import ExpenseForm from '../components/ExpenseForm';
import { getCurrentDate } from '../utils/helpers';
import MoneyInput from '../components/MoneyInput';
import ConfirmModal from '../components/ConfirmModal';
import DataService from '../services/DataService';
import { useDialog } from '../components/DialogProvider';

interface ExpensesPageProps {
  month: string;
  onRefresh: () => void;
}

export default function ExpensesPage({ month, onRefresh }: ExpensesPageProps) {
  const { items, addItem, updateItem, deleteItem, refresh } = useTable<Expense>('expenses');
  const { data } = useAppData();
  const [showForm, setShowForm] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState<Expense | undefined>();
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { alert } = useDialog();
  
  // Auto-populate expenses from credit cards and debts for current month
  useEffect(() => {
    const syncToExpenses = async () => {
      if (!data?.creditCardsMonthly && !data?.debtsMonthly) return;

      // Always work on one fresh snapshot of the stored data (not on the page state, which may be stale)
      const fresh = await DataService.loadAllData();
      const storedExpenses = fresh.expenses ?? [];
      let changed = false;

      // Auto-synced rows the user deleted for this month must not come back
      const skipped = new Set(fresh.config.carryForwardSkipped ?? []);
      const isSkipped = (id: string) => skipped.has(`expenses|${month}|${id.toLowerCase()}`);

      // Finds the generated row by its stable id (legacy rows: by description, only if not id-based)
      const findGenerated = (id: string, description: string) =>
        storedExpenses.find((exp) => exp.id === id) ??
        storedExpenses.find(
          (exp) =>
            exp.month === month && exp.isFromRule && !exp.id.startsWith('rule-') && exp.description === description
        );

      const addItem = async (expense: Expense) => {
        await DataService.addToTable<Expense>('expenses', expense);
        storedExpenses.push(expense);
        changed = true;
      };
      const updateItem = async (id: string, updates: Partial<Expense>) => {
        await DataService.updateInTable<Expense>('expenses', id, updates);
        changed = true;
      };
      
      // Sync credit cards (rows that already exist are updated even when the amount drops to 0)
      const ccForMonth = fresh.creditCardsMonthly?.filter((cc: CreditCardMonthly) => cc.month === month) || [];
      
      for (const cc of ccForMonth) {
        const ccCard = fresh.creditCards?.find(c => c.id === cc.creditCardId);
        if (!ccCard) continue;
        
        // Stable id: every browser generates the same record for the same card + month
        const newId = `rule-cc-${cc.creditCardId}-${month}`;
        const existingExpense = findGenerated(newId, ccCard.bankName);
        
        if (!existingExpense) {
          if (!(cc.amountPesos > 0 || cc.amountDollars > 0)) continue;
          if (isSkipped(newId)) continue;
          const newExpense: Expense = {
            id: newId,
            description: ccCard.bankName,
            amountPesos: cc.amountPesos,
            amountDollars: cc.amountDollars,
            category: 'Credit Card',
            status: 'later',
            fromCreditCard: true,
            month,
            isFromRule: true,
            notes: `Auto-generated from ${ccCard.bankName} (${ccCard.cardType.toUpperCase()})`,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          await addItem(newExpense);
        } else {
          // UPDATE existing expense if amounts have changed
          if (existingExpense.amountPesos !== cc.amountPesos || existingExpense.amountDollars !== cc.amountDollars) {
            await updateItem(existingExpense.id, {
              amountPesos: cc.amountPesos,
              amountDollars: cc.amountDollars,
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }
      
      // Sync debts marked as expenses
      const debtsForMonth = fresh.debtsMonthly?.filter(
        (dm: DebtMonthly) => dm.month === month
      ) || [];
      
      for (const dm of debtsForMonth) {
        const debt = fresh.debts?.find((d: Debt) => d.id === dm.debtId);
        if (!debt || !debt.isExpense) continue;
        
        const totalAmount = dm.subpayments?.reduce((sum: number, sp: any) => sum + sp.amountARS, 0) || 0;
        const totalUSD = dm.subpayments?.reduce((sum: number, sp: any) => sum + sp.amountUSD, 0) || 0;
        
        {
          const newId = `rule-debt-${debt.id}-${month}`;
          const existingExpense = findGenerated(newId, debt.name);
          
          if (!existingExpense) {
            if (!(totalAmount > 0 || totalUSD > 0)) continue;
            if (isSkipped(newId)) continue;
            const newExpense: Expense = {
              id: newId,
              description: debt.name,
              amountPesos: totalAmount,
              amountDollars: totalUSD,
              category: 'Debts',
              status: 'later',
              fromCreditCard: false,
              month,
              isFromRule: true,
              notes: `Auto-generated from ${debt.name}`,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            await addItem(newExpense);
          } else {
            // UPDATE existing expense if amounts have changed
            if (existingExpense.amountPesos !== totalAmount || existingExpense.amountDollars !== totalUSD) {
              await updateItem(existingExpense.id, {
                amountPesos: totalAmount,
                amountDollars: totalUSD,
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
      }
      
      // Copying manual expenses from earlier months is done by DataService.carryForward (see App.tsx)

      // Show what is stored (the page state was loaded before this sync ran)
      if (changed && !cancelled) await refresh();
    };
    
    let cancelled = false;
    syncToExpenses().catch((err) => console.error('Expenses sync failed:', err));
    return () => {
      cancelled = true;
    };
  }, [month, data]);
  
  const currentMonth = items.filter((exp) => exp.month === month);
  
  // Separate rule-based and manual expenses
  const ruleBasedExpenses = currentMonth.filter(exp => exp.isFromRule);
  const manualExpenses = currentMonth.filter(exp => !exp.isFromRule);
  
  // Group manual expenses by category
  const groupedManualExpenses = manualExpenses.reduce((groups: Record<string, Expense[]>, exp) => {
    const category = exp.category || 'Uncategorized';
    if (!groups[category]) groups[category] = [];
    groups[category].push(exp);
    return groups;
  }, {});
  
  // Group rule-based by category
  const groupedRuleExpenses = ruleBasedExpenses.reduce((groups: Record<string, Expense[]>, exp) => {
    const category = exp.category || 'Uncategorized';
    if (!groups[category]) groups[category] = [];
    groups[category].push(exp);
    return groups;
  }, {});
  
  // All categories in order: rules first, then manual
  const allCategories = [...Object.keys(groupedRuleExpenses), ...Object.keys(groupedManualExpenses)];

  // Get latest dollar rate for currency conversion
  const latestRate = data?.dollarRates && data.dollarRates.length > 0
    ? data.dollarRates[data.dollarRates.length - 1].realValue
    : 200;

  const statusColors: Record<string, string> = {
    done: 'success',
    now: 'warning',
    later: 'info',
  };

  const handleSave = async (expense: Expense) => {
    try {
      const existing = items.find((exp) => exp.id === expense.id);
      if (existing) {
        await updateItem(expense.id, expense);
      } else {
        await addItem(expense);
      }
      setShowForm(false);
      setSelectedExpense(undefined);
      onRefresh();
    } catch (error) {
      console.error('Error saving expense:', error);
    }
  };

  const normalizeName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

  // Renames the expense in every month; returns false when nothing was changed
  const handleRename = async (expense: Expense, newName: string): Promise<boolean> => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === expense.description) return false;
    const duplicate = manualExpenses.some(
      (e) => e.id !== expense.id && normalizeName(e.description) === normalizeName(trimmed)
    );
    if (duplicate) {
      await alert(`"${trimmed}" already exists in ${month}.`, 'Duplicate expense');
      return false;
    }
    await DataService.renameExpense(expense.description, trimmed);
    await refresh();
    onRefresh();
    return true;
  };

  const handleEditNotes = async (expenseId: string, newNotes: string) => {
    const expense = currentMonth.find((e) => e.id === expenseId);
    const notes = newNotes.trim();
    if (expense && notes !== (expense.notes ?? '')) {
      await updateItem(expenseId, { notes: notes || undefined });
      onRefresh();
    }
  };

  // Enter saves (leaves the field), Escape restores the original text
  const commitKeys = (original: string) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key === 'Escape') {
      e.currentTarget.value = original;
      e.currentTarget.blur();
    }
  };

  const handleEditAmountPesos = async (expenseId: string, newAmount: number) => {
    const expense = currentMonth.find((e) => e.id === expenseId);
    if (expense) {
      await updateItem(expenseId, { amountPesos: newAmount });
      onRefresh();
    }
  };

  const handleEditAmountDollars = async (expenseId: string, newAmount: number) => {
    const expense = currentMonth.find((e) => e.id === expenseId);
    if (expense) {
      await updateItem(expenseId, { amountDollars: newAmount });
      onRefresh();
    }
  };

  const handleEditCategory = async (expenseId: string, newCategory: string) => {
    const expense = currentMonth.find((e) => e.id === expenseId);
    const category = newCategory.trim();
    if (expense && category !== (expense.category ?? '')) {
      await updateItem(expenseId, { category: category || undefined });
      onRefresh();
    }
  };

  const handleEditStatus = async (expenseId: string, newStatus: 'done' | 'now' | 'later') => {
    const expense = currentMonth.find((e) => e.id === expenseId);
    if (expense && expense.status !== newStatus) {
      // Marking as done saves today's date and the exchange rate (for historical reports), like the add form
      const updates: Partial<Expense> =
        newStatus === 'done'
          ? { status: newStatus, dollarRateAtDone: latestRate, doneDate: getCurrentDate() }
          : { status: newStatus, dollarRateAtDone: undefined, doneDate: undefined };
      await updateItem(expenseId, updates);
      onRefresh();
    }
  };

  const handleEditFromCreditCard = async (expenseId: string, fromCreditCard: boolean) => {
    const expense = currentMonth.find((e) => e.id === expenseId);
    if (expense) {
      await updateItem(expenseId, { fromCreditCard });
      onRefresh();
    }
  };

  const closeDeleteDialog = () => {
    setExpenseToDelete(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!expenseToDelete) return;
    try {
      const removed = await deleteItem(expenseToDelete.id);
      // Not found in storage: the grid was out of date, reload it from storage
      if (!removed) await refresh();
      // Keep it deleted: carry-forward must not copy it back from an earlier month
      await DataService.skipCarryForward(
        'expenses',
        expenseToDelete.month,
        expenseToDelete.isFromRule ? expenseToDelete.id : expenseToDelete.description
      );
      closeDeleteDialog();
      onRefresh();
    } catch (error) {
      console.error('Error deleting expense:', error);
      setDeleteError('Could not delete the expense. Please try again.');
    }
  };

  const totalPesos = currentMonth.reduce((sum, exp) => sum + exp.amountPesos, 0);

  // Calculate totals by status
  // DONE: use saved rate per expense, LATER/NOW: use current rate
  const doneExpenses = currentMonth.filter(exp => exp.status === 'done');
  const donePesos = doneExpenses.reduce((sum, exp) => sum + exp.amountPesos, 0);
  const doneUSD = doneExpenses.reduce((sum, exp) => {
    const rate = (exp as any).dollarRateSavedWhenDone || latestRate;
    return sum + (exp.amountPesos / rate);
  }, 0);

  const laterExpenses = currentMonth.filter(exp => exp.status === 'later');
  const laterPesos = laterExpenses.reduce((sum, exp) => sum + exp.amountPesos, 0);
  const laterUSD = laterPesos / latestRate;

  const nowExpenses = currentMonth.filter(exp => exp.status === 'now');
  const nowPesos = nowExpenses.reduce((sum, exp) => sum + exp.amountPesos, 0);
  const nowUSD = nowPesos / latestRate;

  // Calculate totals by category - respecting saved rates for DONE
  const categoryTotals = allCategories.map(category => {
    const isRuleCategory = groupedRuleExpenses[category];
    const expenses = isRuleCategory ? groupedRuleExpenses[category] : groupedManualExpenses[category];
    
    const categoryPesos = expenses.reduce((sum, exp) => sum + exp.amountPesos, 0);
    
    // For DONE expenses: use saved rate, for others: use current rate
    const categoryUSD = expenses.reduce((sum, exp) => {
      if (exp.status === 'done') {
        const rate = (exp as any).dollarRateSavedWhenDone || latestRate;
        return sum + (exp.amountPesos / rate);
      } else {
        return sum + (exp.amountPesos / latestRate);
      }
    }, 0);
    
    return {
      category,
      categoryPesos,
      categoryUSD,
      isRule: !!isRuleCategory,
    };
  });

  // Convert total ARS to USD: sum of all statuses with their respective rates
  const totalUSD = doneUSD + laterUSD + nowUSD;

  return (
    <div className="page">
      <ConfirmModal
        isOpen={expenseToDelete !== null}
        title="Delete expense"
        message={
          <>
            <p style={{ margin: '0 0 8px 0' }}>
              Delete <strong>{expenseToDelete?.description || 'this expense'}</strong> for {month}?
            </p>
            <p style={{ margin: 0, color: '#888', fontSize: '12px' }}>This cannot be undone.</p>
            {expenseToDelete?.isFromRule && (
              <p style={{ margin: '8px 0 0 0', color: '#888', fontSize: '12px' }}>
                This row is auto-synced from the credit card / debt data. It will not be recreated for {month}; the card or debt amount itself is not changed.
              </p>
            )}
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
        <h2>💰 Expenses</h2>
        <button 
          className="button button-primary"
          onClick={() => {
            setSelectedExpense(undefined);
            setShowForm(!showForm);
          }}
        >
          {showForm ? 'Cancel' : '+ Add Expense'}
        </button>
      </div>

      {showForm && (
        <div className="card">
          <ExpenseForm 
            month={month}
            dollarRate={latestRate}
            onSave={handleSave}
            onCancel={() => {
              setShowForm(false);
              setSelectedExpense(undefined);
            }}
            initialData={selectedExpense}
          />
        </div>
      )}

      {currentMonth.length === 0 ? (
        <div className="card">
          <p style={{ textAlign: 'center', color: '#999' }}>No expenses for this month</p>
        </div>
      ) : (
        <>
          {/* Rate Info */}
          <div className="card" style={{ backgroundColor: '#f0f8ff', borderLeft: '4px solid #0084ff', padding: '12px' }}>
            <p style={{ margin: 0, fontSize: '12px', color: '#0084ff', fontWeight: 500 }}>
              💱 <strong>ACTIVE EXCHANGE RATE:</strong> 1 USD = <strong style={{ fontSize: '14px', color: '#0066cc' }}>${latestRate.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong> ARS
            </p>
            <p style={{ margin: '4px 0 0 0', fontSize: '10px', color: '#0084ff' }}>
              All ARS amounts are converted to USD using this rate in the summary below
            </p>
          </div>

          {/* Category Totals - ARS only with USD equivalent */}
          <div className="card">
            <h3 style={{ marginTop: 0, marginBottom: '12px', fontSize: '14px', fontWeight: 600 }}>📊 Totals by Category</h3>
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', 
              gap: '12px',
              maxHeight: '400px',
              overflowY: 'auto'
            }}>
              {categoryTotals.filter(cat => cat.categoryPesos > 0).map((cat) => (
                <div key={cat.category} style={{ 
                  padding: '12px', 
                  backgroundColor: cat.isRule ? '#fffacd' : '#f9f9f9', 
                  borderRadius: '6px', 
                  borderLeft: `4px solid ${cat.isRule ? '#ff9800' : '#999'}`,
                  fontSize: '12px'
                }}>
                  <p style={{ margin: '0 0 8px 0', fontWeight: 600, fontSize: '13px' }}>
                    {cat.category === 'Credit Card' && '💳'} {cat.category === 'Debts' && '💰'} {cat.category !== 'Credit Card' && cat.category !== 'Debts' && '📁'} {cat.category}
                  </p>
                  <p style={{ margin: '0 0 4px 0', fontSize: '11px', color: '#666' }}>
                    ARS: ${cat.categoryPesos.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </p>
                  <p style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: '#0066cc', backgroundColor: '#e8f4f8', padding: '6px', borderRadius: '3px' }}>
                    = ${cat.categoryUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Summary - 4 sections: ALL, Later, Now, Done - ARS only with USD equivalent */}
          <div className="card">
            <h3 style={{ marginTop: 0, marginBottom: '12px', fontSize: '14px', fontWeight: 600 }}>📈 Summary by Status</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' }}>
              {/* ALL */}
              <div style={{ padding: '12px', backgroundColor: '#f0f0f0', borderRadius: '6px', borderLeft: '4px solid #333' }}>
                <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#333', fontWeight: 600 }}>💼 ALL</p>
                <p style={{ margin: '0 0 6px 0', fontSize: '11px', color: '#666' }}>
                  ARS: ${totalPesos.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </p>
                <p style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: '#333', backgroundColor: '#fff', padding: '6px', borderRadius: '3px' }}>
                  = ${totalUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
                </p>
              </div>

              {/* LATER */}
              <div style={{ padding: '12px', backgroundColor: '#f3f0ff', borderRadius: '6px', borderLeft: '4px solid #8b5cf6' }}>
                <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#8b5cf6', fontWeight: 600 }}>📅 LATER</p>
                <p style={{ margin: '0 0 6px 0', fontSize: '11px', color: '#666' }}>
                  ARS: ${laterPesos.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </p>
                <p style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: '#8b5cf6', backgroundColor: '#f9f7ff', padding: '6px', borderRadius: '3px' }}>
                  = ${laterUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
                </p>
              </div>

              {/* NOW */}
              <div style={{ padding: '12px', backgroundColor: '#fffbf0', borderRadius: '6px', borderLeft: '4px solid #f59e0b' }}>
                <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#f59e0b', fontWeight: 600 }}>⏳ NOW</p>
                <p style={{ margin: '0 0 6px 0', fontSize: '11px', color: '#666' }}>
                  ARS: ${nowPesos.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </p>
                <p style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: '#f59e0b', backgroundColor: '#fffcf5', padding: '6px', borderRadius: '3px' }}>
                  = ${nowUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
                </p>
              </div>

              {/* DONE */}
              <div style={{ padding: '12px', backgroundColor: '#f0fdf4', borderRadius: '6px', borderLeft: '4px solid #10b981' }}>
                <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#10b981', fontWeight: 600 }}>✅ DONE</p>
                <p style={{ margin: '0 0 6px 0', fontSize: '11px', color: '#666' }}>
                  ARS: ${donePesos.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </p>
                <p style={{ margin: 0, fontSize: '12px', fontWeight: 600, color: '#10b981', backgroundColor: '#f7fdf9', padding: '6px', borderRadius: '3px' }}>
                  = ${doneUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
                </p>
                <p style={{ margin: '6px 0 0 0', fontSize: '10px', color: '#10b981', fontStyle: 'italic' }}>
                  💾 Using saved rates at payment time
                </p>
              </div>
            </div>
          </div>

          {/* List */}
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ tableLayout: 'fixed', width: '950px', minWidth: '950px' }}>
              <thead>
                <tr>
                  <th style={{ width: '220px', padding: '8px 4px' }}>Description</th>
                  <th style={{ width: '110px', padding: '8px 4px' }}>Amount (ARS)</th>
                  <th style={{ width: '110px', padding: '8px 4px' }}>Amount (USD)</th>
                  <th style={{ width: '90px', padding: '8px 4px' }}>Category</th>
                  <th style={{ width: '110px', padding: '8px 4px' }}>Status</th>
                  <th style={{ width: '60px', padding: '8px 4px' }}>From CC</th>
                  <th style={{ width: '60px', padding: '8px 4px' }}>Actions</th>
                  <th style={{ width: '190px', padding: '8px 4px' }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {allCategories.map((category) => {
                  const isRuleCategory = groupedRuleExpenses[category];
                  const expenses = isRuleCategory ? groupedRuleExpenses[category] : groupedManualExpenses[category];
                  
                  return (
                    <React.Fragment key={category}>
                      {/* Category Header */}
                      <tr style={{ backgroundColor: isRuleCategory ? '#fffacd' : '#f9f9f9', fontWeight: 'bold' }}>
                        <td colSpan={8} style={{ paddingTop: '12px', paddingBottom: '6px' }}>
                          {category === 'Credit Card' && '💳 Credit Cards'}
                          {category === 'Debts' && '💰 Debts'}
                          {category !== 'Credit Card' && category !== 'Debts' && `📁 ${category}`}
                          {isRuleCategory && ' (Auto-synced)'}
                        </td>
                      </tr>
                      {/* Expenses under category */}
                      {expenses.map((exp) => (
                        <React.Fragment key={exp.id}>
                          <tr style={{ backgroundColor: exp.isFromRule ? '#f5f5f5' : 'transparent' }}>
                            {exp.isFromRule ? (
                              <>
                                <td style={{ fontSize: '12px', fontWeight: '500', padding: '4px 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={exp.description}>
                                  {exp.description || '-'}
                                </td>
                                <td style={{ fontSize: '12px', fontFamily: 'monospace', textAlign: 'right', padding: '4px 2px' }}>
                                  ${exp.amountPesos.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                                </td>
                                <td style={{ fontSize: '12px', fontFamily: 'monospace', textAlign: 'right', padding: '4px 2px' }}>
                                  ${exp.amountDollars.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </td>
                                <td style={{ fontSize: '12px', color: '#666', padding: '4px 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={exp.category}>
                                  {exp.category || '-'}
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <div className="status-button-group inline">
                                    <button type="button" data-status="later" className={`${exp.status === 'later' ? 'active' : ''}`} onClick={() => handleEditStatus(exp.id, 'later')}>📅</button>
                                    <button type="button" data-status="now" className={`${exp.status === 'now' ? 'active' : ''}`} onClick={() => handleEditStatus(exp.id, 'now')}>⏳</button>
                                    <button type="button" data-status="done" className={`${exp.status === 'done' ? 'active' : ''}`} onClick={() => handleEditStatus(exp.id, 'done')}>✅</button>
                                  </div>
                                </td>
                                <td style={{ textAlign: 'center', fontSize: '12px', color: '#999', padding: '4px 2px' }}>
                                  {exp.fromCreditCard ? '✓' : '-'}
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <span title="Auto-synced from credit cards / debts" style={{ fontSize: '11px', color: '#999' }}>🔒</span>
                                </td>
                                <td style={{ fontSize: '11px', color: '#666', padding: '4px 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={exp.notes ?? ''}>
                                  {exp.notes || ''}
                                </td>
                              </>
                            ) : (
                              <>
                                <td style={{ padding: '4px 2px' }}>
                                  <input key={`${exp.id}-desc-${exp.description}`} type="text" style={{ width: '100%', padding: '2px 3px', minHeight: '22px', fontSize: '12px', lineHeight: '1', border: '1px solid #ccc', borderRadius: '3px', backgroundColor: '#fff' }} placeholder="Description" title="Name (applies to all months)" defaultValue={exp.description} onFocus={(e) => e.target.select()} onBlur={async (e) => { const input = e.currentTarget; const renamed = await handleRename(exp, input.value); if (!renamed) input.value = exp.description; }} onKeyDown={commitKeys(exp.description)} />
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <MoneyInput style={{ width: '100%', padding: '2px 3px', minHeight: '22px', fontSize: '12px', lineHeight: '1', fontFamily: 'monospace', border: '1px solid #ccc', borderRadius: '3px', backgroundColor: '#fff' }} value={exp.amountPesos} onValueChange={(v) => handleEditAmountPesos(exp.id, v)} />
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <MoneyInput style={{ width: '100%', padding: '2px 3px', minHeight: '22px', fontSize: '12px', lineHeight: '1', fontFamily: 'monospace', border: '1px solid #ccc', borderRadius: '3px', backgroundColor: '#fff' }} value={exp.amountDollars} onValueChange={(v) => handleEditAmountDollars(exp.id, v)} />
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <input key={`${exp.id}-cat-${exp.category ?? ''}`} type="text" style={{ width: '100%', padding: '2px 3px', minHeight: '22px', fontSize: '12px', lineHeight: '1', border: '1px solid #ccc', borderRadius: '3px', backgroundColor: '#fff' }} placeholder="Category" defaultValue={exp.category ?? ''} onFocus={(e) => e.target.select()} onBlur={(e) => handleEditCategory(exp.id, e.currentTarget.value)} onKeyDown={commitKeys(exp.category ?? '')} />
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <div className="status-button-group inline">
                                    <button type="button" data-status="later" className={`${exp.status === 'later' ? 'active' : ''}`} onClick={() => handleEditStatus(exp.id, 'later')}>📅</button>
                                    <button type="button" data-status="now" className={`${exp.status === 'now' ? 'active' : ''}`} onClick={() => handleEditStatus(exp.id, 'now')}>⏳</button>
                                    <button type="button" data-status="done" className={`${exp.status === 'done' ? 'active' : ''}`} onClick={() => handleEditStatus(exp.id, 'done')}>✅</button>
                                  </div>
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <label style={{ cursor: 'pointer' }}>
                                    <input type="checkbox" checked={exp.fromCreditCard} onChange={(e) => handleEditFromCreditCard(exp.id, e.target.checked)} />
                                    {exp.fromCreditCard ? '✓' : '-'}
                                  </label>
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <button className="button button-small" title="Delete this expense" onClick={() => setExpenseToDelete(exp)}>🗑️</button>
                                </td>
                                <td style={{ padding: '4px 2px' }}>
                                  <input key={`${exp.id}-notes-${exp.notes ?? ''}`} type="text" maxLength={120} title={exp.notes ?? ''} style={{ width: '100%', padding: '2px 3px', minHeight: '22px', fontSize: '11px', lineHeight: '1', color: '#666', textOverflow: 'ellipsis', border: '1px solid #ccc', borderRadius: '3px', backgroundColor: '#fff' }} placeholder="Notes" defaultValue={exp.notes ?? ''} onFocus={(e) => e.target.select()} onBlur={(e) => handleEditNotes(exp.id, e.currentTarget.value)} onKeyDown={commitKeys(exp.notes ?? '')} />
                                </td>
                              </>
                            )}
                          </tr>
                          {/* Show saved rate info for DONE expenses */}
                          {exp.status === 'done' && (exp as any).dollarRateSavedWhenDone && (
                            <tr style={{ backgroundColor: '#f0fdf4' }}>
                              <td colSpan={8} style={{ padding: '4px 8px', fontSize: '11px', color: '#10b981', fontStyle: 'italic' }}>
                                💾 <strong>Saved Rate:</strong> 1 USD = ${(exp as any).dollarRateSavedWhenDone.toLocaleString('en-US', { minimumFractionDigits: 2 })} ARS (Equivalent: ${(exp.amountPesos / (exp as any).dollarRateSavedWhenDone).toLocaleString('en-US', { minimumFractionDigits: 2 })} USD)
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
