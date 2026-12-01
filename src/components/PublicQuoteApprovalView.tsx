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
  ShieldCheck,
  Square,
  User,
  Wrench,
} from 'lucide-react';
import { AREA_MAP, getStatusInfo } from '../data/checklistData';
import {
  calcQuoteTotals,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatKm,
  formatPlacaDisplay,
  getUrgencyInfo,
  groupItemsByDefect,
  DefectGroup,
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

export const PublicQuoteApprovalView: React.FC<PublicQuoteApprovalViewProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [payload, setPayload] = useState<PublicPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedGroupKeys, setSelectedGroupKeys] = useState<Set<string>>(new Set());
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
          // Selecionar todos os grupos por padrão
          const groups = groupItemsByDefect(parsed.itens);
          setSelectedGroupKeys(new Set(groups.map((g) => g.key)));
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

  const subtotalApproved = useMemo(() => {
    return defectGroups
      .filter((g) => selectedGroupKeys.has(g.key))
      .reduce((acc, g) => acc + g.subtotalGroup, 0);
  }, [defectGroups, selectedGroupKeys]);

  const proportionalDiscount = useMemo(() => {
    if (totalOriginal <= 0) return 0;
    const proportion = Math.min(1, subtotalApproved / totalOriginal);
    return Math.round((payload?.orcamento.desconto || 0) * proportion * 100) / 100;
  }, [totalOriginal, subtotalApproved, payload]);

  const finalApprovedTotal = Math.max(0, subtotalApproved - proportionalDiscount);

  const handleToggleGroup = (key: string) => {
    setSelectedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleCheckAll = () => {
    setSelectedGroupKeys(new Set(defectGroups.map((g) => g.key)));
  };

  const handleUncheckAll = () => {
    setSelectedGroupKeys(new Set());
  };

  const handleAttemptApprove = () => {
    // Verificar se algum grupo vermelho foi desmarcado
    const hasUncheckedRed = defectGroups.some(
      (g) => g.urgencia === 'vermelho' && !selectedGroupKeys.has(g.key)
    );

    if (hasUncheckedRed) {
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
      // Todos os IDs de itens (peças e mão de obra) dos grupos selecionados
      const p_itens = defectGroups
        .filter((g) => selectedGroupKeys.has(g.key))
        .flatMap((g) => g.items.map((i) => i.id));

      const { data, error } = await supabase.rpc('aprovar_itens', {
        p_token: token,
        p_itens,
      });
      if (error) throw error;

      if (data === true) {
        setApprovalSuccessMsg('Orçamento aprovado, obrigado!');
        // Atualizar itens locais com decisao = aprovado/recusado
        const updatedItems = payload.itens.map((it) => {
          const isSelected = p_itens.includes(it.id);
          return { ...it, decisao: (isSelected ? 'aprovado' : 'recusado') as ('aprovado' | 'recusado') };
        });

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
  const isApproved = orcamento.status === 'aprovado';
  const statusInfo = getStatusInfo(orcamento.status);

  return (
    <div className="min-h-dvh bg-[#0f1115] text-slate-100 py-6 px-4">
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
              {oficina?.cnpj_cpf && <p>CPF/CNPJ: {oficina.cnpj_cpf}</p>}
              {(oficina?.telefone || oficina?.email) && (
                <p>{[oficina.telefone, oficina.email].filter(Boolean).join(' · ')}</p>
              )}
              {oficina?.endereco && <p>{oficina.endereco}</p>}
            </div>
          </div>
        </header>

        {/* Mensagem pós-aprovação */}
        {approvalSuccessMsg && (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 p-4 text-emerald-200">
            <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
            <div>
              <p className="text-base font-bold text-white">{approvalSuccessMsg}</p>
              <p className="text-xs text-emerald-200/90">
                A oficina já foi notificada da sua aprovação.
              </p>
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
              <p className="text-sm font-bold text-emerald-300">Orçamento aprovado pelo cliente</p>
              <p className="text-xs text-slate-300 font-mono-num">
                Aprovado em {formatDateTimeBR(orcamento.aprovado_em || orcamento.criado_em)}
              </p>
            </div>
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
        {!isApproved && (
          <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 p-4 text-sm text-orange-200">
            <p className="font-bold">Aprovação por item</p>
            <p className="mt-0.5 text-xs text-orange-200/90">
              Selecione os serviços e peças que deseja aprovar. Os itens marcados em vermelho são recomendados com prioridade por questões de segurança.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCheckAll}
                className="rounded-lg bg-orange-500/20 px-3 py-1.5 text-xs font-semibold text-orange-300 hover:bg-orange-500/30"
              >
                Marcar todos
              </button>
              <button
                type="button"
                onClick={handleUncheckAll}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Desmarcar todos
              </button>
            </div>
          </div>
        )}

        {/* Lista de Grupos de Defeitos com Peças e Mão de Obra */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-300 px-1">
            Itens do Orçamento ({defectGroups.length} grupos)
          </h2>

          {defectGroups.map((group) => {
            const urgencyInfo = getUrgencyInfo(group.urgencia);
            const isSelected = selectedGroupKeys.has(group.key);

            return (
              <div
                key={group.key}
                className={`rounded-2xl border transition overflow-hidden bg-[#181c23] ${
                  isSelected ? 'border-slate-700' : 'border-slate-800 opacity-70'
                }`}
              >
                <div
                  className={`flex items-center justify-between gap-3 px-4 py-3 border-b ${
                    group.urgencia === 'vermelho'
                      ? 'bg-red-500/10 border-red-500/30'
                      : group.urgencia === 'verde'
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : 'bg-amber-500/10 border-amber-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {!isApproved ? (
                      <button
                        type="button"
                        onClick={() => handleToggleGroup(group.key)}
                        className="text-orange-400 focus:outline-none shrink-0"
                        aria-label="Selecionar grupo"
                      >
                        {isSelected ? (
                          <CheckSquare className="h-5 w-5 text-orange-500" />
                        ) : (
                          <Square className="h-5 w-5 text-slate-500" />
                        )}
                      </button>
                    ) : (
                      <span
                        className={`h-3 w-3 rounded-full shrink-0 ${
                          group.items.some((i) => i.decisao === 'aprovado')
                            ? 'bg-emerald-500'
                            : 'bg-slate-600'
                        }`}
                      />
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-400">
                          {group.areaName}
                        </span>
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-full ${urgencyInfo.bgClass} ${urgencyInfo.colorClass}`}
                        >
                          {urgencyInfo.label}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-white truncate">
                        {group.defeito}
                      </h3>
                    </div>
                  </div>

                  <span className="font-mono-num text-base font-bold text-orange-400 shrink-0">
                    {formatBRL(group.subtotalGroup)}
                  </span>
                </div>

                {group.urgencia === 'vermelho' && (
                  <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/20 flex items-center gap-2 text-xs text-red-300 font-medium">
                    <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                    <span>Recomendado resolver agora, envolve segurança.</span>
                  </div>
                )}

                {/* Itens do grupo (Peças e Mão de Obra) */}
                <div className="p-4 space-y-2.5 divide-y divide-slate-800/80">
                  {group.pecas.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-orange-400">Peças:</p>
                      {group.pecas.map((item) => {
                        const lineTotal =
                          (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
                        return (
                          <div key={item.id} className="flex justify-between items-start gap-2 text-sm">
                            <span className="text-slate-200">
                              • {item.quantidade}x {item.descricao}
                            </span>
                            <span className="font-mono-num font-semibold text-white shrink-0">
                              {formatBRL(lineTotal)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {group.maosDeObra.length > 0 && (
                    <div className="pt-2 space-y-1.5">
                      <p className="text-xs font-bold text-teal-400">Mão de obra:</p>
                      {group.maosDeObra.map((item) => {
                        const lineTotal =
                          (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
                        return (
                          <div key={item.id} className="flex justify-between items-start gap-2 text-sm">
                            <span className="text-slate-200">• {item.descricao}</span>
                            <span className="font-mono-num font-semibold text-white shrink-0">
                              {formatBRL(lineTotal)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isApproved && (
                    <div className="pt-2 flex items-center gap-1.5 text-xs font-semibold">
                      {group.items.some((i) => i.decisao === 'aprovado') ? (
                        <span className="text-emerald-400">✓ Aprovado pelo cliente</span>
                      ) : (
                        <span className="text-slate-500">✕ Não aprovado</span>
                      )}
                    </div>
                  )}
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
            <span>Subtotal Total do Orçamento</span>
            <span className="font-mono-num font-semibold">{formatBRL(totalOriginal)}</span>
          </div>
          <div className="flex justify-between text-sm text-emerald-400 font-semibold">
            <span>Subtotal Selecionado para Aprovação</span>
            <span className="font-mono-num">{formatBRL(subtotalApproved)}</span>
          </div>
          {proportionalDiscount > 0 && (
            <div className="flex justify-between text-sm text-red-400">
              <span>Desconto Proporcional</span>
              <span className="font-mono-num font-semibold">- {formatBRL(proportionalDiscount)}</span>
            </div>
          )}
          <div className="border-t border-slate-700 pt-3 flex justify-between items-baseline">
            <span className="text-base font-bold text-white">Total Final Aprovado</span>
            <span className="font-mono-num text-2xl font-bold text-orange-400">
              {formatBRL(finalApprovedTotal)}
            </span>
          </div>
          <p className="text-xs text-slate-400 pt-1">
            Validade de {orcamento.validade_dias} dias · Emitido em {formatDateBR(orcamento.criado_em)}
          </p>
        </section>

        {/* Botão Grande Aprovar Selecionados */}
        {!isApproved && (
          <button
            type="button"
            disabled={selectedGroupKeys.size === 0}
            onClick={handleAttemptApprove}
            className="w-full min-h-[58px] rounded-2xl bg-orange-500 text-lg font-bold text-slate-950 shadow-lg shadow-orange-500/20 hover:bg-orange-400 active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-50"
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
              <div>
                <h3 className="text-lg font-bold text-white">Confirmar aprovação?</h3>
                <p className="mt-1 text-sm text-slate-300">
                  Você está aprovando {selectedGroupKeys.size} grupo(s) no valor total de{' '}
                  <strong className="text-orange-400 font-mono-num">
                    {formatBRL(finalApprovedTotal)}
                  </strong>
                  . Deseja prosseguir?
                </p>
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
                  Você está deixando de aprovar itens urgentes de segurança. Deseja continuar mesmo assim?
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
