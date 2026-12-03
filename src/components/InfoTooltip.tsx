/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface InfoTooltipProps {
  title: string;
  description: string;
  className?: string;
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({ title, description, className = '' }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={title}
        className="h-5 w-5 rounded-full bg-slate-800 text-orange-400 hover:bg-slate-700 inline-flex items-center justify-center text-xs font-bold transition"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 bottom-full mb-2 z-50 w-64 rounded-xl border border-slate-700 bg-[#181c23] p-3 shadow-xl space-y-1.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-orange-400">{title}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{description}</p>
          </div>
        </>
      )}
    </div>
  );
};
