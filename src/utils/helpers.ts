/**
 * Utility functions for common operations
 */

/**
 * Generate unique ID
 */
export function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Get current date in YYYY-MM-DD format
 */
export function getCurrentDate(): string {
  const now = new Date();
  return now.toISOString().split('T')[0];
}

/**
 * Get current month in YYYY-MM format
 */
export function getCurrentMonth(): string {
  const now = new Date();
  return now.toISOString().slice(0, 7);
}

/**
 * Format date for display
 */
export function formatDate(dateString: string, format: 'short' | 'long' = 'short'): string {
  try {
    const date = new Date(dateString);
    if (format === 'short') {
      return date.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' });
    }
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return dateString;
  }
}

/**
 * Format currency
 */
export function formatCurrency(amount: number, currency: 'ARS' | 'USD' = 'ARS'): string {
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return formatter.format(amount);
}

/**
 * Format percentage
 */
export function formatPercentage(value: number, decimals: number = 2): string {
  return `${value.toFixed(decimals)}%`;
}

/**
 * Get month name
 */
export function getMonthName(month: string): string {
  // month format: 'YYYY-MM'
  const [year, monthNum] = month.split('-');
  const date = new Date(parseInt(year), parseInt(monthNum) - 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/**
 * Parse month string
 */
export function parseMonth(month: string): { year: number; month: number } {
  const [year, monthNum] = month.split('-').map(Number);
  return { year, month: monthNum };
}

/**
 * Get previous month
 */
export function getPreviousMonth(month: string): string {
  const { year, month: monthNum } = parseMonth(month);
  let newMonth = monthNum - 1;
  let newYear = year;

  if (newMonth === 0) {
    newMonth = 12;
    newYear--;
  }

  return `${newYear}-${String(newMonth).padStart(2, '0')}`;
}

/**
 * Get next month
 */
export function getNextMonth(month: string): string {
  const { year, month: monthNum } = parseMonth(month);
  let newMonth = monthNum + 1;
  let newYear = year;

  if (newMonth === 13) {
    newMonth = 1;
    newYear++;
  }

  return `${newYear}-${String(newMonth).padStart(2, '0')}`;
}

/**
 * Add months to a YYYY-MM-DD date, keeping the day (clamped to the last day of the target month)
 * Example: addMonthsToDate('2024-09-10', 119) -> '2034-08-10'
 */
export function addMonthsToDate(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = total % 12; // 0-based
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(day, lastDay);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/**
 * Calculate number of months between two dates (monthly payments)
 * Returns the number of full months from startDate to endDate (inclusive)
 */
export function calculatePaymentMonths(startDate: string, endDate: string): number {
  try {
    const start = new Date(startDate);
    const end = new Date(endDate);
    
    let months = 0;
    let current = new Date(start);
    
    while (current <= end) {
      months++;
      current.setMonth(current.getMonth() + 1);
    }
    
    return Math.max(1, months); // At least 1 month
  } catch {
    return 1;
  }
}

/**
 * Calculate current payment number from startDate to today (monthly)
 * Returns which payment number we're on (1-based)
 */
export function calculateCurrentPaymentNumber(startDate: string): number {
  try {
    const start = new Date(startDate);
    const today = new Date();
    
    // Ensure we're comparing dates at midnight
    start.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    
    let paymentNumber = 1;
    let current = new Date(start);
    current.setHours(0, 0, 0, 0);
    
    while (current < today) {
      paymentNumber++;
      current.setMonth(current.getMonth() + 1);
    }
    
    return paymentNumber;
  } catch {
    return 1;
  }
}

/**
 * Convert Pesos to Dollars
 */
export function pesosToDollars(pesos: number, rate: number): number {
  return Math.round((pesos / rate) * 100) / 100;
}

/**
 * Convert Dollars to Pesos
 */
export function dollarsToPesos(dollars: number, rate: number): number {
  return Math.round(dollars * rate * 100) / 100;
}

/**
 * Round to 2 decimals
 */
export function round(value: number, decimals: number = 2): number {
  return Math.round(value * Math.pow(10, decimals)) / Math.pow(10, decimals);
}

/**
 * Export data as CSV
 */
export function exportToCSV<T extends Record<string, any>>(
  data: T[],
  filename: string = 'export.csv'
): void {
  if (data.length === 0) return;

  const headers = Object.keys(data[0]);
  const rows = data.map((item) =>
    headers.map((header) => {
      const value = item[header];
      if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value;
    })
  );

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadFile(csv, filename, 'text/csv');
}

/**
 * Download file
 */
export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func(...args), delay);
  };
}

/**
 * Validate email
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate numeric input
 */
export function isValidNumber(value: any): boolean {
  return !isNaN(value) && value !== '' && value !== null && value !== undefined;
}

/**
 * Normalize a web address typed by the user.
 * Returns '' for empty input, null when invalid (only http/https are accepted),
 * otherwise the full URL ("edesa.com.ar" -> "https://edesa.com.ar/").
 */
export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return '';
  if (/\s/.test(value)) return null;

  let candidate = value;
  if (!/^https?:\/\//i.test(candidate)) {
    // Any other scheme (javascript:, data:, ftp:...) is rejected; "host:8080" is a port, not a scheme
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Format number with thousands separator for display (e.g., 1000.50 → "1,000.50")
 */
export function formatMoneyInput(value: number | string): string {
  if (!value && value !== 0) return '';
  const num = typeof value === 'string' ? parseFloat(value.replace(/,/g, '')) : value;
  if (isNaN(num)) return '';
  
  const parts = num.toFixed(2).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

/**
 * Parse typed or pasted money text into a number.
 * Understands "1,234.56", "1.234,56", "$ 1 234,5", "1234.5", "-12,5".
 * - When both "." and "," appear, the last one is the decimal separator.
 * - A single separator used more than once ("1.234.567") is a thousands separator.
 * - A single separator followed by exactly 3 digits after 1-3 non-zero integer digits
 *   ("1.234", "1,234") is a thousands separator; otherwise it is the decimal separator.
 */
export function parseMoneyInput(value: string): number {
  if (!value) return 0;
  let s = value.replace(/[^\d.,\-]/g, '');
  const negative = s.startsWith('-');
  s = s.replace(/-/g, '');

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimalIdx = -1;

  if (lastDot !== -1 && lastComma !== -1) {
    decimalIdx = Math.max(lastDot, lastComma);
  } else if (lastDot !== -1 || lastComma !== -1) {
    const sep = lastDot !== -1 ? '.' : ',';
    const idx = s.lastIndexOf(sep);
    const count = s.split(sep).length - 1;
    const intPart = s.slice(0, idx);
    const fracPart = s.slice(idx + 1);
    const isThousands = count > 1 || (fracPart.length === 3 && /^[1-9]\d{0,2}$/.test(intPart));
    if (!isThousands) decimalIdx = idx;
  }

  const intDigits = (decimalIdx === -1 ? s : s.slice(0, decimalIdx)).replace(/\D/g, '');
  const fracDigits = decimalIdx === -1 ? '' : s.slice(decimalIdx + 1).replace(/\D/g, '');
  const num = parseFloat(`${intDigits || '0'}.${fracDigits || '0'}`);
  if (isNaN(num)) return 0;
  return negative ? -num : num;
}
