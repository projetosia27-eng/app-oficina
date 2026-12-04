/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { compressPanelPhoto } from '../lib/kmStorage';

interface KmPhotoPickerProps {
  onPhotoReady: (blob: Blob | null, previewUrl: string | null) => void;
  previewUrl: string | null;
  disabled?: boolean;
  label?: string;
}

export const KmPhotoPicker: React.FC<KmPhotoPickerProps> = ({
  onPhotoReady,
  previewUrl,
  disabled,
  label = 'Foto do painel (opcional)',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);
  const [sizeKb, setSizeKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setErrorMsg(null);

    try {
      const compressed = await compressPanelPhoto(file);
      const url = URL.createObjectURL(compressed);
      setSizeKb(Math.max(1, Math.round(compressed.size / 1024)));
      onPhotoReady(compressed, url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar foto.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleRemove = () => {
    setSizeKb(null);
    setErrorMsg(null);
    onPhotoReady(null, null);
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        disabled={disabled || compressing}
        className="hidden"
      />

      {!previewUrl ? (
        <button
          type="button"
          disabled={disabled || compressing}
          onClick={() => inputRef.current?.click()}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-sm font-semibold text-slate-200 hover:border-orange-500/60 hover:text-white transition disabled:opacity-50"
        >
          {compressing ? (
            <>
              <Loader2 className="h-4 w-4 text-orange-400 animate-spin" />
              <span>Comprimindo foto...</span>
            </>
          ) : (
            <>
              <Camera className="h-4 w-4 text-orange-400" />
              <span>{label}</span>
            </>
          )}
        </button>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-slate-700 bg-[#0f1115] p-2.5">
          <img
            src={previewUrl}
            alt="Prévia da foto do painel"
            className="h-14 w-14 rounded-lg object-cover shrink-0 border border-slate-700"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-emerald-400">Foto pronta para envio</p>
            {sizeKb !== null && (
              <p className="text-[11px] font-mono-num text-slate-400">{sizeKb} KB (JPEG)</p>
            )}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={handleRemove}
            aria-label="Remover foto"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/15 hover:text-red-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
    </div>
  );
};
