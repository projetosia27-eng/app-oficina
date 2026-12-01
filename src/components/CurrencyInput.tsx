import React from 'react';
import { formatBRL } from '../lib/formatters';

interface CurrencyInputProps {
  value: number;
  onChange: (nextValue: number) => void;
  onBlur?: (currentValue: number) => void;
  className?: string;
  placeholder?: string;
  id?: string;
  required?: boolean;
  'aria-label'?: string;
}

/**
 * Campo monetário com máscara automática em Reais (ex.: R$ 1.250,00).
 * Aceita entrada numérica rápida (centavos da direita para esquerda) e recalcula instantaneamente.
 */
export const CurrencyInput: React.FC<CurrencyInputProps> = ({
  value,
  onChange,
  onBlur,
  className = '',
  id,
  required,
  'aria-label': ariaLabel,
}) => {
  const safeNumber = Math.max(0, Number(value) || 0);
  const formatted = formatBRL(safeNumber);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits) {
      onChange(0);
      return;
    }
    const cents = parseInt(digits, 10);
    const nextVal = Math.round(cents) / 100;
    onChange(nextVal);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      required={required}
      aria-label={ariaLabel}
      value={formatted}
      onChange={handleChange}
      onBlur={() => onBlur?.(safeNumber)}
      className={className}
    />
  );
};
