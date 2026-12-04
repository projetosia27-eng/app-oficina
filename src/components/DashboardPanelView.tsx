/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Clock,
  CreditCard,
  DollarSign,
  MessageCircle,
  Package,
  Percent,
  Receipt,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  buildClientApprovalWhatsAppUrl,
  DashboardPeriod,
  formatBRL,
  formatPlacaDisplay,
  formatPrevisaoEntregaBR,
  getPeriodDateRange,
  isIsoInRange,
  isPrevisaoAtrasada,
} from '../lib/formatters';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type {
  Oficina,
  Orcamento,
  OrcamentoResumoView,
  OrcamentoStatusHist,
  Pagamento,
} from '../types';
import { DashboardFinanceView } from './DashboardFinanceView';
import { PartsArrivalCard } from './PartsArrivalCard';

interface DashboardPanelViewProps {
  userId: string;
  oficina: Oficina | null;
  orcamentos: Orcamento[];
  onOpenQuoteById: (orcamentoId: string) => void;
  onCreateNew: () => void;
  onRefresh: () => Promise<void>;
}

const APPROVED_STATUSES = new Set([
  'aprovado',
  'aguardando_peca',
  'em_manutencao',
  'pronto_retirada',
  'finalizado',
]);

const PERIOD_OPTIONS: { value: DashboardPeriod; label: string }[] = [
  { value: 'hoje', label: 'Hoje' },
  { value: '7dias', label: '7 dias' },
  { value: 'mes', label: 'Mês' },
  { value: 'ano', label: 'Ano' },
];

