/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileText,
  Info,
  MapPin,
  MessageCircle,
  MinusSquare,
  Phone,
  RefreshCw,
  Square,
  User,
  Wrench,
  XCircle,
} from 'lucide-react';
import { getStatusInfo } from '../data/checklistData';
import {
  calcApprovedQuoteTotals,
  calcQuoteTotals,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatKm,
  formatPlacaDisplay,
  formatPrevisaoEntregaBR,
  formatWarrantyText,
  getUrgencyInfo,
  groupItemsByDefect,
  sanitizePhoneForWhatsApp,
} from '../lib/formatters';
import { formatSupabaseError, isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  Cliente,
  Oficina,
  Orcamento,
  OrcamentoItem,
  OrcamentoKmPublico,
  OrcamentoStatus,
  OrcamentoStatusHist,
  Veiculo,
} from '../types';

interface PublicQuoteApprovalViewProps {
  token: string;
}

interface PublicPayload {
  orcamento: Orcamento;
  oficina: Partial<Oficina> | null;
  cliente: Partial<Cliente> | null;
  veiculo: Partial<Veiculo> | null;
  itens: OrcamentoItem[];
  previsaoEntrega: string | null;
  historico: OrcamentoStatusHist[];
  kmInfo?: OrcamentoKmPublico | null;
}

function normalizeRpcResponse(raw: unknown): PublicPayload | null {
  if (!raw) return null;
  const data = Array.isArray(raw) ? raw[0] : raw;
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;

  const orcObj =
    obj.orcamento && typeof obj.orcamento === 'object'
      ? (obj.orcamento as Orcamento)
      : (obj as unknown as Orcamento);

  const rawHist = Array.isArray(obj.historico)
    ? (obj.historico as OrcamentoStatusHist[])
    : Array.isArray(obj.orcamento_status_hist)
    ? (obj.orcamento_status_hist as OrcamentoStatusHist[])
    : [];

  const sortedHist = [...rawHist].sort(
    (a, b) => new Date(a.criado_em).getTime() - new Date(b.criado_em).getTime()
  );

  const previsaoEntrega =
    (typeof orcObj?.previsao_entrega === 'string' && orcObj.previsao_entrega) ||
    (typeof obj.previsao_entrega === 'string' && obj.previsao_entrega) ||
    null;

  const itens = Array.isArray(obj.itens)
    ? (obj.itens as OrcamentoItem[])
    : Array.isArray(obj.orcamento_itens)
    ? (obj.orcamento_itens as OrcamentoItem[])
    : [];

  return {
    orcamento: {
      ...orcObj,
      previsao_entrega: previsaoEntrega,
    },
    oficina: (obj.oficina as Partial<Oficina>) || null,
    cliente: (obj.cliente as Partial<Cliente>) || null,
    veiculo: (obj.veiculo as Partial<Veiculo>) || null,
    itens,
    previsaoEntrega,
    historico: sortedHist,
  };
}

