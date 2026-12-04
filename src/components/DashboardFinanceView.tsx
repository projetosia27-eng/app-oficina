/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import {
  ArrowUpRight,
  CreditCard,
  Download,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  DashboardPeriod,
  formatBRL,
  formatDateBR,
  formatPlacaDisplay,
  getPaymentMethodLabel,
  getPeriodDateRange,
  isIsoInRange,
  PAYMENT_METHODS,
} from '../lib/formatters';
import type {
  Orcamento,
  OrcamentoResumoView,
  Pagamento,
  PagamentoForma,
} from '../types';

interface DashboardFinanceViewProps {
  period: DashboardPeriod;
  resumos: OrcamentoResumoView[];
  pagamentos: Pagamento[];
  orcamentos: Orcamento[];
  onOpenQuoteById: (orcamentoId: string) => void;
}

const APPROVED_STATUSES = new Set([
  'aprovado',
  'aguardando_peca',
  'em_manutencao',
  'pronto_retirada',
  'finalizado',
]);

function getPeriodFileSlug(period: DashboardPeriod): string {
  switch (period) {
    case 'hoje':
      return 'hoje';
    case '7dias':
      return '7-dias';
    case 'ano':
      return 'ano';
    case 'mes':
    default:
      return 'mes';
  }
}