export const DashboardPanelView: React.FC<DashboardPanelViewProps> = ({
  userId,
  oficina,
  orcamentos,
  onOpenQuoteById,
  onCreateNew,
  onRefresh,
}) => {
  const [subView, setSubView] = useState<'visao' | 'financeiro'>('visao');
  const [period, setPeriod] = useState<DashboardPeriod>('mes');

  const [resumos, setResumos] = useState<OrcamentoResumoView[]>([]);
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([]);
  const [statusHists, setStatusHists] = useState<OrcamentoStatusHist[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPanelData = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [resumoRes, pagRes] = await Promise.all([
        supabase.from('v_orcamentos_resumo').select('*'),
        supabase.from('pagamentos').select('*').order('pago_em', { ascending: false }),
      ]);

      if (resumoRes.error) throw resumoRes.error;
      if (pagRes.error) throw pagRes.error;

      const resumoRows = (resumoRes.data as OrcamentoResumoView[]) || [];
      setResumos(resumoRows);
      setPagamentos((pagRes.data as Pagamento[]) || []);

      // Busca histórico dos orçamentos em acompanhamento para medir dias em aguardando_peca / pronto_retirada / enviado
      const watchIds = resumoRows
        .filter(
          (r) =>
            r.status === 'enviado' ||
            r.status === 'aguardando_peca' ||
            r.status === 'pronto_retirada'
        )
        .map((r) => r.orcamento_id);

      if (watchIds.length > 0) {
        const { data: histData } = await supabase
          .from('orcamento_status_hist')
          .select('*')
          .in('orcamento_id', watchIds)
          .order('criado_em', { ascending: false });
        setStatusHists((histData as OrcamentoStatusHist[]) || []);
      } else {
        setStatusHists([]);
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadPanelData();
  }, [loadPanelData, orcamentos]);

  const orcamentoMap = useMemo(() => {
    const map = new Map<string, Orcamento>();
    orcamentos.forEach((o) => map.set(o.id, o));
    return map;
  }, [orcamentos]);

  const { start, end } = useMemo(() => getPeriodDateRange(period), [period]);

  // Cálculos dos KPIs do período
  const kpis = useMemo(() => {
    const approvedInPeriod = resumos.filter(
      (r) =>
        APPROVED_STATUSES.has(r.status) &&
        isIsoInRange(r.aprovado_em || r.criado_em, start, end)
    );

    const vendasAprovadas = approvedInPeriod.reduce(
      (acc, r) => acc + (Number(r.total_aprovado) || 0),
      0
    );

    const recebidoPeriodo = pagamentos
      .filter((p) => isIsoInRange(p.pago_em, start, end))
      .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);

    const aReceberTotal = resumos
      .filter((r) => APPROVED_STATUSES.has(r.status))
      .reduce((acc, r) => {
        const saldo = Math.max(
          0,
          (Number(r.total_aprovado) || 0) - (Number(r.recebido) || 0)
        );
        return acc + saldo;
      }, 0);

    const lucroEstimado = approvedInPeriod.reduce(
      (acc, r) =>
        acc + ((Number(r.total_aprovado) || 0) - (Number(r.custo_aprovado) || 0)),
      0
    );

    const pecasSemCustoTotal = approvedInPeriod.reduce(
      (acc, r) => acc + (Number(r.pecas_sem_custo) || 0),
      0
    );

    const ticketMedio =
      approvedInPeriod.length > 0 ? vendasAprovadas / approvedInPeriod.length : 0;

    // Taxa de aprovação no período: aprovados / (enviados + aprovados + recusados) criados no período
    const sentOrDecidedInPeriod = resumos.filter(
      (r) =>
        r.status !== 'rascunho' && isIsoInRange(r.criado_em, start, end)
    );
    const approvedAmongSent = sentOrDecidedInPeriod.filter((r) =>
      APPROVED_STATUSES.has(r.status)
    ).length;

    const taxaAprovacao =
      sentOrDecidedInPeriod.length > 0
        ? Math.round((approvedAmongSent / sentOrDecidedInPeriod.length) * 100)
        : 0;

    return {
      vendasAprovadas,
      qtdAprovados: approvedInPeriod.length,
      recebidoPeriodo,
      aReceberTotal,
      lucroEstimado,
      pecasSemCustoTotal,
      ticketMedio,
      taxaAprovacao,
      approvedAmongSent,
      totalSentOrDecided: sentOrDecidedInPeriod.length,
    };
  }, [resumos, pagamentos, start, end]);

  // Últimos 6 meses para gráfico comparativo (Vendas aprovadas x Recebido)
  const monthlyBars = useMemo(() => {
    const now = new Date();
    const months: {
      key: string;
      label: string;
      vendas: number;
      recebido: number;
    }[] = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const key = `${y}-${String(m + 1).padStart(2, '0')}`;
      const label = d
        .toLocaleDateString('pt-BR', { month: 'short' })
        .replace(/\.$/, '')
        .replace(/^[a-z]/, (c) => c.toUpperCase());

      const monthStart = new Date(y, m, 1, 0, 0, 0, 0);
      const monthEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);

      const vendas = resumos
        .filter(
          (r) =>
            APPROVED_STATUSES.has(r.status) &&
            isIsoInRange(r.aprovado_em || r.criado_em, monthStart, monthEnd)
        )
        .reduce((acc, r) => acc + (Number(r.total_aprovado) || 0), 0);

      const recebido = pagamentos
        .filter((p) => isIsoInRange(p.pago_em, monthStart, monthEnd))
        .reduce((acc, p) => acc + (Number(p.valor) || 0), 0);

      months.push({ key, label, vendas, recebido });
    }

    const maxVal = Math.max(
      1,
      ...months.map((m) => Math.max(m.vendas, m.recebido))
    );

    return { months, maxVal };
  }, [resumos, pagamentos]);

  // Alertas "Atenção"
  const alerts = useMemo(() => {
    const now = Date.now();
    const dayMs = 1000 * 60 * 60 * 24;

    const latestStatusTimestamp = (orcId: string, targetStatus: string, fallback: string) => {
      const match = statusHists.find(
        (h) => h.orcamento_id === orcId && h.status === targetStatus
      );
      return match?.criado_em || fallback;
    };

    const items: {
      id: string;
      orcamentoId: string;
      kind: 'atrasado' | 'peca' | 'sem_resposta' | 'retirada' | 'receber';
      title: string;
      subtitle: string;
      whatsappUrl?: string;
    }[] = [];

    resumos.forEach((r) => {
      const placa = formatPlacaDisplay(r.placa);
      const carro = `${r.marca || ''} ${r.modelo || ''}`.trim();

      if (isPrevisaoAtrasada(r.previsao_entrega, r.status)) {
        items.push({
          id: `atrasado-${r.orcamento_id}`,
          orcamentoId: r.orcamento_id,
          kind: 'atrasado',
          title: `${placa} · ${carro} — Entrega atrasada`,
          subtitle: `${r.cliente} · Previsão: ${formatPrevisaoEntregaBR(r.previsao_entrega)}`,
        });
      }

      if (r.status === 'aguardando_peca') {
        const since = latestStatusTimestamp(r.orcamento_id, 'aguardando_peca', r.criado_em);
        const days = Math.floor((now - new Date(since).getTime()) / dayMs);
        if (days > 3) {
          items.push({
            id: `peca-${r.orcamento_id}`,
            orcamentoId: r.orcamento_id,
            kind: 'peca',
            title: `${placa} · ${carro} — Aguardando peça há ${days} dias`,
            subtitle: r.cliente,
          });
        }
      }

      if (r.status === 'enviado') {
        const since = latestStatusTimestamp(r.orcamento_id, 'enviado', r.criado_em);
        const days = Math.floor((now - new Date(since).getTime()) / dayMs);
        if (days > 3) {
          const fullOrc = orcamentoMap.get(r.orcamento_id);
          const waUrl =
            fullOrc && fullOrc.clientes?.telefone
              ? buildClientApprovalWhatsAppUrl({
                  cliente: fullOrc.clientes,
                  veiculo: fullOrc.veiculos,
                  oficina,
                  orcamento: fullOrc,
                  items: fullOrc.orcamento_itens || [],
                })
              : undefined;

          items.push({
            id: `resp-${r.orcamento_id}`,
            orcamentoId: r.orcamento_id,
            kind: 'sem_resposta',
            title: `${placa} · ${carro} — Enviado há ${days} dias sem resposta`,
            subtitle: `${r.cliente} · ${formatBRL(r.total_orcado)}`,
            whatsappUrl: waUrl,
          });
        }
      }

      if (r.status === 'pronto_retirada') {
        const since = latestStatusTimestamp(r.orcamento_id, 'pronto_retirada', r.criado_em);
        const days = Math.floor((now - new Date(since).getTime()) / dayMs);
        if (days > 2) {
          items.push({
            id: `ret-${r.orcamento_id}`,
            orcamentoId: r.orcamento_id,
            kind: 'retirada',
            title: `${placa} · ${carro} — Pronto para retirar há ${days} dias`,
            subtitle: r.cliente,
          });
        }
      }

      if (APPROVED_STATUSES.has(r.status)) {
        const falta = Math.max(
          0,
          (Number(r.total_aprovado) || 0) - (Number(r.recebido) || 0)
        );
        if (falta > 0.01 && (r.status === 'finalizado' || r.status === 'pronto_retirada')) {
          items.push({
            id: `pag-${r.orcamento_id}`,
            orcamentoId: r.orcamento_id,
            kind: 'receber',
            title: `${placa} · ${carro} — Falta receber ${formatBRL(falta)}`,
            subtitle: `${r.cliente} · Total aprovado ${formatBRL(r.total_aprovado)}`,
          });
        }
      }
    });

    return items;
  }, [resumos, statusHists, orcamentoMap, oficina]);

  return (
    <div className="space-y-5">
      {/* Cabeçalho e controles do Painel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#181c23] p-1 w-fit">
          <button
            type="button"
            onClick={() => setSubView('visao')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-bold transition ${
              subView === 'visao'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Visão geral
          </button>
          <button
            type="button"
            onClick={() => setSubView('financeiro')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-bold transition ${
              subView === 'financeiro'
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Financeiro
          </button>
        </div>

        {/* Seletor de Período */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPeriod(opt.value)}
              className={`min-h-[40px] rounded-xl px-3.5 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                period === opt.value
                  ? 'bg-orange-500 text-slate-950'
                  : 'border border-slate-800 bg-[#181c23] text-slate-300 hover:border-slate-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-28 rounded-2xl border border-slate-800 bg-[#181c23] animate-pulse"
            />
          ))}
        </div>
      ) : resumos.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center space-y-3">
          <BarChart3 className="h-10 w-10 mx-auto text-slate-600" />
          <div>
            <p className="text-base font-bold text-slate-100">
              Seu painel começa quando você criar o primeiro orçamento
            </p>
            <p className="mt-1 text-sm text-slate-400">
              Acompanhe vendas aprovadas, recebimentos, lucro estimado e pendências aqui.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNew}
            className="min-h-[48px] inline-flex items-center justify-center rounded-xl bg-orange-500 px-5 text-sm font-bold text-slate-950 hover:bg-orange-400"
          >
            Criar Primeiro Orçamento
          </button>
        </div>
      ) : subView === 'financeiro' ? (
        <DashboardFinanceView
          period={period}
          resumos={resumos}
          pagamentos={pagamentos}
          orcamentos={orcamentos}
          onOpenQuoteById={onOpenQuoteById}
        />
      ) : (
        <>
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Vendas aprovadas</span>
                <DollarSign className="h-4 w-4 text-orange-400" />
              </div>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
                {formatBRL(kpis.vendasAprovadas)}
              </p>
              <p className="text-xs font-mono-num text-slate-400">
                {kpis.qtdAprovados}{' '}
                {kpis.qtdAprovados === 1 ? 'serviço aprovado' : 'serviços aprovados'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Recebido</span>
                <CreditCard className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-emerald-400">
                {formatBRL(kpis.recebidoPeriodo)}
              </p>
              <p className="text-xs text-slate-400">Pagamentos no período</p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>A receber</span>
                <Receipt className="h-4 w-4 text-orange-400" />
              </div>
              <p
                className={`font-mono-num text-xl sm:text-2xl font-bold ${
                  kpis.aReceberTotal > 0 ? 'text-orange-400' : 'text-slate-300'
                }`}
              >
                {formatBRL(kpis.aReceberTotal)}
              </p>
              <p className="text-xs text-slate-400">Saldo em aberto total</p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Lucro estimado</span>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
                {formatBRL(kpis.lucroEstimado)}
              </p>
              <p className="text-xs text-slate-400">Aprovado menos custo de peças</p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Ticket médio</span>
                <Wrench className="h-4 w-4 text-slate-400" />
              </div>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
                {formatBRL(kpis.ticketMedio)}
              </p>
              <p className="text-xs text-slate-400">Média por serviço aprovado</p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Taxa de aprovação</span>
                <Percent className="h-4 w-4 text-orange-400" />
              </div>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
                {kpis.taxaAprovacao}%
              </p>
              <p className="text-xs font-mono-num text-slate-400">
                {kpis.approvedAmongSent} de {kpis.totalSentOrDecided} enviados
              </p>
            </div>
          </div>

          {/* Aviso de peças sem custo informado */}
          {kpis.pecasSemCustoTotal > 0 && (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                <strong>
                  {kpis.pecasSemCustoTotal}{' '}
                  {kpis.pecasSemCustoTotal === 1 ? 'peça' : 'peças'}
                </strong>{' '}
                sem custo informado: o lucro pode estar maior que o real.
              </span>
            </div>
          )}

          {/* Card Controle de Chegada de Peças (exibido quando há peças pedidas ou que chegaram) */}
          <PartsArrivalCard
            orcamentos={orcamentos}
            variant="dashboard"
            onOpenQuoteById={onOpenQuoteById}
            onRefresh={async () => {
              await onRefresh();
              await loadPanelData();
            }}
          />

          {/* Gráfico comparativo 6 meses + Atenção */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Gráfico 6 meses */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Últimos 6 meses
                  </h3>
                  <p className="text-xs text-slate-400">
                    Comparativo mensal entre vendas aprovadas e recebido
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" />
                    <span>Vendas</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                    <span>Recebido</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-52 pt-4">
                {monthlyBars.months.map((m) => {
                  const vendasPct = Math.round((m.vendas / monthlyBars.maxVal) * 100);
                  const recebidoPct = Math.round((m.recebido / monthlyBars.maxVal) * 100);

                  return (
                    <div
                      key={m.key}
                      className="flex flex-col items-center h-full justify-end gap-2"
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-1.5">
                        <div className="w-3.5 sm:w-5 h-full flex items-end">
                          <div
                            title={`Vendas: ${formatBRL(m.vendas)}`}
                            style={{
                              height: `${m.vendas > 0 ? Math.max(6, vendasPct) : 2}%`,
                            }}
                            className={`w-full rounded-t-md transition-all ${
                              m.vendas > 0 ? 'bg-orange-500' : 'bg-slate-800'
                            }`}
                          />
                        </div>
                        <div className="w-3.5 sm:w-5 h-full flex items-end">
                          <div
                            title={`Recebido: ${formatBRL(m.recebido)}`}
                            style={{
                              height: `${m.recebido > 0 ? Math.max(6, recebidoPct) : 2}%`,
                            }}
                            className={`w-full rounded-t-md transition-all ${
                              m.recebido > 0 ? 'bg-emerald-500' : 'bg-slate-800'
                            }`}
                          />
                        </div>
                      </div>
                      <div className="text-center">
                        <p className="text-xs font-bold text-slate-200">{m.label}</p>
                        <p className="text-[10px] font-mono-num text-slate-400 hidden sm:block">
                          {m.vendas > 0
                            ? `${Math.round(m.vendas / 100) / 10}k`
                            : '0'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Atenção */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-orange-400" />
                  <h3 className="text-base font-bold text-white">
                    Atenção ({alerts.length})
                  </h3>
                </div>
              </div>

              {alerts.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0f1115] p-6 text-center">
                  <p className="text-sm font-semibold text-emerald-400">
                    Tudo em dia na oficina!
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Nenhum carro atrasado, orçamento sem resposta ou pagamento pendente.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {alerts.map((al) => (
                    <div
                      key={al.id}
                      className="rounded-xl border border-slate-800 bg-[#0f1115] p-3 flex items-start justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenQuoteById(al.orcamentoId)}
                        className="min-w-0 flex-1 text-left group"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          {al.kind === 'atrasado' && (
                            <Clock className="h-3.5 w-3.5 text-red-400 shrink-0" />
                          )}
                          {al.kind === 'peca' && (
                            <Package className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )}
                          {al.kind === 'sem_resposta' && (
                            <Clock className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                          )}
                          {al.kind === 'retirada' && (
                            <Wrench className="h-3.5 w-3.5 text-teal-400 shrink-0" />
                          )}
                          {al.kind === 'receber' && (
                            <DollarSign className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                          )}
                          <span className="text-slate-100 group-hover:text-orange-300 truncate">
                            {al.title}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400 truncate">
                          {al.subtitle}
                        </p>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {al.whatsappUrl && (
                          <a
                            href={al.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>Lembrar cliente</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenQuoteById(al.orcamentoId)}
                          aria-label="Abrir orçamento"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
