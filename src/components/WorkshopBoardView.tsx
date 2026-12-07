/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Car,
  Clock,
  Search,
} from 'lucide-react';
import { getStatusInfo } from '../data/checklistData';
import {
  formatBRL,
  formatPlacaDisplay,
  formatPrevisaoEntregaBR,
  formatShortDateBR,
  isPrevisaoAtrasada,
} from '../lib/formatters';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type {
  Orcamento,
  OrcamentoResumoView,
  OrcamentoStatus,
} from '../types';
import { DeliveryKmModal } from './DeliveryKmModal';
import { PartsArrivalCard } from './PartsArrivalCard';

interface WorkshopBoardViewProps {
  userId: string;
  orcamentos: Orcamento[];
  unreadQuoteIds?: Set<string>;
  onOpenQuoteById: (orcamentoId: string) => void;
  onRefresh: () => Promise<void>;
}

const BOARD_COLUMNS: {
  status: OrcamentoStatus;
  title: string;
  shortTitle: string;
  nextStatus: OrcamentoStatus;
  nextLabel: string;
}[] = [
  {
    status: 'enviado',
    title: 'Aguardando aprovação',
    shortTitle: 'Aprovação',
    nextStatus: 'aprovado',
    nextLabel: 'Marcar aprovado',
  },
  {
    status: 'aprovado',
    title: 'Aprovado',
    shortTitle: 'Aprovado',
    nextStatus: 'em_manutencao',
    nextLabel: 'Iniciar manutenção',
  },
  {
    status: 'em_manutencao',
    title: 'Em manutenção',
    shortTitle: 'Manutenção',
    nextStatus: 'pronto_retirada',
    nextLabel: 'Pronto p/ retirar',
  },
  {
    status: 'aguardando_peca',
    title: 'Aguardando peça',
    shortTitle: 'Peça',
    nextStatus: 'em_manutencao',
    nextLabel: 'Retomar manutenção',
  },
  {
    status: 'pronto_retirada',
    title: 'Pronto para retirar',
    shortTitle: 'Retirada',
    nextStatus: 'finalizado',
    nextLabel: 'Finalizar entrega',
  },
];

function getDaysInShop(isoDate: string | null | undefined): number {
  if (!isoDate) return 0;
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return 0;
  return Math.max(0, Math.floor((Date.now() - time) / (1000 * 60 * 60 * 24)));
}

function getPaymentSituation(
  total: number,
  recebido: number
): { label: string; className: string } {
  if (total <= 0) {
    return { label: 'Sem valor', className: 'text-slate-400' };
  }
  if (recebido >= total - 0.01) {
    return { label: 'Pago', className: 'text-emerald-400' };
  }
  if (recebido > 0.01) {
    return { label: 'Parcial', className: 'text-amber-300' };
  }
  return { label: 'A receber', className: 'text-orange-400' };
}

