/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  formatDateBR,
  formatDateTimeBR,
  formatKm,
  formatWarrantyText,
} from '../lib/formatters';
import { uploadKmPhoto } from '../lib/kmStorage';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type {
  KmEvento,
  Orcamento,
  OrcamentoResumoView,
  Veiculo,
  VeiculoKmHist,
} from '../types';
import { KmInput } from './KmInput';
import { KmPhotoPicker } from './KmPhotoPicker';
import { KmPhotoThumb } from './KmPhotoThumb';

interface VehicleKmSectionProps {
  userId: string;
  veiculo: Veiculo;
  vehicleQuotes: Orcamento[];
  onVehicleKmUpdated: () => Promise<void>;
}

function getEventoLabel(evento: KmEvento | string): {
  label: string;
  className: string;
} {
  switch (evento) {
    case 'entrada':
      return {
        label: 'Entrada',
        className: 'text-orange-400',
      };
    case 'saida':
      return {
        label: 'Entrega',
        className: 'text-teal-400',
      };
    case 'retorno':
      return {
        label: 'Retorno',
        className: 'text-amber-300',
      };
    case 'manual':
    default:
      return {
        label: 'Registro manual',
        className: 'text-slate-300',
      };
  }
}

export const VehicleKmSection: React.FC<VehicleKmSectionProps> = ({
  userId,
  veiculo,
  vehicleQuotes,
  onVehicleKmUpdated,
}) => {
  const [history, setHistory] = useState<VeiculoKmHist[]>([]);
  const [lastDeliveredSummary, setLastDeliveredSummary] =
    useState<OrcamentoResumoView | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modal / Form "Registrar km"
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newKm, setNewKm] = useState<number | null>(null);
  const [newEvento, setNewEvento] = useState<'retorno' | 'manual'>('retorno');
  const [newObs, setNewObs] = useState('');
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [confirmLowerKm, setConfirmLowerKm] = useState(false);
  const [savingKm, setSavingKm] = useState(false);

  // Card "Conferir garantia"
  const [checkKm, setCheckKm] = useState<number | null>(null);
  const [savingReturnFromCheck, setSavingReturnFromCheck] = useState(false);

  const loadVehicleKmData = useCallback(async () => {
    if (!supabase || !veiculo?.id) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const quoteIds = vehicleQuotes.map((q) => q.id);

      const [histRes, resumoRes] = await Promise.all([
        supabase
          .from('veiculo_km_hist')
          .select('*')
          .eq('veiculo_id', veiculo.id)
          .order('criado_em', { ascending: false }),
        quoteIds.length > 0
          ? supabase
              .from('v_orcamentos_resumo')
              .select('*')
              .in('orcamento_id', quoteIds)
              .not('entrega_em', 'is', null)
              .order('entrega_em', { ascending: false })
              .limit(1)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (histRes.error) throw histRes.error;
      setHistory((histRes.data as VeiculoKmHist[]) || []);

      if (!resumoRes.error && Array.isArray(resumoRes.data) && resumoRes.data.length > 0) {
        setLastDeliveredSummary(resumoRes.data[0] as OrcamentoResumoView);
      } else {
        setLastDeliveredSummary(null);
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setLoading(false);
    }
  }, [veiculo?.id, vehicleQuotes]);

  useEffect(() => {
    loadVehicleKmData();
  }, [loadVehicleKmData]);

  const latestKm = useMemo(() => {
    if (history.length > 0) return Number(history[0].km);
    if (veiculo.km > 0) return Number(veiculo.km);
    return null;
  }, [history, veiculo.km]);

  const isNewKmLower =
    newKm !== null && latestKm !== null && latestKm > 0 && newKm < latestKm;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleSaveManualKm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (newKm === null || newKm < 0) {
      setErrorMsg('Informe uma quilometragem válida.');
      return;
    }
    if (isNewKmLower && !confirmLowerKm) {
      setConfirmLowerKm(true);
      return;
    }

    setSavingKm(true);
    setErrorMsg(null);
    try {
      let fotoPath: string | null = null;
      if (photoBlob) {
        fotoPath = await uploadKmPhoto({
          userId,
          veiculoId: veiculo.id,
          blob: photoBlob,
        });
      }

      const { error: insertErr } = await supabase.from('veiculo_km_hist').insert({
        veiculo_id: veiculo.id,
        orcamento_id: null,
        km: newKm,
        evento: newEvento,
        foto_path: fotoPath,
        observacao: newObs.trim() || null,
      });
      if (insertErr) throw insertErr;

      const { error: updErr } = await supabase
        .from('veiculos')
        .update({ km: newKm })
        .eq('id', veiculo.id)
        .eq('user_id', userId);
      if (updErr) throw updErr;

      setAddFormOpen(false);
      setNewKm(null);
      setNewObs('');
      setPhotoBlob(null);
      setPhotoPreview(null);
      setConfirmLowerKm(false);
      await loadVehicleKmData();
      await onVehicleKmUpdated();
      showToast('Quilometragem registrada!');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSavingKm(false);
    }
  };

  const warrantyCheckResult = useMemo(() => {
    if (!lastDeliveredSummary || !lastDeliveredSummary.entrega_em) return null;
    const entregaDate = new Date(lastDeliveredSummary.entrega_em);
    if (Number.isNaN(entregaDate.getTime())) return null;

    const now = new Date();
    const diffMs = Math.max(0, now.getTime() - entregaDate.getTime());
    const diasPassados = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    const baseKm =
      lastDeliveredSummary.km_saida !== null &&
      lastDeliveredSummary.km_saida !== undefined &&
      Number(lastDeliveredSummary.km_saida) > 0
        ? Number(lastDeliveredSummary.km_saida)
        : null;

    const kmRodados =
      checkKm !== null && baseKm !== null ? checkKm - baseKm : null;

    const gDias = lastDeliveredSummary.garantia_dias;
    const gKm = lastDeliveredSummary.garantia_km;
    const hasDaysLimit = Boolean(gDias && gDias > 0);
    const hasKmLimit = Boolean(gKm && gKm > 0);
    const hasWarrantyLimits = hasDaysLimit || hasKmLimit;

    let status: 'dentro' | 'fora' | 'sem_limite' = 'sem_limite';
    const reasons: string[] = [];

    if (hasWarrantyLimits) {
      const expiredDays = Boolean(hasDaysLimit && diasPassados > gDias!);
      const expiredKm = Boolean(
        hasKmLimit && kmRodados !== null && kmRodados > gKm!
      );

      if (expiredDays) {
        reasons.push(
          `Passou do prazo (${diasPassados} dias de ${gDias} dias)`
        );
      }
      if (expiredKm && kmRodados !== null && gKm) {
        reasons.push(
          `Passou da quilometragem (${formatKm(kmRodados)} rodados de ${formatKm(gKm)})`
        );
      }

      if (expiredDays || expiredKm) {
        status = 'fora';
      } else if (
        (hasDaysLimit && !hasKmLimit) ||
        (baseKm === null && hasDaysLimit) ||
        (baseKm !== null && checkKm !== null)
      ) {
        status = 'dentro';
      }
    }

    return {
      entregaEm: lastDeliveredSummary.entrega_em,
      baseKm,
      diasPassados,
      kmRodados,
      gDias,
      gKm,
      hasWarrantyLimits,
      status,
      reasons,
    };
  }, [lastDeliveredSummary, checkKm]);

  const handleSaveReturnFromCheck = async () => {
    if (!supabase || checkKm === null || checkKm < 0) return;
    setSavingReturnFromCheck(true);
    setErrorMsg(null);
    try {
      const obsText = warrantyCheckResult
        ? warrantyCheckResult.status === 'dentro'
          ? `Conferência de garantia: Dentro da garantia (${warrantyCheckResult.diasPassados}d${
              warrantyCheckResult.kmRodados !== null
                ? `, +${formatKm(warrantyCheckResult.kmRodados)}`
                : ''
            })`
          : warrantyCheckResult.status === 'fora'
          ? `Conferência de garantia: Fora da garantia (${warrantyCheckResult.reasons.join('; ')})`
          : `Retorno à oficina (${warrantyCheckResult.diasPassados}d desde entrega)`
        : 'Retorno à oficina';

      const { error: histErr } = await supabase.from('veiculo_km_hist').insert({
        veiculo_id: veiculo.id,
        orcamento_id: lastDeliveredSummary?.orcamento_id || null,
        km: checkKm,
        evento: 'retorno',
        foto_path: null,
        observacao: obsText,
      });
      if (histErr) throw histErr;

      const { error: updErr } = await supabase
        .from('veiculos')
        .update({ km: checkKm })
        .eq('id', veiculo.id)
        .eq('user_id', userId);
      if (updErr) throw updErr;

      setCheckKm(null);
      await loadVehicleKmData();
      await onVehicleKmUpdated();
      showToast('Retorno à oficina salvo no histórico!');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSavingReturnFromCheck(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {toastMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-semibold text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Conferir Garantia */}
      <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">Conferir garantia</h4>
            <p className="text-xs text-slate-400">
              Compare o km atual com o último serviço entregue
            </p>
          </div>
        </div>

        {!lastDeliveredSummary ? (
          <p className="text-xs text-slate-400">
            Nenhum serviço entregue registrado ainda para este veículo.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-800 bg-[#0f1115] p-3 text-xs text-slate-300 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Última entrega:{' '}
                  <strong className="font-mono-num text-white">
                    {formatDateBR(lastDeliveredSummary.entrega_em)}
                  </strong>
                </span>
                {warrantyCheckResult?.baseKm !== null &&
                  warrantyCheckResult?.baseKm !== undefined && (
                    <span>
                      Km na entrega:{' '}
                      <strong className="font-mono-num text-teal-300">
                        {formatKm(warrantyCheckResult.baseKm)}
                      </strong>
                    </span>
                  )}
              </div>
              {warrantyCheckResult?.baseKm === null && (
                <p className="text-amber-300 font-medium">
                  Sem km registrado na entrega, não dá para calcular os km rodados
                </p>
              )}
              {formatWarrantyText(
                lastDeliveredSummary.garantia_dias,
                lastDeliveredSummary.garantia_km
              ) ? (
                <p className="text-emerald-400 font-semibold">
                  Garantia do serviço:{' '}
                  {formatWarrantyText(
                    lastDeliveredSummary.garantia_dias,
                    lastDeliveredSummary.garantia_km
                  )}
                </p>
              ) : (
                <p className="text-slate-400">
                  Este último serviço não teve prazo de garantia definido.
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <KmInput
                value={checkKm}
                onChange={setCheckKm}
                placeholder="Digite o km atual do painel (opcional)"
                className="flex-1 min-h-[46px] rounded-xl border border-slate-700 bg-[#0f1115] px-3.5 text-sm font-mono-num font-bold text-white focus:border-orange-500 focus:outline-none"
              />
              {checkKm !== null && checkKm >= 0 && (
                <button
                  type="button"
                  disabled={savingReturnFromCheck}
                  onClick={handleSaveReturnFromCheck}
                  className="min-h-[46px] rounded-xl bg-orange-500 px-4 text-xs font-bold text-slate-950 hover:bg-orange-400 whitespace-nowrap disabled:opacity-50"
                >
                  {savingReturnFromCheck
                    ? 'Salvando...'
                    : 'Salvar como Retorno à oficina'}
                </button>
              )}
            </div>

            {warrantyCheckResult &&
              (checkKm !== null ||
                warrantyCheckResult.baseKm === null ||
                Boolean(warrantyCheckResult.gDias && warrantyCheckResult.gDias > 0)) && (
                <div
                  className={`rounded-xl border p-3.5 space-y-1.5 ${
                    warrantyCheckResult.status === 'dentro'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : warrantyCheckResult.status === 'fora'
                      ? 'border-red-500/40 bg-red-500/10 text-red-200'
                      : 'border-slate-700 bg-[#0f1115] text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {warrantyCheckResult.status === 'dentro' ? (
                      <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
                    ) : warrantyCheckResult.status === 'fora' ? (
                      <ShieldAlert className="h-5 w-5 text-red-400 shrink-0" />
                    ) : (
                      <Gauge className="h-5 w-5 text-orange-400 shrink-0" />
                    )}
                    <span className="text-sm font-bold">
                      {warrantyCheckResult.status === 'dentro'
                        ? warrantyCheckResult.baseKm === null && warrantyCheckResult.gKm
                          ? 'Dentro da garantia (pelos dias)'
                          : 'Dentro da garantia'
                        : warrantyCheckResult.status === 'fora'
                        ? 'Fora da garantia'
                        : 'Resumo desde a última entrega'}
                    </span>
                  </div>

                  <div className="text-xs font-mono-num flex flex-wrap items-center gap-x-3 gap-y-1">
                    {warrantyCheckResult.baseKm !== null &&
                      warrantyCheckResult.kmRodados !== null && (
                        <>
                          <span>
                            {warrantyCheckResult.kmRodados >= 0
                              ? `Rodou ${formatKm(warrantyCheckResult.kmRodados)}`
                              : `Diferença de ${formatKm(warrantyCheckResult.kmRodados)} (menor que na entrega)`}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                    <span>
                      {warrantyCheckResult.diasPassados}{' '}
                      {warrantyCheckResult.diasPassados === 1 ? 'dia' : 'dias'} desde a entrega
                    </span>
                  </div>

                  {warrantyCheckResult.reasons.length > 0 && (
                    <p className="text-xs text-red-300 font-semibold">
                      {warrantyCheckResult.reasons.join(' · ')}
                    </p>
                  )}
                </div>
              )}
          </div>
        )}
      </div>

      {/* Histórico de Quilometragem */}
      <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-orange-400" />
            <h4 className="text-sm font-bold text-white">Histórico de quilometragem</h4>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setConfirmLowerKm(false);
              setAddFormOpen((v) => !v);
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-bold text-orange-400 hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Registrar km</span>
          </button>
        </div>

        {addFormOpen && (
          <form
            onSubmit={handleSaveManualKm}
            className="rounded-xl border border-orange-500/40 bg-[#0f1115] p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-orange-400">
                Novo registro de quilometragem
              </span>
              <button
                type="button"
                onClick={() => setAddFormOpen(false)}
                aria-label="Fechar"
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewEvento('retorno')}
                className={`min-h-[42px] rounded-xl text-xs font-bold transition ${
                  newEvento === 'retorno'
                    ? 'bg-orange-500 text-slate-950'
                    : 'border border-slate-700 bg-[#181c23] text-slate-300'
                }`}
              >
                Retorno à oficina
              </button>
              <button
                type="button"
                onClick={() => setNewEvento('manual')}
                className={`min-h-[42px] rounded-xl text-xs font-bold transition ${
                  newEvento === 'manual'
                    ? 'bg-orange-500 text-slate-950'
                    : 'border border-slate-700 bg-[#181c23] text-slate-300'
                }`}
              >
                Registro manual
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Quilometragem atual *
              </label>
              <KmInput
                required
                value={newKm}
                onChange={(val) => {
                  setNewKm(val);
                  setConfirmLowerKm(false);
                }}
                placeholder="Confira no painel"
                className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base font-mono-num font-bold text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={newObs}
                onChange={(e) => setNewObs(e.target.value)}
                placeholder="Ex.: Revisão pós-serviço, barulho na suspensão..."
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <KmPhotoPicker
              previewUrl={photoPreview}
              disabled={savingKm}
              onPhotoReady={(blob, url) => {
                setPhotoBlob(blob);
                setPhotoPreview(url);
              }}
            />

            {isNewKmLower && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-200 space-y-1">
                <div className="flex items-center gap-2 font-bold text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Km menor que o último registro ({formatKm(latestKm)})</span>
                </div>
                <p>
                  {confirmLowerKm
                    ? 'Toque novamente em "Confirmar registro" para salvar mesmo assim.'
                    : 'Confira o hodômetro. Se estiver certo, toque novamente para confirmar.'}
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={savingKm}
              className="w-full min-h-[46px] rounded-xl bg-orange-500 text-sm font-bold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
            >
              {savingKm
                ? 'Salvando...'
                : confirmLowerKm
                ? 'Confirmar registro'
                : 'Salvar quilometragem'}
            </button>
          </form>
        )}

        {loading ? (
          <p className="text-xs text-slate-500 py-2">Carregando histórico de km...</p>
        ) : history.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            Nenhum registro de quilometragem ainda.
          </p>
        ) : (
          <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#0f1115] overflow-hidden">
            {history.map((item) => {
              const ev = getEventoLabel(item.evento);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-bold ${ev.className}`}>
                        {ev.label}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono-num text-sm font-bold text-white">
                        {formatKm(item.km)}
                      </span>
                    </div>
                    <p className="font-mono-num text-[11px] text-slate-400">
                      {formatDateTimeBR(item.criado_em)}
                    </p>
                    {item.observacao && (
                      <p className="text-xs text-slate-300">{item.observacao}</p>
                    )}
                  </div>

                  {item.foto_path && (
                    <KmPhotoThumb
                      fotoPath={item.foto_path}
                      alt={`${ev.label} · ${formatKm(item.km)}`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
