/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Package,
  PackageCheck,
  Search,
  Wrench,
} from 'lucide-react';
import {
  formatPlacaDisplay,
  formatRelativeTimeBR,
  formatShortDateBR,
} from '../lib/formatters';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Orcamento, OrcamentoItem, PecaPedidoStatus } from '../types';

interface PartsArrivalCardProps {
  orcamentos: Orcamento[];
  variant: 'dashboard' | 'board';
  onOpenQuoteById: (orcamentoId: string) => void;
  onRefresh: () => Promise<void>;
}

interface TrackedPartEntry {
  item: OrcamentoItem;
  orcamento: Orcamento;
  placa: string;
  carro: string;
  clienteNome: string;
  mecanicoNome: string;
  status: PecaPedidoStatus;
}

export const PartsArrivalCard: React.FC<PartsArrivalCardProps> = ({
  orcamentos,
  variant,
  onOpenQuoteById,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [collapsedWhenEmpty, setCollapsedWhenEmpty] = useState(true);

  const { arrivedParts, orderedParts, remainingOrderedByQuote } = useMemo(() => {
    const arrived: TrackedPartEntry[] = [];
    const ordered: TrackedPartEntry[] = [];
    const orderedCountMap = new Map<string, number>();

    orcamentos.forEach((orc) => {
      if (orc.status === 'recusado' || orc.status === 'finalizado') return;
      const items = orc.orcamento_itens || [];
      const placa = formatPlacaDisplay(orc.veiculos?.placa);
      const carro = `${orc.veiculos?.marca || ''} ${orc.veiculos?.modelo || ''}`.trim() || 'Veículo';
      const clienteNome = orc.clientes?.nome || 'Cliente';
      const mecanicoNome = orc.veiculos?.mecanico_responsavel?.trim() || '';

      items.forEach((item) => {
        if (item.tipo !== 'peca') return;
        const st = item.peca_status || 'nao_pedida';
        if (st === 'pedida') {
          orderedCountMap.set(orc.id, (orderedCountMap.get(orc.id) || 0) + 1);
          ordered.push({
            item,
            orcamento: orc,
            placa,
            carro,
            clienteNome,
            mecanicoNome,
            status: st,
          });
        } else if (st === 'chegou') {
          arrived.push({
            item,
            orcamento: orc,
            placa,
            carro,
            clienteNome,
            mecanicoNome,
            status: st,
          });
        }
      });
    });

    arrived.sort((a, b) => {
      const tA = a.item.peca_chegou_em ? new Date(a.item.peca_chegou_em).getTime() : 0;
      const tB = b.item.peca_chegou_em ? new Date(b.item.peca_chegou_em).getTime() : 0;
      return tB - tA;
    });

    ordered.sort((a, b) => {
      const tA = a.item.peca_pedida_em ? new Date(a.item.peca_pedida_em).getTime() : 0;
      const tB = b.item.peca_pedida_em ? new Date(b.item.peca_pedida_em).getTime() : 0;
      return tA - tB;
    });

    return {
      arrivedParts: arrived,
      orderedParts: ordered,
      remainingOrderedByQuote: orderedCountMap,
    };
  }, [orcamentos]);

  const totalPending = arrivedParts.length + orderedParts.length;

  const filterEntry = (entry: TrackedPartEntry) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.item.descricao.toLowerCase().includes(q) ||
      entry.placa.toLowerCase().includes(q) ||
      (entry.orcamento.veiculos?.placa || '').toLowerCase().includes(q) ||
      entry.carro.toLowerCase().includes(q) ||
      entry.clienteNome.toLowerCase().includes(q) ||
      entry.mecanicoNome.toLowerCase().includes(q)
    );
  };

  const filteredArrived = arrivedParts.filter(filterEntry);
  const filteredOrdered = orderedParts.filter(filterEntry);

  const handleUpdatePartStatus = async (
    itemId: string,
    nextStatus: PecaPedidoStatus
  ) => {
    if (!supabase) return;
    setBusyItemId(itemId);
    setErrorMsg(null);
    try {
      const nowIso = new Date().toISOString();
      const patch: Partial<OrcamentoItem> = {
        peca_status: nextStatus,
      };
      if (nextStatus === 'chegou') {
        patch.peca_chegou_em = nowIso;
      } else if (nextStatus === 'pedida') {
        patch.peca_pedida_em = nowIso;
        patch.peca_chegou_em = null;
      }

      const { error } = await supabase
        .from('orcamento_itens')
        .update(patch)
        .eq('id', itemId);
      if (error) throw error;
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setBusyItemId(null);
    }
  };

  const handleResumeMaintenance = async (orc: Orcamento) => {
    if (!supabase) return;
    setBusyQuoteId(orc.id);
    setErrorMsg(null);
    try {
      const { error } = await supabase.rpc('atualizar_status', {
        p_orcamento: orc.id,
        p_status: 'em_manutencao',
        p_mensagem: 'Peças chegaram na oficina. Serviço retomado.',
        p_previsao: orc.previsao_entrega || null,
      });
      if (error) throw error;
      await onRefresh();
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setBusyQuoteId(null);
    }
  };

  // No Painel geral, não ocupa espaço se não houver nenhuma peça pedida ou que chegou
  if (variant === 'dashboard' && totalPending === 0) {
    return null;
  }

  // No Quadro "Carros na Oficina", se estiver vazio, mostra apenas um cabeçalho discreto expansível
  if (variant === 'board' && totalPending === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#181c23] overflow-hidden">
        <button
          type="button"
          onClick={() => setCollapsedWhenEmpty((v) => !v)}
          className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Package className="h-4 w-4 text-slate-400 shrink-0" />
            <span className="text-sm font-bold text-slate-200 truncate">
              Chegada de Peças
            </span>
            <span className="text-xs text-slate-400 hidden sm:inline">
              · Nenhuma peça pedida ou aguardando entrega no momento
            </span>
          </div>
          {collapsedWhenEmpty ? (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
          )}
        </button>

        {!collapsedWhenEmpty && (
          <div className="px-4 pb-4 pt-1 text-xs text-slate-400 border-t border-slate-800/80">
            Abra um orçamento na aba <strong className="text-slate-200">3. Itens</strong> e toque em{' '}
            <strong className="text-orange-300">Marcar como pedida</strong> nas peças solicitadas.
            Quando a peça chegar na oficina, você marca aqui com 1 toque e vê na hora de qual carro ela é.
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
              arrivedParts.length > 0
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            {arrivedParts.length > 0 ? (
              <PackageCheck className="h-5 w-5" />
            ) : (
              <Package className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white">
              Controle de Chegada de Peças
            </h3>
            <p className="text-xs text-slate-400">
              {arrivedParts.length > 0 && (
                <span className="text-emerald-400 font-bold">
                  {arrivedParts.length}{' '}
                  {arrivedParts.length === 1 ? 'peça chegou' : 'peças chegaram'}
                </span>
              )}
              {arrivedParts.length > 0 && orderedParts.length > 0 && (
                <span aria-hidden="true"> · </span>
              )}
              {orderedParts.length > 0 && (
                <span className="text-amber-300 font-semibold">
                  {orderedParts.length}{' '}
                  {orderedParts.length === 1 ? 'peça pedida' : 'peças pedidas'}
                </span>
              )}
            </p>
          </div>
        </div>

        {totalPending > 3 && (
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar peça, placa ou mecânico..."
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#0f1115] pl-9 pr-3 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Bloco 1: Peças que CHEGARAM — identificação clara do carro */}
      {filteredArrived.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs font-bold text-emerald-400">
            Peças que chegaram — identificar o veículo ({filteredArrived.length})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredArrived.map((entry) => {
              const isBusy = busyItemId === entry.item.id;
              const isQuoteBusy = busyQuoteId === entry.orcamento.id;
              const allPartsReady =
                entry.orcamento.status === 'aguardando_peca' &&
                (remainingOrderedByQuote.get(entry.orcamento.id) || 0) === 0;

              return (
                <div
                  key={entry.item.id}
                  className="rounded-xl border border-emerald-500/45 bg-[#0f1115] p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-bold text-emerald-400">
                        ✓ Peça chegou{' '}
                        {entry.item.peca_chegou_em
                          ? `· ${formatRelativeTimeBR(entry.item.peca_chegou_em)}`
                          : ''}
                      </p>
                      <p className="text-sm sm:text-base font-bold text-white leading-snug">
                        {entry.item.quantidade}x {entry.item.descricao}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenQuoteById(entry.orcamento.id)}
                      aria-label="Abrir orçamento do carro"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white shrink-0"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Identificação destacada do carro que precisa desta peça */}
                  <button
                    type="button"
                    onClick={() => onOpenQuoteById(entry.orcamento.id)}
                    className="w-full rounded-xl border border-slate-800 bg-[#181c23] px-3 py-2.5 text-left hover:border-emerald-500/50 transition"
                  >
                    <p className="text-[11px] font-semibold text-slate-400">
                      Esta peça é do carro:
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-sm sm:text-base font-bold text-orange-400">
                        {entry.placa}
                      </span>
                      <span className="text-sm font-bold text-white truncate">
                        {entry.carro}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>Cliente: {entry.clienteNome}</span>
                      {entry.mecanicoNome && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-200 font-semibold">
                            Mec.: {entry.mecanicoNome}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleUpdatePartStatus(entry.item.id, 'entregue')}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs sm:text-sm font-bold text-white hover:bg-emerald-500 active:scale-[0.98] transition disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      <span>{isBusy ? 'Salvando...' : 'Confirmar no carro'}</span>
                    </button>

                    {allPartsReady && (
                      <button
                        type="button"
                        disabled={isQuoteBusy}
                        onClick={() => handleResumeMaintenance(entry.orcamento)}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-500/50 bg-orange-500/15 px-3 text-xs font-bold text-orange-300 hover:bg-orange-500/25 disabled:opacity-50"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        <span>{isQuoteBusy ? 'Movendo...' : 'Iniciar manutenção'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bloco 2: Peças PEDIDAS aguardando chegada */}
      {filteredOrdered.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs font-bold text-amber-300">
            Peças pedidas — aguardando entrega ({filteredOrdered.length})
          </p>
          <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#0f1115] overflow-hidden">
            {filteredOrdered.map((entry) => {
              const isBusy = busyItemId === entry.item.id;
              return (
                <div
                  key={entry.item.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenQuoteById(entry.orcamento.id)}
                    className="min-w-0 flex-1 text-left space-y-1 hover:opacity-90"
                  >
                    <p className="text-sm font-bold text-white leading-snug">
                      {entry.item.quantidade}x {entry.item.descricao}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono-num font-bold text-orange-400">
                        {entry.placa}
                      </span>
                      <span className="text-slate-200 font-semibold">{entry.carro}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.clienteNome}</span>
                      {entry.mecanicoNome && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-300">Mec.: {entry.mecanicoNome}</span>
                        </>
                      )}
                      {entry.item.peca_pedida_em && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            Pedida {formatShortDateBR(entry.item.peca_pedida_em)}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleUpdatePartStatus(entry.item.id, 'chegou')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs sm:text-sm font-bold text-white hover:bg-emerald-500 active:scale-[0.98] transition shrink-0 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{isBusy ? 'Salvando...' : 'Peça chegou!'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {search.trim() && filteredArrived.length === 0 && filteredOrdered.length === 0 && (
        <p className="text-xs text-slate-400 py-2">
          Nenhuma peça encontrada para "{search.trim()}".
        </p>
      )}
    </section>
  );
};