export const WorkshopBoardView: React.FC<WorkshopBoardViewProps> = ({
  userId,
  orcamentos,
  unreadQuoteIds,
  onOpenQuoteById,
  onRefresh,
}) => {
  const [resumos, setResumos] = useState<OrcamentoResumoView[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [plateSearch, setPlateSearch] = useState('');
  const [mobileColumn, setMobileColumn] = useState<OrcamentoStatus>('em_manutencao');
  const [advancingId, setAdvancingId] = useState<string | null>(null);

  const [deliveryModalData, setDeliveryModalData] = useState<{
    orcamentoId: string;
    veiculoId: string;
    placaLabel: string;
    kmEntrada: number | null;
    targetStatus: OrcamentoStatus;
  } | null>(null);

  const loadBoardData = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('v_orcamentos_resumo')
        .select('*')
        .in(
          'status',
          BOARD_COLUMNS.map((c) => c.status)
        )
        .order('criado_em', { ascending: false });

      if (error) throw error;
      setResumos((data as OrcamentoResumoView[]) || []);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadBoardData();
  }, [loadBoardData, orcamentos]);

  const orcMap = useMemo(() => {
    const map = new Map<string, Orcamento>();
    orcamentos.forEach((o) => map.set(o.id, o));
    return map;
  }, [orcamentos]);

  const filteredResumos = useMemo(() => {
    const q = plateSearch.trim().toLowerCase();
    if (!q) return resumos;
    return resumos.filter((r) => {
      const placa = (r.placa || '').toLowerCase();
      const placaDash = formatPlacaDisplay(r.placa).toLowerCase();
      const carro = `${r.marca || ''} ${r.modelo || ''}`.toLowerCase();
      const cliente = (r.cliente || '').toLowerCase();
      const fullOrc = orcMap.get(r.orcamento_id);
      const mecanico = (fullOrc?.veiculos?.mecanico_responsavel || '').toLowerCase();
      return (
        placa.includes(q) ||
        placaDash.includes(q) ||
        carro.includes(q) ||
        cliente.includes(q) ||
        mecanico.includes(q)
      );
    });
  }, [resumos, plateSearch, orcMap]);

  const groupedByColumn = useMemo(() => {
    const map: Record<string, OrcamentoResumoView[]> = {};
    BOARD_COLUMNS.forEach((c) => {
      map[c.status] = [];
    });
    filteredResumos.forEach((r) => {
      if (map[r.status]) {
        map[r.status].push(r);
      }
    });
    return map;
  }, [filteredResumos]);

  const executeAdvanceStatus = async (
    orcamentoId: string,
    nextStatus: OrcamentoStatus,
    previsaoEntrega: string | null
  ) => {
    if (!supabase) return;
    setAdvancingId(orcamentoId);
    setErrorMsg(null);
    try {
      const { error } = await supabase.rpc('atualizar_status', {
        p_orcamento: orcamentoId,
        p_status: nextStatus,
        p_mensagem: null,
        p_previsao: previsaoEntrega,
      });
      if (error) throw error;
      await onRefresh();
      await loadBoardData();
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setAdvancingId(null);
    }
  };

  const handleAdvanceCard = async (
    card: OrcamentoResumoView,
    nextStatus: OrcamentoStatus
  ) => {
    const needsDeliveryKm =
      (nextStatus === 'pronto_retirada' || nextStatus === 'finalizado') &&
      (card.km_saida === null || card.km_saida === undefined);

    if (needsDeliveryKm) {
      const fullOrc = orcMap.get(card.orcamento_id);
      setDeliveryModalData({
        orcamentoId: card.orcamento_id,
        veiculoId: fullOrc?.veiculo_id || '',
        placaLabel: formatPlacaDisplay(card.placa),
        kmEntrada: card.km ?? fullOrc?.km ?? null,
        targetStatus: nextStatus,
      });
      return;
    }

    await executeAdvanceStatus(
      card.orcamento_id,
      nextStatus,
      card.previsao_entrega || null
    );
  };

  const renderCard = (
    card: OrcamentoResumoView,
    nextStatus: OrcamentoStatus,
    nextLabel: string
  ) => {
    const atrasado = isPrevisaoAtrasada(card.previsao_entrega, card.status);
    const previsaoFmt = formatPrevisaoEntregaBR(card.previsao_entrega);
    const dias = getDaysInShop(card.aprovado_em || card.criado_em);
    const displayValor =
      card.status === 'enviado'
        ? Number(card.total_orcado) || 0
        : Number(card.total_aprovado) || 0;
    const paySituation = getPaymentSituation(
      displayValor,
      Number(card.recebido) || 0
    );
    const fullOrc = orcMap.get(card.orcamento_id);
    const dataEntrada = fullOrc?.veiculos?.data_entrada || null;
    const mecanicoResp = fullOrc?.veiculos?.mecanico_responsavel?.trim() || null;
    const items = fullOrc?.orcamento_itens || [];
    const arrivedItems = items.filter((i) => i.tipo === 'peca' && i.peca_status === 'chegou');
    const orderedItems = items.filter((i) => i.tipo === 'peca' && i.peca_status === 'pedida');
    const isAdvancing = advancingId === card.orcamento_id;

    return (
      <div
        key={card.orcamento_id}
        className="rounded-xl border border-slate-800 bg-[#0f1115] overflow-hidden flex flex-col justify-between"
      >
        <button
          type="button"
          onClick={() => onOpenQuoteById(card.orcamento_id)}
          className="p-3.5 text-left space-y-2 hover:bg-slate-800/30 transition"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-mono-num text-sm font-bold tracking-wider text-orange-400">
                {formatPlacaDisplay(card.placa)}
              </span>
              {unreadQuoteIds?.has(card.orcamento_id) && (
                <span className="inline-flex items-center rounded-md border border-orange-500/60 bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-300">
                  Novo
                </span>
              )}
            </div>
            {atrasado && (
              <span className="inline-flex items-center gap-1 rounded-md border border-red-500/50 bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300 shrink-0">
                <AlertTriangle className="h-3 w-3" />
                <span>Atrasado</span>
              </span>
            )}
          </div>

          <div>
            <p className="text-sm font-bold text-white leading-snug truncate">
              {card.marca} {card.modelo}
            </p>
            <p className="text-xs text-slate-400 truncate">{card.cliente}</p>
          </div>

          {(dataEntrada || mecanicoResp) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
              {dataEntrada && (
                <span className="font-mono-num text-slate-400">
                  Ent.: {formatShortDateBR(dataEntrada)}
                </span>
              )}
              {dataEntrada && mecanicoResp && (
                <span aria-hidden="true" className="text-slate-600">·</span>
              )}
              {mecanicoResp && (
                <span className="font-semibold text-orange-300 truncate">
                  Mec.: {mecanicoResp}
                </span>
              )}
            </div>
          )}

          {arrivedItems.length > 0 ? (
            <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-300 truncate">
              ✓ Peça chegou: {arrivedItems[0].descricao}
              {arrivedItems.length > 1 ? ` (+${arrivedItems.length - 1})` : ''}
            </p>
          ) : orderedItems.length > 0 ? (
            <p className="text-[11px] font-semibold text-amber-300 truncate">
              {orderedItems.length}{' '}
              {orderedItems.length === 1 ? 'peça pedida' : 'peças pedidas'}
            </p>
          ) : null}

          {previsaoFmt && (
            <div
              className={`flex items-center gap-1.5 text-[11px] font-medium ${
                atrasado ? 'text-red-300' : 'text-slate-300'
              }`}
            >
              <Clock
                className={`h-3 w-3 shrink-0 ${
                  atrasado ? 'text-red-400' : 'text-orange-400'
                }`}
              />
              <span className="truncate">{previsaoFmt}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
            <span className="font-mono-num text-slate-400">
              {dias === 0 ? 'Hoje' : `${dias}d na oficina`}
            </span>
            <div className="text-right">
              <span className="font-mono-num font-bold text-white block leading-tight">
                {formatBRL(displayValor)}
              </span>
              {card.status !== 'enviado' && (
                <span className={`text-[10px] font-bold ${paySituation.className}`}>
                  {paySituation.label}
                </span>
              )}
            </div>
          </div>
        </button>

        <button
          type="button"
          disabled={isAdvancing}
          onClick={() => handleAdvanceCard(card, nextStatus)}
          className="w-full min-h-[42px] border-t border-slate-800 bg-[#181c23] px-3 text-xs font-bold text-orange-300 hover:bg-orange-500 hover:text-slate-950 transition flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <span>{isAdvancing ? 'Avançando...' : nextLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  const activeMobileColDef =
    BOARD_COLUMNS.find((c) => c.status === mobileColumn) || BOARD_COLUMNS[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            Carros na Oficina
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Acompanhe cada veículo até a entrega com 1 toque.
          </p>
        </div>

        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="search"
            value={plateSearch}
            onChange={(e) => setPlateSearch(e.target.value)}
            placeholder="Buscar placa, carro ou mecânico..."
            className="w-full min-h-[46px] rounded-xl border border-slate-800 bg-[#181c23] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      <PartsArrivalCard
        orcamentos={orcamentos}
        variant="board"
        onOpenQuoteById={onOpenQuoteById}
        onRefresh={async () => {
          await onRefresh();
          await loadBoardData();
        }}
      />

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="h-44 rounded-2xl border border-slate-800 bg-[#181c23] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Celular / Tablet: Abas horizontais por status */}
          <div className="lg:hidden space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {BOARD_COLUMNS.map((col) => {
                const count = groupedByColumn[col.status]?.length || 0;
                const active = mobileColumn === col.status;
                const stInfo = getStatusInfo(col.status);

                return (
                  <button
                    key={col.status}
                    type="button"
                    onClick={() => setMobileColumn(col.status)}
                    className={`min-h-[42px] rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition ${
                      active
                        ? 'bg-orange-500 text-slate-950'
                        : 'border border-slate-800 bg-[#181c23] text-slate-300'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        active ? 'bg-slate-950' : stInfo.dotClass
                      }`}
                    />
                    <span>{col.shortTitle}</span>
                    <span
                      className={`font-mono-num ${
                        active ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-3 space-y-2.5">
              <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-800">
                <span className="text-sm font-bold text-white">
                  {activeMobileColDef.title}
                </span>
                <span className="font-mono-num text-xs font-bold text-slate-400">
                  {groupedByColumn[activeMobileColDef.status]?.length || 0} carros
                </span>
              </div>

              {(groupedByColumn[activeMobileColDef.status]?.length || 0) === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  <Car className="h-8 w-8 mx-auto text-slate-600 mb-2" />
                  Nenhum carro nesta etapa.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {groupedByColumn[activeMobileColDef.status].map((card) =>
                    renderCard(
                      card,
                      activeMobileColDef.nextStatus,
                      activeMobileColDef.nextLabel
                    )
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop: 5 colunas lado a lado */}
          <div className="hidden lg:grid lg:grid-cols-5 gap-3 items-start">
            {BOARD_COLUMNS.map((col) => {
              const cards = groupedByColumn[col.status] || [];
              const stInfo = getStatusInfo(col.status);

              return (
                <div
                  key={col.status}
                  className="rounded-2xl border border-slate-800 bg-[#181c23] p-3 space-y-2.5 min-h-[260px]"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${stInfo.dotClass}`}
                      />
                      <h3 className="text-xs font-bold text-white truncate">
                        {col.title}
                      </h3>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-slate-400 shrink-0">
                      {cards.length}
                    </span>
                  </div>

                  {cards.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      Nenhum carro
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {cards.map((card) =>
                        renderCard(card, col.nextStatus, col.nextLabel)
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {deliveryModalData && (
        <DeliveryKmModal
          open={true}
          userId={userId}
          orcamentoId={deliveryModalData.orcamentoId}
          veiculoId={deliveryModalData.veiculoId}
          placaLabel={deliveryModalData.placaLabel}
          kmEntrada={deliveryModalData.kmEntrada}
          targetStatus={deliveryModalData.targetStatus}
          onCompleted={async () => {
            const { orcamentoId, targetStatus } = deliveryModalData;
            const resItem = resumos.find((r) => r.orcamento_id === orcamentoId);
            setDeliveryModalData(null);
            await executeAdvanceStatus(
              orcamentoId,
              targetStatus,
              resItem?.previsao_entrega || null
            );
          }}
          onSkip={async () => {
            const { orcamentoId, targetStatus } = deliveryModalData;
            const resItem = resumos.find((r) => r.orcamento_id === orcamentoId);
            setDeliveryModalData(null);
            await executeAdvanceStatus(
              orcamentoId,
              targetStatus,
              resItem?.previsao_entrega || null
            );
          }}
          onCancel={() => setDeliveryModalData(null)}
        />
      )}
    </div>
  );
};
