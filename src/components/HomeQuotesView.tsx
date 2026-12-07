import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { getStatusInfo, STATUS_OPTIONS } from '../data/checklistData';
import {
  calcApprovedQuoteTotals,
  formatBRL,
  formatDateBR,
  formatPlacaDisplay,
  formatPrevisaoEntregaBR,
  isPrevisaoAtrasada,
} from '../lib/formatters';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Orcamento, OrcamentoStatus } from '../types';
import { ConfirmModal } from './ConfirmModal';

interface HomeQuotesViewProps {
  userId: string;
  orcamentos: Orcamento[];
  unreadQuoteIds?: Set<string>;
  loading: boolean;
  onCreateNew: () => void;
  onOpenQuote: (orcamento: Orcamento) => void;
  onDuplicateQuote: (orcamento: Orcamento) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const HomeQuotesView: React.FC<HomeQuotesViewProps> = ({
  userId,
  orcamentos,
  unreadQuoteIds,
  loading,
  onCreateNew,
  onOpenQuote,
  onDuplicateQuote,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | OrcamentoStatus>('todos');
  const [sortBy, setSortBy] = useState<'recentes' | 'previsao_entrega'>('recentes');
  const [deleteTarget, setDeleteTarget] = useState<Orcamento | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orcamentos.filter((orc) => {
      if (statusFilter !== 'todos' && orc.status !== statusFilter) return false;
      if (!q) return true;
      const placa = (orc.veiculos?.placa || '').toLowerCase();
      const placaDash = formatPlacaDisplay(orc.veiculos?.placa).toLowerCase();
      const modelo = `${orc.veiculos?.marca || ''} ${orc.veiculos?.modelo || ''}`.toLowerCase();
      const cliente = (orc.clientes?.nome || '').toLowerCase();
      const mecanico = (orc.veiculos?.mecanico_responsavel || '').toLowerCase();
      const relato = (orc.relato_cliente || '').toLowerCase();
      return (
        placa.includes(q) ||
        placaDash.includes(q) ||
        modelo.includes(q) ||
        cliente.includes(q) ||
        mecanico.includes(q) ||
        relato.includes(q)
      );
    });

    if (sortBy === 'previsao_entrega') {
      return [...list].sort((a, b) => {
        const aTime = a.previsao_entrega ? new Date(a.previsao_entrega).getTime() : NaN;
        const bTime = b.previsao_entrega ? new Date(b.previsao_entrega).getTime() : NaN;
        const aValid = !Number.isNaN(aTime);
        const bValid = !Number.isNaN(bTime);
        if (aValid && bValid) return aTime - bTime;
        if (aValid) return -1;
        if (bValid) return 1;
        return new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime();
      });
    }

    return list;
  }, [orcamentos, search, statusFilter, sortBy]);

  const counts = useMemo(() => {
    const abertos = orcamentos.filter(
      (o) => o.status === 'rascunho' || o.status === 'enviado'
    ).length;
    const emServico = orcamentos.filter(
      (o) =>
        o.status === 'aprovado' ||
        o.status === 'aguardando_peca' ||
        o.status === 'em_manutencao' ||
        o.status === 'pronto_retirada'
    ).length;
    return { total: orcamentos.length, abertos, emServico };
  }, [orcamentos]);