export const DashboardFinanceView: React.FC<DashboardFinanceViewProps> = ({
  period,
  resumos,
  pagamentos,
  orcamentos,
  onOpenQuoteById,
}) => {
  const { start, end } = useMemo(() => getPeriodDateRange(period), [period]);

  const resumoMap = useMemo(() => {
    const map = new Map<string, OrcamentoResumoView>();
    resumos.forEach((r) => map.set(r.orcamento_id, r));
    return map;
  }, [resumos]);

  const orcMap = useMemo(() => {
    const map = new Map<string, Orcamento>();
    orcamentos.forEach((o) => map.set(o.id, o));
    return map;
  }, [orcamentos]);

  const periodPayments = useMemo(() => {
    return pagamentos
      .filter((p) => isIsoInRange(p.pago_em, start, end))
      .sort((a, b) => b.pago_em.localeCompare(a.pago_em));
  }, [pagamentos, start, end]);

  const totalRecebidoPeriodo = useMemo(
    () => periodPayments.reduce((acc, p) => acc + (Number(p.valor) || 0), 0),
    [periodPayments]
  );

  const totalsByMethod = useMemo(() => {
    const sums = new Map<PagamentoForma, number>();
    PAYMENT_METHODS.forEach((m) => sums.set(m.value, 0));
    periodPayments.forEach((p) => {
      const current = sums.get(p.forma) || 0;
      sums.set(p.forma, current + (Number(p.valor) || 0));
    });
    return PAYMENT_METHODS.map((m) => ({
      forma: m.value,
      label: m.label,
      total: sums.get(m.value) || 0,
    }));
  }, [periodPayments]);

  const receivablesByClient = useMemo(() => {
    const groups = new Map<
      string,
      {
        clienteNome: string;
        totalFalta: number;
        items: {
          orcamentoId: string;
          placa: string;
          modelo: string;
          totalAprovado: number;
          recebido: number;
          falta: number;
        }[];
      }
    >();

    resumos.forEach((r) => {
      if (!APPROVED_STATUSES.has(r.status)) return;
      const totalAprovado = Number(r.total_aprovado) || 0;
      const recebido = Number(r.recebido) || 0;
      const falta = Math.max(0, totalAprovado - recebido);
      if (falta <= 0.01) return;

      const clientName = r.cliente?.trim() || 'Cliente sem nome';
      const existing = groups.get(clientName) || {
        clienteNome: clientName,
        totalFalta: 0,
        items: [],
      };
      existing.totalFalta += falta;
      existing.items.push({
        orcamentoId: r.orcamento_id,
        placa: r.placa,
        modelo: `${r.marca} ${r.modelo}`.trim(),
        totalAprovado,
        recebido,
        falta,
      });
      groups.set(clientName, existing);
    });

    return Array.from(groups.values()).sort((a, b) => b.totalFalta - a.totalFalta);
  }, [resumos]);

  const totalAReceber = useMemo(
    () => receivablesByClient.reduce((acc, g) => acc + g.totalFalta, 0),
    [receivablesByClient]
  );

  const handleExportCsv = () => {
    const escapeCsv = (val: string | number | null | undefined) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };

    const header = [
      'Data',
      'Cliente',
      'Placa',
      'Veículo',
      'Forma',
      'Valor',
      'Observação',
    ].join(';');

    const rows = periodPayments.map((p) => {
      const res = resumoMap.get(p.orcamento_id);
      const orc = orcMap.get(p.orcamento_id);
      const cliente = res?.cliente || orc?.clientes?.nome || '';
      const placa = formatPlacaDisplay(res?.placa || orc?.veiculos?.placa);
      const veiculo = res
        ? `${res.marca || ''} ${res.modelo || ''}`.trim()
        : orc?.veiculos
        ? `${orc.veiculos.marca || ''} ${orc.veiculos.modelo || ''}`.trim()
        : '';
      const valorFmt = (Number(p.valor) || 0).toFixed(2).replace('.', ',');

      return [
        escapeCsv(formatDateBR(`${p.pago_em}T12:00:00`)),
        escapeCsv(cliente),
        escapeCsv(placa),
        escapeCsv(veiculo),
        escapeCsv(getPaymentMethodLabel(p.forma)),
        escapeCsv(valorFmt),
        escapeCsv(p.observacao || ''),
      ].join(';');
    });

    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `financeiro-pagamentos-${getPeriodFileSlug(period)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Resumo Financeiro + Exportar CSV */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold text-slate-400">Recebido no período</p>
            <p className="mt-1 font-mono-num text-xl sm:text-2xl font-bold text-emerald-400">
              {formatBRL(totalRecebidoPeriodo)}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Total a receber</p>
            <p className="mt-1 font-mono-num text-xl sm:text-2xl font-bold text-orange-400">
              {formatBRL(totalAReceber)}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={periodPayments.length === 0}
          onClick={handleExportCsv}
          className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-sm font-bold text-slate-100 hover:border-orange-500/60 hover:text-orange-300 transition disabled:opacity-40 shrink-0"
        >
          <Download className="h-4 w-4 text-orange-400" />
          <span>Exportar CSV</span>
        </button>
      </div>

      {/* Totais por forma de pagamento */}
      <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-orange-400" />
          <h3 className="text-sm font-bold text-white">Recebido por forma de pagamento</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {totalsByMethod.map((item) => (
            <div
              key={item.forma}
              className="rounded-xl border border-slate-800 bg-[#0f1115] p-3"
            >
              <p className="text-xs text-slate-400 truncate">{item.label}</p>
              <p
                className={`mt-1 font-mono-num text-sm sm:text-base font-bold ${
                  item.total > 0 ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {formatBRL(item.total)}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Lista de pagamentos do período e A receber */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Pagamentos no período */}
        <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-emerald-400" />
              <h3 className="text-base font-bold text-white">
                Pagamentos recebidos ({periodPayments.length})
              </h3>
            </div>
          </div>

          {periodPayments.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">
              Nenhum pagamento registrado neste período.
            </p>
          ) : (
            <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#0f1115] overflow-hidden max-h-[420px] overflow-y-auto">
              {periodPayments.map((p) => {
                const res = resumoMap.get(p.orcamento_id);
                const orc = orcMap.get(p.orcamento_id);
                const cliente = res?.cliente || orc?.clientes?.nome || 'Cliente';
                const placa = formatPlacaDisplay(res?.placa || orc?.veiculos?.placa);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenQuoteById(p.orcamento_id)}
                    className="w-full text-left px-4 py-3 hover:bg-slate-800/40 transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono-num text-orange-400 font-bold">
                          {placa}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-200 truncate">
                          {cliente}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                        <span>{getPaymentMethodLabel(p.forma)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">
                          {formatDateBR(`${p.pago_em}T12:00:00`)}
                        </span>
                        {p.observacao && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{p.observacao}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className="font-mono-num text-sm font-bold text-emerald-400 shrink-0">
                      {formatBRL(p.valor)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* A receber agrupado por cliente */}
        <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-orange-400" />
            <h3 className="text-base font-bold text-white">
              A receber por cliente ({receivablesByClient.length})
            </h3>
          </div>

          {receivablesByClient.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">
              Nenhum saldo em aberto no momento. Tudo quitado!
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {receivablesByClient.map((group) => (
                <div
                  key={group.clienteNome}
                  className="rounded-xl border border-slate-800 bg-[#0f1115] overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/80 bg-slate-900/40">
                    <span className="text-sm font-bold text-white truncate">
                      {group.clienteNome}
                    </span>
                    <span className="font-mono-num text-sm font-bold text-orange-400 shrink-0">
                      {formatBRL(group.totalFalta)}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-800/70">
                    {group.items.map((item) => (
                      <button
                        key={item.orcamentoId}
                        type="button"
                        onClick={() => onOpenQuoteById(item.orcamentoId)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-800/40 transition flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono-num font-bold text-orange-300">
                              {formatPlacaDisplay(item.placa)}
                            </span>
                            <span className="text-slate-300 truncate">{item.modelo}</span>
                          </div>
                          <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                            Aprovado {formatBRL(item.totalAprovado)} · Pago{' '}
                            {formatBRL(item.recebido)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono-num text-xs font-bold text-orange-300">
                            Falta {formatBRL(item.falta)}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
