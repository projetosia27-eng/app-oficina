/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

interface BrDateInputProps {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
}

function isoToBrDisplay(iso: string): string {
  if (!iso) return '';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function isValidIsoDate(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso);
}

function formatDigitsToBr(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function parseBrToIso(br: string): string | null {
  const match = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const dd = Number(match[1]);
  const mm = Number(match[2]);
  const yyyy = Number(match[3]);
  if (yyyy < 1900 || yyyy > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return null;
  }
  const date = new Date(yyyy, mm - 1, dd);
  if (
    date.getFullYear() !== yyyy ||
    date.getMonth() !== mm - 1 ||
    date.getDate() !== dd
  ) {
    return null;
  }
  return `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

export const BrDateInput: React.FC<BrDateInputProps> = ({
  id,
  value,
  onChange,
  required = false,
  placeholder = 'DD/MM/AAAA',
  className = 'min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] text-sm text-white focus-within:border-orange-500',
}) => {
  const [display, setDisplay] = useState<string>(() => isoToBrDisplay(value));
  const lastEmittedRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastEmittedRef.current === value) {
      lastEmittedRef.current = null;
      return;
    }
    setDisplay(isoToBrDisplay(value));
  }, [value]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatDigitsToBr(e.target.value);
    setDisplay(formatted);

    if (formatted.length === 0) {
      e.currentTarget.setCustomValidity('');
      lastEmittedRef.current = '';
      onChange('');
      return;
    }

    if (formatted.length === 10) {
      const iso = parseBrToIso(formatted);
      if (iso) {
        e.currentTarget.setCustomValidity('');
        lastEmittedRef.current = iso;
        onChange(iso);
      } else {
        e.currentTarget.setCustomValidity('Informe uma data válida no formato DD/MM/AAAA');
      }
    } else {
      e.currentTarget.setCustomValidity('');
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.setCustomValidity('');
    if (!display.trim()) {
      if (value !== '') {
        lastEmittedRef.current = '';
        onChange('');
      }
      return;
    }
    const iso = parseBrToIso(display);
    if (iso) {
      if (iso !== value) {
        lastEmittedRef.current = iso;
        onChange(iso);
      }
    } else {
      setDisplay(isoToBrDisplay(value));
    }
  };

  const handlePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.value;
    lastEmittedRef.current = picked;
    setDisplay(isoToBrDisplay(picked));
    onChange(picked);
  };

  return (
    <div
      className={`flex items-center w-full overflow-hidden transition-colors ${className}`}
    >
      <input
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={10}
        required={required}
        value={display}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent px-3.5 py-2 font-mono-num text-inherit placeholder:text-slate-500 focus:outline-none"
      />
      <div className="relative flex items-center justify-center shrink-0 min-h-[44px] w-11 text-slate-400 hover:text-white transition-colors">
        <Calendar className="w-4 h-4 pointer-events-none" />
        <input
          type="date"
          tabIndex={-1}
          aria-label="Abrir calendário"
          value={isValidIsoDate(value) ? value : ''}
          onChange={handlePickerChange}
          onClick={(e) => {
            try {
              (e.currentTarget as HTMLInputElement).showPicker?.();
            } catch {
              // fallback: o próprio clique nativo no input abre o seletor
            }
          }}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]"
        />
      </div>
    </div>
  );
};
