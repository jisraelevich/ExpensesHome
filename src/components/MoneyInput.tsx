import { useState, InputHTMLAttributes } from 'react';
import { formatMoneyInput, parseMoneyInput } from '../utils/helpers';

interface MoneyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value: number;
  onValueChange: (value: number) => void;
}

/**
 * Money field: free typing/pasting while focused, formatted ("1,234.50") only when the field is left.
 * While focused the raw text is kept, so separators, partial values ("12.") and pasted values
 * such as "$ 1.234,56" are never rewritten under the cursor.
 */
export default function MoneyInput({
  value,
  onValueChange,
  onFocus,
  onBlur,
  className,
  placeholder = '0.00',
  ...rest
}: MoneyInputProps) {
  const [text, setText] = useState<string | null>(null); // null = not editing

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={`money-field ${className ?? ''}`.trim()}
      placeholder={placeholder}
      value={text ?? formatMoneyInput(value)}
      onFocus={(e) => {
        const input = e.currentTarget;
        setText(value ? String(value) : '');
        requestAnimationFrame(() => input.select());
        onFocus?.(e);
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d.,\-\s]/g, '');
        setText(raw);
        onValueChange(parseMoneyInput(raw));
      }}
      onBlur={(e) => {
        setText(null);
        onBlur?.(e);
      }}
    />
  );
}
