/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Car,
  CheckCircle2,
  CheckSquare,
  Info,
  MinusSquare,
  ShieldCheck,
  Square,
  User,
  Wrench,
} from 'lucide-react';
import { getStatusInfo } from '../data/checklistData';
import {
  calcQuoteTotals,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatKm,
  formatPlacaDisplay,
  getUrgencyInfo,
  groupItemsByDefect,
} from '../lib/formatters';
import { formatSupabaseError, isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Cliente, Oficina, Orcamento, OrcamentoItem, Veiculo } from '../types';

interface PublicQuoteApprovalViewProps {
  token: string;
}

interface PublicPayload {
  orcamento: Orcamento;
  oficina: Partial<Oficina> | null;
  cliente: Partial<Cliente> | null;
  veiculo: Partial<Veiculo> | null;
  itens: OrcamentoItem[];
}

function normalizeRpcResponse(raw: unknown): PublicPayload | null {
  if (!raw) return null;
  const data = Array.isArray(raw) ? raw[0] : raw;
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;

  if (obj.orcamento && typeof obj.orcamento === 'object') {
    return {
      orcamento: obj.orcamento as Orcamento,
      oficina: (obj.oficina as Partial<Oficina>) || null,
      cliente: (obj.cliente as Partial<Cliente>) || null,
      veiculo: (obj.veiculo as Partial<Veiculo>) || null,
      itens: Array.isArray(obj.itens) ? (obj.itens as OrcamentoItem[]) : [],
    };
  }

  return {
    orcamento: obj as unknown as Orcamento,
    oficina: (obj.oficina as Partial<Oficina>) || null,
    cliente: (obj.cliente as Partial<Cliente>) || null,
    veiculo: (obj.veiculo as Partial<Veiculo>) || null,
    itens: Array.isArray(obj.itens)
      ? (obj.itens as OrcamentoItem[])
      : Array.isArray(obj.orcamento_itens)
      ? (obj.orcamento_itens as OrcamentoItem[])
      : [],
  };
}

