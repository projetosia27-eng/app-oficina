/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AlertTriangle, Gauge, X } from 'lucide-react';
import { formatKm } from '../lib/formatters';
import { uploadKmPhoto } from '../lib/kmStorage';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { OrcamentoStatus } from '../types';
import { KmInput } from './KmInput';
import { KmPhotoPicker } from './KmPhotoPicker';

interface DeliveryKmModalProps {
  open: boolean;
  userId: string;
  orcamentoId: string;
  veiculoId: string;
  placaLabel: string;
  kmEntrada: number | null | undefined;
  targetStatus: OrcamentoStatus;
  onCompleted: (savedKmSaida: number) => Promise<void>;
  onSkip: () => Promise<void> | void;
  onCancel: () => void;
}

export const DeliveryKmModal: React.FC<DeliveryKmModalProps> = ({
  open,
  userId,
  orcamentoId,
  veiculoId,
  placaLabel,
  kmEntrada,
  targetStatus,
  onCompleted,
  onSkip,
  onCancel,
}) => {
  const [kmSaida, setKmSaida] = useState<number | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [confirmLowerKm, setConfirmLowerKm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const hasEntryKm =
    kmEntrada !== null && kmEntrada !== undefined && Number(kmEntrada) > 0;

  const isLowerThanEntry =
    kmSaida !== null && hasEntryKm && kmSaida < Number(kmEntrada);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (kmSaida === null || kmSaida < 0) {
      setErrorMsg('Informe o Km na entrega ou toque em "Pular".');
      return;
    }

    if (isLowerThanEntry && !confirmLowerKm) {
      setConfirmLowerKm(true);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      let fotoPath: string | null = null;
      if (photoBlob && veiculoId) {
        fotoPath = await uploadKmPhoto({
          userId,
          veiculoId,
          blob: photoBlob,
        });
      }

      const { error: orcErr } = await supabase
        .from('orcamentos')
        .update({ km_saida: kmSaida })
        .eq('id', orcamentoId)
        .eq('user_id', userId);
      if (orcErr) throw orcErr;

      if (veiculoId) {
        const { error: histErr } = await supabase.from('veiculo_km_hist').insert({
          veiculo_id: veiculoId,
          orcamento_id: orcamentoId,
          km: kmSaida,
          evento: 'saida',
          foto_path: fotoPath,
          observacao: null,
        });
        if (histErr) throw histErr;

        const { error: veiErr } = await supabase
          .from('veiculos')
          .update({ km: kmSaida })
          .eq('id', veiculoId)
          .eq('user_id', userId);
        if (veiErr) throw veiErr;
      }

      await onCompleted(kmSaida);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const targetLabel =
    targetStatus === 'finalizado' ? 'Finalizar (entregue)' : 'Pronto para retirar';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#181c23] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
              <Gauge className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Km na entrega</h3>
              <p className="text-xs text-slate-400">
                {placaLabel} · Avançando para <strong className="text-teal-300">{targetLabel}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Fechar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="km-entrega-input"
                className="text-sm font-semibold text-slate-200"
              >
                Quilometragem na entrega (opcional)
              </label>
              {hasEntryKm && (
                <span className="text-xs text-slate-400 font-mono-num">
                  Entrada: {formatKm(kmEntrada)}
                </span>
              )}
            </div>
            <KmInput
              id="km-entrega-input"
              value={kmSaida}
              onChange={(val) => {
                setKmSaida(val);
                setConfirmLowerKm(false);
                setErrorMsg(null);
              }}
              placeholder="Confira no painel do carro"
              className="w-full min-h-[52px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-lg font-mono-num font-bold text-white focus:border-orange-500 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-400">
              Se não quiser registrar agora, toque em &quot;Pular&quot;.
            </p>
          </div>

          <KmPhotoPicker
            previewUrl={photoPreview}
            disabled={saving}
            onPhotoReady={(blob, url) => {
              setPhotoBlob(blob);
              setPhotoPreview(url);
            }}
          />

          {isLowerThanEntry && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3.5 text-xs text-amber-200 space-y-1">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Km menor que o da entrada ({formatKm(kmEntrada)})</span>
              </div>
              <p>
                {confirmLowerKm
                  ? 'Toque novamente em "Confirmar km e avançar" para salvar mesmo assim.'
                  : 'Verifique se digitou corretamente. Se estiver certo, você pode confirmar assim mesmo.'}
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  setErrorMsg(null);
                  try {
                    await onSkip();
                  } catch (err) {
                    setErrorMsg(formatSupabaseError(err));
                  } finally {
                    setSaving(false);
                  }
                }}
                className="min-h-[50px] rounded-xl border border-slate-600 bg-[#0f1115] text-sm font-bold text-slate-100 hover:bg-slate-800 disabled:opacity-50"
              >
                Pular
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[50px] rounded-xl bg-orange-500 px-3 text-sm font-bold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
              >
                {saving
                  ? 'Salvando...'
                  : confirmLowerKm
                  ? 'Confirmar km e avançar'
                  : 'Salvar e avançar'}
              </button>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={onCancel}
              className="w-full min-h-[44px] rounded-xl border border-slate-800 bg-transparent text-xs font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
            >
              Cancelar mudança de status
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