function calcItemTotal(item: OrcamentoItem): number {
  return (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
}

function getTrackingHeadline(status: OrcamentoStatus): string {
  switch (status) {
    case 'aprovado':
      return 'Orçamento aprovado! Em breve iniciaremos o serviço.';
    case 'aguardando_peca':
      return 'Estamos aguardando a chegada de uma peça';
    case 'em_manutencao':
      return 'Seu veículo está em manutenção';
    case 'pronto_retirada':
      return 'Seu veículo está pronto para retirada';
    case 'finalizado':
      return 'Serviço finalizado e veículo entregue.';
    default:
      return '';
  }
}

export const PublicQuoteApprovalView: React.FC<PublicQuoteApprovalViewProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payload, setPayload] = useState<PublicPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [redWarningModalOpen, setRedWarningModalOpen] = useState(false);
  const [approving, setApproving] = useState(false);

  const [refuseModalOpen, setRefuseModalOpen] = useState(false);
  const [refuseMotivo, setRefuseMotivo] = useState('');
  const [refusing, setRefusing] = useState(false);

  const [approvedItemsExpanded, setApprovedItemsExpanded] = useState(false);
  const [approvalSuccessMsg, setApprovalSuccessMsg] = useState<string | null>(null);
  const [approvalWarningMsg, setApprovalWarningMsg] = useState<string | null>(null);

  const fetchPublicQuote = useCallback(
    async (isBackgroundRefresh = false) => {
      if (!isSupabaseConfigured || !supabase) {
        setErrorMsg('Aplicativo ainda não conectado ao Supabase.');
        setLoading(false);
        return;
      }

      if (isBackgroundRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      if (!isBackgroundRefresh) setErrorMsg(null);

      try {
        const [quoteRes, kmRes] = await Promise.all([
          supabase.rpc('orcamento_publico', { p_token: token }),
          supabase.rpc('orcamento_km_publico', { p_token: token }),
        ]);
        if (quoteRes.error) throw quoteRes.error;

        const parsed = normalizeRpcResponse(quoteRes.data);
        if (!parsed || !parsed.orcamento) {
          if (!isBackgroundRefresh) {
            setErrorMsg('Orçamento não encontrado ou link inválido.');
          }
        } else {
          let kmInfo: OrcamentoKmPublico | null = null;
          if (!kmRes.error && kmRes.data) {
            const rawKm = Array.isArray(kmRes.data) ? kmRes.data[0] : kmRes.data;
            if (rawKm && typeof rawKm === 'object') {
              kmInfo = rawKm as OrcamentoKmPublico;
            }
          }
          parsed.kmInfo = kmInfo;
          setPayload(parsed);
          if (!isBackgroundRefresh) {
            setSelectedItemIds(new Set(parsed.itens.map((it) => it.id)));
          }
        }
      } catch (err) {
        if (!isBackgroundRefresh) {
          setErrorMsg(formatSupabaseError(err));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token]
  );

  const recordedViewTokenRef = useRef<string | null>(null);

  useEffect(() => {
    fetchPublicQuote(false);
  }, [fetchPublicQuote]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !token) return;
    if (recordedViewTokenRef.current === token) return;
    recordedViewTokenRef.current = token;

    Promise.resolve(supabase.rpc('registrar_visualizacao', { p_token: token })).catch(
      () => {}
    );
  }, [token]);

  // Atualização automática a cada 60 segundos enquanto a aba estiver visível
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchPublicQuote(true);
      }
    }, 60000);

    return () => {
      window.clearInterval(interval);
    };
  }, [fetchPublicQuote]);

  const defectGroups = useMemo(() => {
    if (!payload) return [];
    return groupItemsByDefect(payload.itens);
  }, [payload]);

  const totals = useMemo(() => {
    if (!payload) return { subtotalPecas: 0, subtotalMaoDeObra: 0, desconto: 0, total: 0 };
    return calcQuoteTotals(payload.itens, payload.orcamento.desconto);
  }, [payload]);

  const approvedSummary = useMemo(() => {
    if (!payload) return null;
    return calcApprovedQuoteTotals(payload.itens, payload.orcamento.desconto);
  }, [payload]);

  const totalOriginal = totals.subtotalPecas + totals.subtotalMaoDeObra;

  const currentStatus = payload?.orcamento.status;
  const canApproveOrRefuse = currentStatus === 'rascunho' || currentStatus === 'enviado';
  const isRefused = currentStatus === 'recusado';
  const isTrackingStatus =
    currentStatus === 'aprovado' ||
    currentStatus === 'aguardando_peca' ||
    currentStatus === 'em_manutencao' ||
    currentStatus === 'pronto_retirada' ||
    currentStatus === 'finalizado';

  const subtotalSelected = useMemo(() => {
    if (!payload) return 0;
    return payload.itens
      .filter((it) => selectedItemIds.has(it.id))
      .reduce((acc, it) => acc + calcItemTotal(it), 0);
  }, [payload, selectedItemIds]);

  const quoteDiscount = Number(payload?.orcamento.desconto) || 0;

  const proportionalDiscount = useMemo(() => {
    if (quoteDiscount <= 0 || totalOriginal <= 0) return 0;
    const proportion = Math.min(1, subtotalSelected / totalOriginal);
    return Math.round(quoteDiscount * proportion * 100) / 100;
  }, [quoteDiscount, totalOriginal, subtotalSelected]);

  const finalSelectedTotal = Math.max(0, subtotalSelected - proportionalDiscount);

  // Verifica se algum grupo tem apenas parte do serviço (só peça ou só mão de obra)
  const partialServiceGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const group of defectGroups) {
      if (group.pecas.length > 0 && group.maosDeObra.length > 0) {
        const selectedPecas = group.pecas.filter((i) => selectedItemIds.has(i.id)).length;
        const selectedMo = group.maosDeObra.filter((i) => selectedItemIds.has(i.id)).length;
        if ((selectedPecas > 0 && selectedMo === 0) || (selectedMo > 0 && selectedPecas === 0)) {
          keys.add(group.key);
        }
      }
    }
    return keys;
  }, [defectGroups, selectedItemIds]);

  const hasAnyPartialService = partialServiceGroupKeys.size > 0;

  const handleToggleItem = (itemId: string) => {
    if (!canApproveOrRefuse) return;
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const handleToggleGroup = (groupItemIds: string[]) => {
    if (!canApproveOrRefuse) return;
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      const allSelected = groupItemIds.every((id) => next.has(id));
      if (allSelected) {
        groupItemIds.forEach((id) => next.delete(id));
      } else {
        groupItemIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleCheckAll = () => {
    if (!payload || !canApproveOrRefuse) return;
    setSelectedItemIds(new Set(payload.itens.map((i) => i.id)));
  };

  const handleUncheckAll = () => {
    if (!canApproveOrRefuse) return;
    setSelectedItemIds(new Set());
  };

  const handleAttemptApprove = () => {
    if (selectedItemIds.size === 0) return;

    const hasUncheckedRedLine = defectGroups.some(
      (g) =>
        g.urgencia === 'vermelho' && g.items.some((item) => !selectedItemIds.has(item.id))
    );

    if (hasUncheckedRedLine) {
      setRedWarningModalOpen(true);
    } else {
      setConfirmModalOpen(true);
    }
  };

  const executeApproval = async () => {
    if (!supabase || !payload) return;
    setApproving(true);
    setApprovalWarningMsg(null);
    setErrorMsg(null);
    try {
      const p_itens = Array.from(selectedItemIds);

      const { data, error } = await supabase.rpc('aprovar_itens', {
        p_token: token,
        p_itens,
      });
      if (error) throw error;

      if (data === true) {
        setApprovalSuccessMsg('Aprovado, obrigado!');
        await fetchPublicQuote(true);
      } else {
        setApprovalWarningMsg(
          'Este orçamento já foi respondido anteriormente ou não está mais disponível.'
        );
        await fetchPublicQuote(true);
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setApproving(false);
      setConfirmModalOpen(false);
      setRedWarningModalOpen(false);
    }
  };

  const executeRefusal = async () => {
    if (!supabase || !payload) return;
    setRefusing(true);
    setApprovalWarningMsg(null);
    setErrorMsg(null);
    try {
      const cleanMotivo = refuseMotivo.trim().slice(0, 300);
      const { error } = await supabase.rpc('recusar_orcamento', {
        p_token: token,
        p_motivo: cleanMotivo || null,
      });
      if (error) throw error;

      setRefuseModalOpen(false);
      setRefuseMotivo('');
      await fetchPublicQuote(true);
    } catch (err) {
      setApprovalWarningMsg(formatSupabaseError(err));
      setRefuseModalOpen(false);
    } finally {
      setRefusing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#0f1115] text-slate-100 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-slate-300">
          <Wrench className="h-6 w-6 text-orange-500 animate-spin" />
          <span className="font-semibold">Carregando orçamento...</span>
        </div>
      </div>
    );
  }

  if (errorMsg || !payload) {
    return (
      <div className="min-h-dvh bg-[#0f1115] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#181c23] p-6 text-center space-y-3">
          <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
          <h1 className="text-xl font-bold text-white">Orçamento indisponível</h1>
          <p className="text-sm text-slate-300">
            {errorMsg || 'Não foi possível localizar este orçamento.'}
          </p>
        </div>
      </div>
    );
  }

  const { orcamento, oficina, cliente, veiculo, previsaoEntrega, historico } = payload;
  const statusInfo = getStatusInfo(orcamento.status);
  const previsaoFmt = formatPrevisaoEntregaBR(previsaoEntrega);

  const workshopAddress =
    oficina?.endereco ||
    [
      [oficina?.logradouro, oficina?.numero].filter(Boolean).join(', '),
      oficina?.complemento,
      oficina?.bairro,
      [oficina?.cidade, oficina?.uf].filter(Boolean).join(' - '),
    ]
      .filter(Boolean)
      .join(' · ');

  const workshopPhoneDigits = (oficina?.telefone || '').replace(/\D/g, '');
  const workshopWaDigits = sanitizePhoneForWhatsApp(oficina?.telefone || '');

  const refusalHistEntry = [...historico].reverse().find((h) => h.status === 'recusado');
  const relatoEntrada = (payload.kmInfo?.relato_cliente || '').trim();
  const approvedItems = approvedSummary?.approvedItems || [];
  const timelineItems: OrcamentoStatusHist[] =
    historico.length > 0
      ? historico
      : [
          {
            status: orcamento.status,
            criado_em: orcamento.aprovado_em || orcamento.criado_em,
            mensagem: null,
          },
        ];

  return (
    <div className="min-h-dvh bg-[#0f1115] text-slate-100 py-6 px-4 pb-12">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {/* Cabeçalho da Oficina + Botão Atualizar */}
        <header className="rounded-2xl border border-slate-800 bg-[#181c23] p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-4 min-w-0 flex-1">
              {oficina?.logo_url ? (
                <img
                  src={oficina.logo_url}
                  alt={oficina.nome || 'Logo da oficina'}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 sm:h-16 sm:w-16 rounded-xl bg-white object-contain p-1 shrink-0"
                />
              ) : (
                <div className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                  <Building2 className="h-7 w-7 sm:h-8 sm:w-8" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                  {oficina?.nome || 'Oficina Mecânica'}
                </h1>
                <div className="mt-1 space-y-0.5 text-xs text-slate-400">
                  {(oficina?.documento || oficina?.cnpj_cpf) && (
                    <p>CPF/CNPJ: {oficina.documento || oficina.cnpj_cpf}</p>
                  )}
                  {(oficina?.telefone || oficina?.email) && (
                    <p>{[oficina.telefone, oficina.email].filter(Boolean).join(' · ')}</p>
                  )}
                  {workshopAddress && <p>{workshopAddress}</p>}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => fetchPublicQuote(true)}
              aria-label="Atualizar informações"
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0f1115] px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-orange-400 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>{refreshing ? 'Atualizando' : 'Atualizar'}</span>
            </button>
          </div>
        </header>

        {/* Dados do Cliente e Veículo (SEM telefone nem e-mail do cliente) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-orange-400">
              <User className="h-4 w-4" />
              <span>Cliente</span>
            </div>
            <p className="text-base font-bold text-white">{cliente?.nome || '-'}</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-orange-400">
              <Car className="h-4 w-4" />
              <span>Veículo</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono-num text-base font-bold text-orange-300">
                {formatPlacaDisplay(veiculo?.placa)}
              </span>
              <span className="text-base font-bold text-white">
                {veiculo?.marca} {veiculo?.modelo}
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono-num">
              Ano {veiculo?.ano || '-'}
              {payload.kmInfo?.km_entrada === null || payload.kmInfo?.km_entrada === undefined
                ? veiculo?.km
                  ? ` · ${formatKm(veiculo.km)}`
                  : ''
                : ''}
            </p>
            {(payload.kmInfo?.km_entrada !== null && payload.kmInfo?.km_entrada !== undefined) ||
            (payload.kmInfo?.km_saida !== null && payload.kmInfo?.km_saida !== undefined) ||
            formatWarrantyText(payload.kmInfo?.garantia_dias, payload.kmInfo?.garantia_km) ? (
              <div className="pt-1.5 space-y-0.5 text-xs">
                {payload.kmInfo?.km_entrada !== null && payload.kmInfo?.km_entrada !== undefined && (
                  <p className="text-slate-300 font-mono-num">
                    <span className="text-slate-400">Km na entrada:</span>{' '}
                    {formatKm(payload.kmInfo.km_entrada)}
                  </p>
                )}
                {payload.kmInfo?.km_saida !== null && payload.kmInfo?.km_saida !== undefined && (
                  <p className="text-slate-300 font-mono-num">
                    <span className="text-slate-400">Km na entrega:</span>{' '}
                    {formatKm(payload.kmInfo.km_saida)}
                  </p>
                )}
                {formatWarrantyText(payload.kmInfo?.garantia_dias, payload.kmInfo?.garantia_km) && (
                  <p className="text-emerald-400 font-semibold">
                    Garantia:{' '}
                    {formatWarrantyText(payload.kmInfo?.garantia_dias, payload.kmInfo?.garantia_km)}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Relato registrado na entrada (texto puro, nunca HTML) */}
        {relatoEntrada && (
          <section className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-orange-400">
              <FileText className="h-4 w-4 shrink-0" />
              <span>Relato registrado na entrada</span>
            </div>
            <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed break-words">
              {relatoEntrada}
            </p>
          </section>
        )}

        {/* Mensagem de sucesso imediato após aprovar */}
        {approvalSuccessMsg && (
          <div className="rounded-2xl border border-emerald-500/50 bg-emerald-500/15 p-4 text-emerald-100 space-y-1">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
              <div>
                <p className="text-base font-bold text-white">{approvalSuccessMsg}</p>
                <p className="text-xs text-emerald-200/90">
                  A oficina já recebeu sua aprovação e você pode acompanhar o andamento abaixo.
                </p>
              </div>
            </div>
          </div>
        )}

        {approvalWarningMsg && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            {approvalWarningMsg}
          </div>
        )}

        {/* ESTADO: RECUSADO (sem botões) */}
        {isRefused && (
          <section className="rounded-2xl border border-red-500/40 bg-red-500/10 p-6 text-center space-y-3">
            <XCircle className="h-12 w-12 text-red-400 mx-auto" />
            <div className="space-y-1">
              <span
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-sm font-bold ${statusInfo.badgeClass}`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${statusInfo.dotClass}`} />
                <span>Orçamento recusado</span>
              </span>
              <p className="text-xs text-slate-300 font-mono-num pt-1">
                Em {formatDateTimeBR(refusalHistEntry?.criado_em || orcamento.criado_em)}
              </p>
            </div>
            {refusalHistEntry?.mensagem && refusalHistEntry.mensagem.trim() && (
              <div className="rounded-xl border border-red-500/30 bg-[#181c23]/80 p-3.5 text-left text-xs text-slate-200 space-y-1">
                <p className="font-bold text-red-300">Motivo informado:</p>
                <p className="whitespace-pre-line">{refusalHistEntry.mensagem}</p>
              </div>
            )}
          </section>
        )}

        {/* ESTADO: ACOMPANHAMENTO (aprovado, aguardando_peca, em_manutencao, pronto_retirada, finalizado) */}
        {isTrackingStatus && (
          <div className="space-y-4">
            {/* a) Selo grande do status atual e frase simples */}
            <section className="rounded-2xl border border-slate-800 bg-[#181c23] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  Status do serviço
                </span>
                <span className="text-[11px] text-slate-500">Atualiza automaticamente</span>
              </div>

              <div
                className={`inline-flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-base sm:text-lg font-bold ${statusInfo.badgeClass}`}
              >
                <span className={`h-3 w-3 rounded-full shrink-0 ${statusInfo.dotClass}`} />
                <span>{statusInfo.label}</span>
              </div>

              <p className="text-base font-semibold text-white">
                {getTrackingHeadline(orcamento.status)}
              </p>
            </section>

            {/* b) Cartão Previsão de entrega */}
            {previsaoFmt && (
              <section className="rounded-2xl border border-orange-500/40 bg-orange-500/10 p-4 sm:p-5 flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                  <CalendarClock className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-orange-300">
                    Previsão de entrega
                  </p>
                  <p className="text-lg font-bold text-white capitalize">{previsaoFmt}</p>
                </div>
              </section>
            )}

            {/* d) Em pronto_retirada: endereço da oficina e botões Ligar / WhatsApp */}
            {orcamento.status === 'pronto_retirada' && (
              <section className="rounded-2xl border border-teal-500/40 bg-teal-500/10 p-4 sm:p-5 space-y-3.5">
                <div className="flex items-start gap-3">
                  <MapPin className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-teal-300">Retirada do veículo</h2>
                    <p className="text-sm text-white font-medium mt-0.5">
                      {workshopAddress || 'Consulte o endereço pelo telefone ou WhatsApp da oficina.'}
                    </p>
                  </div>
                </div>

                {workshopPhoneDigits && (
                  <div className="grid grid-cols-2 gap-3">
                    <a
                      href={`tel:${workshopPhoneDigits}`}
                      className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-500/40 bg-[#181c23] px-4 text-sm font-bold text-teal-300 hover:bg-slate-800 transition"
                    >
                      <Phone className="h-4 w-4" />
                      <span>Ligar</span>
                    </a>
                    <a
                      href={`https://wa.me/${workshopWaDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 transition"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                )}
              </section>
            )}

            {/* c) Linha do tempo vertical do mais antigo ao mais recente, atual destacado */}
            <section className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-300">
                Linha do tempo do atendimento
              </h2>

              <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-800">
                {timelineItems.map((entry, idx) => {
                  const isCurrent = idx === timelineItems.length - 1;
                  const hInfo = getStatusInfo(entry.status);
                  return (
                    <div
                      key={entry.id || `${entry.status}-${entry.criado_em}-${idx}`}
                      className="relative"
                    >
                      <span
                        className={`absolute -left-6 top-1.5 h-4 w-4 rounded-full border-2 border-[#181c23] ${
                          isCurrent
                            ? `${hInfo.dotClass} ring-4 ring-orange-500/20`
                            : 'bg-slate-600'
                        }`}
                      />

                      <div
                        className={`rounded-xl border p-3 space-y-1.5 ${
                          isCurrent
                            ? 'border-orange-500/40 bg-[#0f1115]'
                            : 'border-slate-800/80 bg-[#0f1115]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs font-bold ${
                              isCurrent
                                ? hInfo.badgeClass
                                : 'border-slate-700 bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${hInfo.dotClass}`} />
                            <span>{hInfo.label}</span>
                          </span>

                          <span className="font-mono-num text-[11px] text-slate-400">
                            {formatDateTimeBR(entry.criado_em)}
                          </span>
                        </div>

                        {entry.mensagem && entry.mensagem.trim() && (
                          <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                            {entry.mensagem}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* e) Resumo dos itens aprovados e total aprovado (recolhido por padrão) */}
            {approvedSummary && (
              <section className="rounded-2xl border border-slate-800 bg-[#181c23] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setApprovedItemsExpanded((prev) => !prev)}
                  className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white">
                      Resumo dos itens aprovados ({approvedItems.length})
                    </p>
                    <p className="text-xs text-emerald-400 font-mono-num font-bold">
                      Total aprovado: {formatBRL(approvedSummary.approvedTotals.total)}
                    </p>
                  </div>
                  {approvedItemsExpanded ? (
                    <ChevronUp className="h-5 w-5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-slate-400 shrink-0" />
                  )}
                </button>

                {approvedItemsExpanded && (
                  <div className="border-t border-slate-800 p-4 space-y-3">
                    {approvedItems.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Nenhum item listado individualmente.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-800/70">
                        {approvedItems.map((it) => {
                          const isPeca = it.tipo === 'peca';
                          const lineTotal = calcItemTotal(it);
                          return (
                            <div
                              key={it.id}
                              className="py-2 flex items-center justify-between gap-3 text-sm"
                            >
                              <div className="min-w-0">
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wide block ${
                                    isPeca ? 'text-orange-400' : 'text-teal-400'
                                  }`}
                                >
                                  {isPeca ? 'Peça' : 'Mão de obra'}
                                </span>
                                <p className="text-slate-200 text-xs sm:text-sm">
                                  {isPeca ? `${it.quantidade}x ${it.descricao}` : it.descricao}
                                </p>
                              </div>
                              <span className="font-mono-num text-xs sm:text-sm font-semibold text-white shrink-0">
                                {formatBRL(lineTotal)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="border-t border-slate-800 pt-2.5 space-y-1 text-xs">
                      <div className="flex justify-between text-slate-400">
                        <span>Peças aprovadas</span>
                        <span className="font-mono-num">
                          {formatBRL(approvedSummary.approvedTotals.subtotalPecas)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Mão de obra aprovada</span>
                        <span className="font-mono-num">
                          {formatBRL(approvedSummary.approvedTotals.subtotalMaoDeObra)}
                        </span>
                      </div>
                      {approvedSummary.approvedTotals.desconto > 0 && (
                        <div className="flex justify-between text-red-400">
                          <span>
                            {approvedSummary.isPartial ? 'Desconto proporcional' : 'Desconto'}
                          </span>
                          <span className="font-mono-num">
                            - {formatBRL(approvedSummary.approvedTotals.desconto)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between items-baseline pt-1.5 border-t border-slate-800">
                        <span className="text-sm font-bold text-white">Total aprovado</span>
                        <span className="font-mono-num text-base font-bold text-emerald-400">
                          {formatBRL(approvedSummary.approvedTotals.total)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* ESTADO: ENVIADO (ou RASCUNHO) — TELA DE APROVAÇÃO POR ITEM + RECUSAR */}
        {canApproveOrRefuse && (
          <>
            {/* Instruções para o cliente */}
            <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 p-4 text-sm text-orange-200">
              <p className="font-bold">Aprovação por item</p>
              <p className="mt-0.5 text-xs text-orange-200/90">
                Toque em cada peça ou mão de obra para marcar ou desmarcar o que deseja aprovar. Os
                itens em vermelho são recomendados com prioridade por segurança.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCheckAll}
                  className="min-h-[44px] rounded-xl bg-orange-500/20 px-4 text-xs font-semibold text-orange-300 hover:bg-orange-500/30 transition"
                >
                  Marcar todos
                </button>
                <button
                  type="button"
                  onClick={handleUncheckAll}
                  className="min-h-[44px] rounded-xl bg-slate-800 px-4 text-xs font-semibold text-slate-300 hover:bg-slate-700 transition"
                >
                  Desmarcar todos
                </button>
              </div>
            </div>

            {/* Lista de Grupos de Defeitos com Seleção por Linha */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-300 px-1">
                Itens do Orçamento ({payload.itens.length} itens em {defectGroups.length} grupos)
              </h2>

              {defectGroups.map((group) => {
                const urgencyInfo = getUrgencyInfo(group.urgencia);
                const groupIds = group.items.map((i) => i.id);
                const selectedInGroup = group.items.filter((i) => selectedItemIds.has(i.id));
                const allSelected =
                  groupIds.length > 0 && selectedInGroup.length === groupIds.length;
                const noneSelected = selectedInGroup.length === 0;
                const isPartialGroup = !allSelected && !noneSelected;

                const selectedGroupSubtotal = selectedInGroup.reduce(
                  (acc, it) => acc + calcItemTotal(it),
                  0
                );
                const isPartialService = partialServiceGroupKeys.has(group.key);

                const renderSelectableRow = (item: OrcamentoItem, isPeca: boolean) => {
                  const isSelected = selectedItemIds.has(item.id);
                  const lineTotal = calcItemTotal(item);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleToggleItem(item.id)}
                      className={`w-full min-h-[52px] text-left flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/30 active:bg-slate-800/50 transition ${
                        isSelected ? '' : 'opacity-50'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span className="mt-0.5 shrink-0" aria-hidden="true">
                          {isSelected ? (
                            <CheckSquare className="h-5 w-5 text-orange-500" />
                          ) : (
                            <Square className="h-5 w-5 text-slate-500" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <span
                            className={`block text-[11px] font-bold uppercase tracking-wide ${
                              isPeca ? 'text-orange-400' : 'text-teal-400'
                            }`}
                          >
                            {isPeca ? 'Peça' : 'Mão de obra'}
                          </span>
                          <p className="text-sm text-slate-100 font-medium">
                            {isPeca ? `${item.quantidade}x ${item.descricao}` : item.descricao}
                          </p>
                          {isPeca && Number(item.quantidade) !== 1 && (
                            <p className="text-xs text-slate-400 font-mono-num">
                              {item.quantidade}x {formatBRL(item.valor_unitario)}
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className={`font-mono-num text-sm font-semibold shrink-0 ${
                          isSelected ? 'text-white' : 'text-slate-500 line-through'
                        }`}
                      >
                        {formatBRL(lineTotal)}
                      </span>
                    </button>
                  );
                };

                return (
                  <div
                    key={group.key}
                    className={`rounded-2xl border transition overflow-hidden bg-[#181c23] ${
                      noneSelected ? 'border-slate-800 opacity-75' : 'border-slate-700'
                    }`}
                  >
                    {/* Cabeçalho do Defeito (selecionar tudo do grupo) */}
                    <div
                      className={`flex items-center justify-between gap-3 px-4 py-3 border-b ${
                        group.urgencia === 'vermelho'
                          ? 'bg-red-500/10 border-red-500/30'
                          : group.urgencia === 'verde'
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-amber-500/10 border-amber-500/30'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleToggleGroup(groupIds)}
                          className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-orange-400 hover:bg-white/5 focus:outline-none shrink-0"
                          aria-label={`Selecionar tudo de ${group.defeito}`}
                        >
                          {allSelected ? (
                            <CheckSquare className="h-5 w-5 text-orange-500" />
                          ) : isPartialGroup ? (
                            <MinusSquare className="h-5 w-5 text-orange-400" />
                          ) : (
                            <Square className="h-5 w-5 text-slate-500" />
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-400">
                              {group.areaName}
                            </span>
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded-md inline-flex items-center gap-1.5 ${urgencyInfo.bgClass} ${urgencyInfo.colorClass}`}
                            >
                              <span className={`h-2 w-2 rounded-full ${urgencyInfo.dotClass}`} />
                              {urgencyInfo.label}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-white truncate">{group.defeito}</h3>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-mono-num text-base font-bold text-orange-400 block">
                          {formatBRL(selectedGroupSubtotal)}
                        </span>
                        {selectedGroupSubtotal < group.subtotalGroup && (
                          <span className="font-mono-num text-xs text-slate-500 line-through block">
                            {formatBRL(group.subtotalGroup)}
                          </span>
                        )}
                      </div>
                    </div>

                    {group.urgencia === 'vermelho' && (
                      <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/20 flex items-center gap-2 text-xs text-red-300 font-medium">
                        <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                        <span>Recomendado resolver agora, envolve segurança.</span>
                      </div>
                    )}

                    {isPartialService && (
                      <div className="px-4 py-2 bg-sky-500/10 border-b border-sky-500/20 flex items-center gap-2 text-xs text-sky-200 font-medium">
                        <Info className="h-4 w-4 text-sky-400 shrink-0" />
                        <span>
                          Você escolheu aprovar apenas parte deste serviço (peça ou mão de obra).
                        </span>
                      </div>
                    )}

                    {/* Linhas do grupo */}
                    <div className="divide-y divide-slate-800/80">
                      {group.pecas.map((item) => renderSelectableRow(item, true))}
                      {group.maosDeObra.map((item) => renderSelectableRow(item, false))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Observações */}
            {orcamento.observacoes && orcamento.observacoes.trim() && (
              <section className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
                <h3 className="text-sm font-bold text-orange-400">Observações</h3>
                <p className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
                  {orcamento.observacoes}
                </p>
              </section>
            )}

            {/* Totais e Resumo da Seleção */}
            <section className="rounded-2xl border border-orange-500/30 bg-[#181c23] p-5 space-y-2.5">
              <div className="flex justify-between text-sm text-slate-300">
                <span>Subtotal total do orçamento</span>
                <span className="font-mono-num font-semibold">{formatBRL(totalOriginal)}</span>
              </div>
              <div className="flex justify-between text-sm text-emerald-400 font-semibold">
                <span>Subtotal selecionado para aprovação</span>
                <span className="font-mono-num">{formatBRL(subtotalSelected)}</span>
              </div>
              {quoteDiscount > 0 && (
                <div className="flex justify-between text-sm text-red-400">
                  <span>Desconto proporcional</span>
                  <span className="font-mono-num font-semibold">
                    - {formatBRL(proportionalDiscount)}
                  </span>
                </div>
              )}
              <div className="border-t border-slate-700 pt-3 flex justify-between items-baseline">
                <span className="text-base font-bold text-white">Total final aprovado</span>
                <span className="font-mono-num text-2xl font-bold text-orange-400">
                  {formatBRL(finalSelectedTotal)}
                </span>
              </div>
              <p className="text-xs text-slate-400 pt-1">
                Validade de {orcamento.validade_dias} dias · Emitido em{' '}
                {formatDateBR(orcamento.criado_em)}
              </p>
            </section>

            {/* Botões Aprovar Selecionados + Recusar Orçamento */}
            <div className="space-y-3">
              <button
                type="button"
                disabled={selectedItemIds.size === 0}
                onClick={handleAttemptApprove}
                className="w-full min-h-[58px] rounded-2xl bg-orange-500 text-lg font-bold text-slate-950 shadow-lg shadow-orange-500/20 hover:bg-orange-400 active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="h-6 w-6" />
                <span>Aprovar selecionados ({formatBRL(finalSelectedTotal)})</span>
              </button>

              <button
                type="button"
                onClick={() => setRefuseModalOpen(true)}
                className="w-full min-h-[48px] rounded-2xl border border-slate-700 bg-[#181c23] text-sm font-semibold text-red-300 hover:bg-red-500/10 hover:border-red-500/40 active:scale-[0.98] transition flex items-center justify-center gap-2"
              >
                <XCircle className="h-4 w-4" />
                <span>Recusar orçamento</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Modal de Confirmação Normal */}
      {confirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#181c23] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-white">Confirmar aprovação?</h3>
                <p className="text-sm text-slate-300">
                  Você está aprovando {selectedItemIds.size} item(ns) no valor final de{' '}
                  <strong className="text-orange-400 font-mono-num">
                    {formatBRL(finalSelectedTotal)}
                  </strong>
                  . Deseja prosseguir?
                </p>
                {hasAnyPartialService && (
                  <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-200 flex items-start gap-2">
                    <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      Você escolheu aprovar apenas parte deste serviço (peça ou mão de obra).
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={approving}
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={approving}
                onClick={executeApproval}
                className="min-h-[48px] rounded-xl bg-orange-500 text-sm font-bold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
              >
                {approving ? 'Aprovando...' : 'Sim, aprovar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Aviso de Itens Vermelhos Desmarcados */}
      {redWarningModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#181c23] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Atenção: Itens urgentes</h3>
                <p className="mt-1 text-sm text-slate-300">
                  Você está deixando de aprovar itens urgentes de segurança. Deseja continuar?
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRedWarningModalOpen(false)}
                className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                Revisar seleção
              </button>
              <button
                type="button"
                disabled={approving}
                onClick={() => {
                  setRedWarningModalOpen(false);
                  setConfirmModalOpen(true);
                }}
                className="min-h-[48px] rounded-xl bg-red-500 text-sm font-bold text-white hover:bg-red-600 disabled:opacity-50"
              >
                Continuar aprovação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Recusar Orçamento */}
      {refuseModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-500/40 bg-[#181c23] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                <XCircle className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold text-white">Recusar orçamento?</h3>
                <p className="mt-1 text-sm text-slate-300">
                  Se preferir, informe o motivo para a oficina (opcional). Esta ação encerra este
                  orçamento.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <label htmlFor="refuse-motivo">Motivo (opcional)</label>
                <span className="font-mono-num">{refuseMotivo.length}/300</span>
              </div>
              <textarea
                id="refuse-motivo"
                rows={3}
                maxLength={300}
                value={refuseMotivo}
                onChange={(e) => setRefuseMotivo(e.target.value.slice(0, 300))}
                placeholder="Ex.: Vou aguardar próximo mês ou já resolvi..."
                className="w-full rounded-xl border border-slate-700 bg-[#0f1115] p-3 text-sm text-white placeholder:text-slate-500 focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={refusing}
                onClick={() => setRefuseModalOpen(false)}
                className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={refusing}
                onClick={executeRefusal}
                className="min-h-[48px] rounded-xl bg-red-500 text-sm font-bold text-white hover:bg-red-600 disabled:opacity-50"
              >
                {refusing ? 'Enviando...' : 'Confirmar recusa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