function calcItemTotal(item: OrcamentoItem): number {
  return (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
}

export const PublicQuoteApprovalView: React.FC<PublicQuoteApprovalViewProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState<PublicPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [redWarningModalOpen, setRedWarningModalOpen] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approvalSuccessMsg, setApprovalSuccessMsg] = useState<string | null>(null);
  const [approvalWarningMsg, setApprovalWarningMsg] = useState<string | null>(null);

  useEffect(() => {
    const fetchPublicQuote = async () => {
      if (!isSupabaseConfigured || !supabase) {
        setErrorMsg('Aplicativo ainda não conectado ao Supabase.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const { data, error } = await supabase.rpc('orcamento_publico', { p_token: token });
        if (error) throw error;

        const parsed = normalizeRpcResponse(data);
        if (!parsed || !parsed.orcamento) {
          setErrorMsg('Orçamento não encontrado ou link inválido.');
        } else {
          setPayload(parsed);
          setSelectedItemIds(new Set(parsed.itens.map((it) => it.id)));
        }
      } catch (err) {
        setErrorMsg(formatSupabaseError(err));
      } finally {
        setLoading(false);
      }
    };

    fetchPublicQuote();
  }, [token]);

  const defectGroups = useMemo(() => {
    if (!payload) return [];
    return groupItemsByDefect(payload.itens);
  }, [payload]);

  const totals = useMemo(() => {
    if (!payload) return { subtotalPecas: 0, subtotalMaoDeObra: 0, desconto: 0, total: 0 };
    return calcQuoteTotals(payload.itens, payload.orcamento.desconto);
  }, [payload]);

  const totalOriginal = totals.subtotalPecas + totals.subtotalMaoDeObra;

  const isApproved = payload?.orcamento.status === 'aprovado';
  const canApprove =
    payload?.orcamento.status === 'rascunho' || payload?.orcamento.status === 'enviado';
  const isReadOnly = Boolean(payload && !canApprove);

  // Em modo leitura (já aprovado), considera itens com decisao === 'aprovado'
  const effectiveSelectedIds = useMemo(() => {
    if (!payload) return new Set<string>();
    if (isApproved) {
      return new Set(payload.itens.filter((i) => i.decisao === 'aprovado').map((i) => i.id));
    }
    return selectedItemIds;
  }, [payload, isApproved, selectedItemIds]);

  const subtotalSelected = useMemo(() => {
    if (!payload) return 0;
    return payload.itens
      .filter((it) => effectiveSelectedIds.has(it.id))
      .reduce((acc, it) => acc + calcItemTotal(it), 0);
  }, [payload, effectiveSelectedIds]);

  const quoteDiscount = Number(payload?.orcamento.desconto) || 0;

  const proportionalDiscount = useMemo(() => {
    if (quoteDiscount <= 0 || totalOriginal <= 0) return 0;
    const proportion = Math.min(1, subtotalSelected / totalOriginal);
    return Math.round(quoteDiscount * proportion * 100) / 100;
  }, [quoteDiscount, totalOriginal, subtotalSelected]);

  const finalApprovedTotal = Math.max(0, subtotalSelected - proportionalDiscount);

  // Verifica se algum grupo tem apenas parte do serviço (só peça ou só mão de obra)
  const partialServiceGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const group of defectGroups) {
      if (group.pecas.length > 0 && group.maosDeObra.length > 0) {
        const selectedPecas = group.pecas.filter((i) => effectiveSelectedIds.has(i.id)).length;
        const selectedMo = group.maosDeObra.filter((i) => effectiveSelectedIds.has(i.id)).length;
        if ((selectedPecas > 0 && selectedMo === 0) || (selectedMo > 0 && selectedPecas === 0)) {
          keys.add(group.key);
        }
      }
    }
    return keys;
  }, [defectGroups, effectiveSelectedIds]);

  const hasAnyPartialService = partialServiceGroupKeys.size > 0;

  const handleToggleItem = (itemId: string) => {
    if (!canApprove) return;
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
    if (!canApprove) return;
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
    if (!payload || !canApprove) return;
    setSelectedItemIds(new Set(payload.itens.map((i) => i.id)));
  };

  const handleUncheckAll = () => {
    if (!canApprove) return;
    setSelectedItemIds(new Set());
  };

  const handleAttemptApprove = () => {
    if (selectedItemIds.size === 0) return;

    // Verificar se qualquer linha de um defeito vermelho ficou desmarcada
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
        const selectedSet = new Set(p_itens);
        const updatedItems = payload.itens.map((it) => ({
          ...it,
          decisao: (selectedSet.has(it.id) ? 'aprovado' : 'recusado') as 'aprovado' | 'recusado',
        }));

        setPayload({
          ...payload,
          orcamento: {
            ...payload.orcamento,
            status: 'aprovado',
            aprovado_em: new Date().toISOString(),
          },
          itens: updatedItems,
        });
      } else {
        setApprovalWarningMsg(
          'Este orçamento já foi aprovado anteriormente ou não está mais disponível.'
        );
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setApproving(false);
      setConfirmModalOpen(false);
      setRedWarningModalOpen(false);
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

  const { orcamento, oficina, cliente, veiculo } = payload;
  const statusInfo = getStatusInfo(orcamento.status);
  const approvedList = payload.itens.filter((i) => i.decisao === 'aprovado');
  const refusedList = payload.itens.filter((i) => i.decisao !== 'aprovado');

  return (
    <div className="min-h-dvh bg-[#0f1115] text-slate-100 py-6 px-4 pb-12">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {/* Cabeçalho da Oficina */}
        <header className="rounded-2xl border border-slate-800 bg-[#181c23] p-5 flex items-center gap-4">
          {oficina?.logo_url ? (
            <img
              src={oficina.logo_url}
              alt={oficina.nome || 'Logo da oficina'}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-xl bg-white object-contain p-1 shrink-0"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
              <Building2 className="h-8 w-8" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-bold text-white truncate">
              {oficina?.nome || 'Oficina Mecânica'}
            </h1>
            <div className="mt-1 space-y-0.5 text-xs text-slate-400">
              {(oficina?.documento || oficina?.cnpj_cpf) && (
                <p>CPF/CNPJ: {oficina.documento || oficina.cnpj_cpf}</p>
              )}
              {(oficina?.telefone || oficina?.email) && (
                <p>{[oficina.telefone, oficina.email].filter(Boolean).join(' · ')}</p>
              )}
              {oficina?.endereco && <p>{oficina.endereco}</p>}
            </div>
          </div>
        </header>

        {/* Mensagem pós-aprovação com resumo */}
        {approvalSuccessMsg && (
          <div className="rounded-2xl border border-emerald-500/50 bg-emerald-500/15 p-4 text-emerald-100 space-y-2">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
              <div>
                <p className="text-base font-bold text-white">{approvalSuccessMsg}</p>
                <p className="text-xs text-emerald-200/90">
                  A oficina já foi notificada da sua escolha.
                </p>
              </div>
            </div>
            <div className="border-t border-emerald-500/30 pt-2 text-xs space-y-1">
              <p className="font-semibold text-emerald-200">
                Aprovados: {approvedList.length} item(ns) · Total {formatBRL(finalApprovedTotal)}
              </p>
              {refusedList.length > 0 && (
                <p className="text-slate-300">
                  Ficaram de fora: {refusedList.length} item(ns) não selecionado(s)
                </p>
              )}
            </div>
          </div>
        )}

        {approvalWarningMsg && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            {approvalWarningMsg}
          </div>
        )}

        {/* Status de Já Aprovado */}
        {isApproved && (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
            <ShieldCheck className="h-6 w-6 text-emerald-400 shrink-0" />
            <div>
              <p className="text-sm font-bold text-emerald-300">
                Orçamento aprovado pelo cliente (somente leitura)
              </p>
              <p className="text-xs text-slate-300 font-mono-num">
                Aprovado em {formatDateTimeBR(orcamento.aprovado_em || orcamento.criado_em)}
              </p>
            </div>
          </div>
        )}

        {!isApproved && !canApprove && (
          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 text-center text-sm text-slate-300">
            Status atual deste orçamento: <strong>{statusInfo.label}</strong>.
          </div>
        )}

        {/* Dados do Cliente e Veículo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-orange-400">
              <User className="h-4 w-4" />
              <span>Cliente</span>
            </div>
            <p className="text-base font-bold text-white">{cliente?.nome || '-'}</p>
            {cliente?.telefone && (
              <p className="text-xs text-slate-400 font-mono-num">{cliente.telefone}</p>
            )}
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
              Ano {veiculo?.ano || '-'} · {formatKm(veiculo?.km)}
            </p>
          </div>
        </div>

        {/* Instruções para o cliente */}
        {canApprove && (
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
        )}

        {/* Lista de Grupos de Defeitos com Seleção por Linha */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-300 px-1">
            Itens do Orçamento ({payload.itens.length} itens em {defectGroups.length} grupos)
          </h2>

          {defectGroups.map((group) => {
            const urgencyInfo = getUrgencyInfo(group.urgencia);
            const groupIds = group.items.map((i) => i.id);
            const selectedInGroup = group.items.filter((i) => effectiveSelectedIds.has(i.id));
            const allSelected = groupIds.length > 0 && selectedInGroup.length === groupIds.length;
            const noneSelected = selectedInGroup.length === 0;
            const isPartialGroup = !allSelected && !noneSelected;

            const selectedGroupSubtotal = selectedInGroup.reduce(
              (acc, it) => acc + calcItemTotal(it),
              0
            );
            const isPartialService = partialServiceGroupKeys.has(group.key);

            const renderSelectableRow = (item: OrcamentoItem, isPeca: boolean) => {
              const isSelected = effectiveSelectedIds.has(item.id);
              const lineTotal = calcItemTotal(item);

              if (isReadOnly) {
                const isItemApproved = item.decisao === 'aprovado';
                return (
                  <div
                    key={item.id}
                    className={`min-h-[48px] flex items-center justify-between gap-3 px-4 py-3 transition ${
                      isItemApproved ? '' : 'opacity-50'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className={`mt-1 h-2.5 w-2.5 rounded-full shrink-0 ${
                          isItemApproved ? 'bg-emerald-500' : 'bg-slate-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[11px] font-bold uppercase tracking-wide ${
                              isPeca ? 'text-orange-400' : 'text-teal-400'
                            }`}
                          >
                            {isPeca ? 'Peça' : 'Mão de obra'}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                              isItemApproved
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {isItemApproved ? 'Aprovado' : 'Não aprovado'}
                          </span>
                        </div>
                        <p className="text-sm text-slate-100 font-medium mt-0.5">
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
                        isItemApproved ? 'text-white' : 'text-slate-500 line-through'
                      }`}
                    >
                      {formatBRL(lineTotal)}
                    </span>
                  </div>
                );
              }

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
                    {!isReadOnly ? (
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
                    ) : (
                      <span
                        className={`h-3 w-3 rounded-full shrink-0 ${
                          !noneSelected ? 'bg-emerald-500' : 'bg-slate-600'
                        }`}
                      />
                    )}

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

                {!isReadOnly && isPartialService && (
                  <div className="px-4 py-2 bg-sky-500/10 border-b border-sky-500/20 flex items-center gap-2 text-xs text-sky-200 font-medium">
                    <Info className="h-4 w-4 text-sky-400 shrink-0" />
                    <span>
                      Você escolheu aprovar apenas parte deste serviço (peça ou mão de obra).
                    </span>
                  </div>
                )}

                {/* Linhas do grupo (Peças e Mão de Obra com seleção individual) */}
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
            <span>
              {isReadOnly ? 'Subtotal aprovado' : 'Subtotal selecionado para aprovação'}
            </span>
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
              {formatBRL(finalApprovedTotal)}
            </span>
          </div>
          <p className="text-xs text-slate-400 pt-1">
            Validade de {orcamento.validade_dias} dias · Emitido em {formatDateBR(orcamento.criado_em)}
          </p>
        </section>

        {/* Botão Grande Aprovar Selecionados */}
        {canApprove && (
          <button
            type="button"
            disabled={selectedItemIds.size === 0}
            onClick={handleAttemptApprove}
            className="w-full min-h-[58px] rounded-2xl bg-orange-500 text-lg font-bold text-slate-950 shadow-lg shadow-orange-500/20 hover:bg-orange-400 active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="h-6 w-6" />
            <span>Aprovar selecionados ({formatBRL(finalApprovedTotal)})</span>
          </button>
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
                    {formatBRL(finalApprovedTotal)}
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
    </div>
  );
};
