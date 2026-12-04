/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface KmInputProps {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
}

export const KmInput: React.FC<KmInputProps> = ({
  value,
  onChange,
  placeholder = 'Ex.: 85.400',
  className = '',
  id,
  required,
  disabled,
}) => {
  const displayValue =
    value !== null && value !== undefined && !Number.isNaN(value)
      ? Math.max(0, Math.floor(value)).toLocaleString('pt-BR')
      : '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 8);
    if (!digits) {
      onChange(null);
      return;
    }
    onChange(Number(digits));
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      required={required}
      disabled={disabled}
      value={displayValue}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
    />
  );
};