  const handleDelete = async () => {
    if (!supabase || !deleteTarget) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase
        .from('orcamentos')
        .delete()
        .eq('id', deleteTarget.id)
        .eq('user_id', userId);
      if (error) throw error;
      await onRefresh();
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleDuplicate = async (orc: Orcamento) => {
    setDuplicatingId(orc.id);
    setErrorMsg(null);
    try {
      await onDuplicateQuote(orc);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setDuplicatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho com CTA principal */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Orçamentos
          </h2>
          <div className="mt-1 flex items-center gap-2 text-xs sm:text-sm text-slate-400 font-mono-num">
            <span>{counts.total} registrados</span>
            <span aria-hidden="true">·</span>
            <span>{counts.abertos} aguardando</span>
            <span aria-hidden="true">·</span>
            <span className="text-orange-400 font-semibold">{counts.emServico} ativos</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="min-h-[54px] inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 px-6 text-base font-bold text-slate-950 shadow-lg shadow-orange-500/20 hover:bg-orange-400 active:scale-[0.98] transition whitespace-nowrap shrink-0"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
          <span>Novo Orçamento</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Busca e Ordenação */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por placa (ex.: ABC1D23), carro, cliente ou relato..."
            className="w-full min-h-[52px] rounded-2xl border border-slate-800 bg-[#181c23] pl-12 pr-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div className="relative shrink-0 sm:w-64">
          <ArrowUpDown className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-orange-400" />
          <select
            aria-label="Ordenar orçamentos"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recentes' | 'previsao_entrega')}
            className="w-full min-h-[52px] rounded-2xl border border-slate-800 bg-[#181c23] pl-10 pr-4 text-sm font-semibold text-slate-100 focus:border-orange-500 focus:outline-none"
          >
            <option value="recentes">Mais recentes</option>
            <option value="previsao_entrega">Por previsão de entrega</option>
          </select>
        </div>
      </div>

      {/* Filtros de status */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setStatusFilter('todos')}
          className={`min-h-[42px] rounded-xl px-4 text-sm font-semibold transition whitespace-nowrap shrink-0 ${
            statusFilter === 'todos'
              ? 'bg-orange-500 text-slate-950'
              : 'bg-[#181c23] text-slate-300 border border-slate-800 hover:border-slate-700'
          }`}
        >
          Todos
        </button>
        {STATUS_OPTIONS.map((st) => (
          <button
            key={st.value}
            type="button"
            onClick={() => setStatusFilter(st.value)}
            className={`min-h-[42px] rounded-xl px-4 text-sm font-semibold transition whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
              statusFilter === st.value
                ? 'bg-orange-500 text-slate-950'
                : 'bg-[#181c23] text-slate-300 border border-slate-800 hover:border-slate-700'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                statusFilter === st.value ? 'bg-slate-950' : st.dotClass
              }`}
            />
            <span>{st.label}</span>
          </button>
        ))}
      </div>

      {/* Lista */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-32 rounded-2xl border border-slate-800 bg-[#181c23] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center">
          <FileText className="h-10 w-10 mx-auto text-slate-600 mb-3" />
          <p className="text-base font-semibold text-slate-200">
            {orcamentos.length === 0
              ? 'Nenhum orçamento criado ainda'
              : 'Nenhum orçamento corresponde ao filtro'}
          </p>
          <p className="mt-1 text-sm text-slate-400">
            Toque em "Novo Orçamento" para montar o primeiro orçamento pelo celular.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((orc) => {
            const items = orc.orcamento_itens || [];
            const summary = calcApprovedQuoteTotals(items, orc.desconto);
            const displayTotal = summary.hasDecisions
              ? summary.approvedTotals.total
              : summary.allTotals.total;
            const statusInfo = getStatusInfo(orc.status);
            const atrasado = isPrevisaoAtrasada(orc.previsao_entrega, orc.status);
            const previsaoFmt = formatPrevisaoEntregaBR(orc.previsao_entrega);

            return (
              <div
                key={orc.id}
                className="rounded-2xl border border-slate-800 bg-[#181c23] hover:border-slate-700 transition flex items-stretch overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => onOpenQuote(orc)}
                  className="flex-1 min-w-0 p-4 text-left flex flex-col justify-between gap-3 active:bg-slate-800/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${statusInfo.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotClass}`} />
                          <span>{statusInfo.label}</span>
                        </span>
                        {unreadQuoteIds?.has(orc.id) && (
                          <span className="inline-flex items-center rounded-lg border border-orange-500/60 bg-orange-500/20 px-2 py-0.5 text-[11px] font-bold text-orange-300">
                            Novo
                          </span>
                        )}
                        {atrasado && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-red-500/50 bg-red-500/20 px-2 py-0.5 text-[11px] font-bold text-red-300">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>Atrasado</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono-num text-base font-bold tracking-wider text-orange-400">
                          {formatPlacaDisplay(orc.veiculos?.placa)}
                        </span>
                        <span className="text-sm font-semibold text-slate-200 truncate">
                          {orc.veiculos?.marca} {orc.veiculos?.modelo}{' '}
                          {orc.veiculos?.ano ? `${orc.veiculos.ano}` : ''}
                        </span>
                      </div>

                      <p className="text-sm text-slate-300 truncate font-medium">
                        {orc.clientes?.nome || 'Cliente não informado'}
                      </p>

                      {(orc.veiculos?.mecanico_responsavel || orc.veiculos?.data_entrada) && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          {orc.veiculos?.data_entrada && (
                            <span className="font-mono-num">
                              Entrada: {formatDateBR(orc.veiculos.data_entrada)}
                            </span>
                          )}
                          {orc.veiculos?.data_entrada && orc.veiculos?.mecanico_responsavel && (
                            <span aria-hidden="true">·</span>
                          )}
                          {orc.veiculos?.mecanico_responsavel && (
                            <span className="text-slate-200 font-semibold">
                              Mec.: {orc.veiculos.mecanico_responsavel}
                            </span>
                          )}
                        </div>
                      )}

                      {orc.relato_cliente && orc.relato_cliente.trim() && (
                        <p className="text-xs text-slate-400 line-clamp-1">
                          Relato: {orc.relato_cliente.trim()}
                        </p>
                      )}

                      {items.some((i) => i.tipo === 'peca' && i.peca_status === 'chegou') && (
                        <p className="text-xs font-bold text-emerald-400">
                          ✓ Peça chegou para este carro
                        </p>
                      )}

                      {previsaoFmt && (
                        <div
                          className={`flex items-center gap-1.5 text-xs font-medium ${
                            atrasado ? 'text-red-300' : 'text-slate-300'
                          }`}
                        >
                          <Clock
                            className={`h-3.5 w-3.5 shrink-0 ${
                              atrasado ? 'text-red-400' : 'text-orange-400'
                            }`}
                          />
                          <span>Previsão: {previsaoFmt}</span>
                        </div>
                      )}

                      {orc.status === 'aprovado' && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {(() => {
                              const approvedCount = items.filter(
                                (i) => i.decisao === 'aprovado'
                              ).length;
                              if (items.length > 0 && approvedCount === items.length) {
                                return 'Aprovado Total';
                              }
                              if (
                                (approvedCount > 0 && approvedCount < items.length) ||
                                items.some((i) => i.decisao === 'recusado')
                              ) {
                                return 'Aprovado Parcial';
                              }
                              return 'Aprovado pelo cliente';
                            })()}{' '}
                            ·{' '}
                            <span className="font-mono-num">
                              {formatDateBR(orc.aprovado_em || orc.criado_em)}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    <ChevronRight className="h-5 w-5 text-slate-500 shrink-0 mt-0.5" />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
                      <span className="font-mono-num">{formatDateBR(orc.criado_em)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{items.length} itens</span>
                    </div>

                    <div className="text-right shrink-0">
                      {summary.isPartial && (
                        <span className="font-mono-num text-[11px] text-slate-500 line-through block leading-none mb-0.5">
                          {formatBRL(summary.allTotals.total)}
                        </span>
                      )}
                      <span
                        className={`font-mono-num text-base font-bold ${
                          summary.hasDecisions ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {formatBRL(displayTotal)}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex flex-col border-l border-slate-800/80">
                  <button
                    type="button"
                    disabled={duplicatingId === orc.id}
                    onClick={() => handleDuplicate(orc)}
                    title="Duplicar orçamento como rascunho"
                    aria-label="Duplicar orçamento"
                    className="flex-1 min-w-[48px] flex items-center justify-center text-slate-400 hover:bg-orange-500/15 hover:text-orange-400 transition disabled:opacity-40"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(orc)}
                    title="Excluir orçamento"
                    aria-label="Excluir orçamento"
                    className="flex-1 min-w-[48px] border-t border-slate-800/80 flex items-center justify-center text-slate-500 hover:bg-red-500/10 hover:text-red-400 transition"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir orçamento?"
        description={`Deseja excluir o orçamento da placa ${formatPlacaDisplay(
          deleteTarget?.veiculos?.placa
        )}? Todos os itens vinculados serão apagados.`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
