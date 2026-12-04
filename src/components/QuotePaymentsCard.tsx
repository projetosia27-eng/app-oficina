/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Plus, Trash2, X } from 'lucide-react';
import { formatBRL, formatDateBR, getPaymentMethodLabel, PAYMENT_METHODS } from '../lib/formatters';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Pagamento, PagamentoForma } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { CurrencyInput } from './CurrencyInput';

interface QuotePaymentsCardProps {
  orcamentoId: string;
  totalAprovado: number;
  onPaymentsChanged?: () => Promise<void> | void;
}

function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const QuotePaymentsCard: React.FC<QuotePaymentsCardProps> = ({
  orcamentoId,
  totalAprovado,
  onPaymentsChanged,
}) => {
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [valor, setValor] = useState<number>(0);
  const [forma, setForma] = useState<PagamentoForma>('pix');
  const [pagoEm, setPagoEm] = useState<string>(getTodayDateInput);
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Pagamento | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadPagamentos = useCallback(async () => {
    if (!supabase || !orcamentoId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('pagamentos')
        .select('*')
        .eq('orcamento_id', orcamentoId)
        .order('pago_em', { ascending: false });
      if (error) throw error;
      setPagamentos((data as Pagamento[]) || []);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setLoading(false);
    }
  }, [orcamentoId]);

  useEffect(() => {
    loadPagamentos();
  }, [loadPagamentos]);

  const totalRecebido = pagamentos.reduce((acc, p) => acc + (Number(p.valor) || 0), 0);
  const faltaReceber = Math.max(0, totalAprovado - totalRecebido);
  const isQuitado = totalAprovado > 0 && faltaReceber <= 0.01;

  const openAddForm = () => {
    setValor(Math.round(faltaReceber * 100) / 100);
    setForma('pix');
    setPagoEm(getTodayDateInput());
    setObservacao('');
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (valor <= 0) {
      setErrorMsg('Informe um valor maior que R$ 0,00.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.from('pagamentos').insert({
        orcamento_id: orcamentoId,
        valor: Math.round(valor * 100) / 100,
        forma,
        pago_em: pagoEm || getTodayDateInput(),
        observacao: observacao.trim() || null,
      });
      if (error) throw error;
      await loadPagamentos();
      setFormOpen(false);
      await onPaymentsChanged?.();
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async () => {
    if (!supabase || !deleteTarget) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase
        .from('pagamentos')
        .delete()
        .eq('id', deleteTarget.id);
      if (error) throw error;
      await loadPagamentos();
      setDeleteTarget(null);
      await onPaymentsChanged?.();
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-[#181c23] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 shrink-0">
            <CreditCard className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Pagamento</h3>
            <p className="text-xs text-slate-400">Controle interno (não aparece para o cliente)</p>
          </div>
        </div>

        {isQuitado ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>Quitado</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs sm:text-sm font-bold text-white hover:bg-emerald-500 active:scale-[0.98] transition"
          >
            <Plus className="h-4 w-4" />
            <span>Registrar pagamento</span>
          </button>
        )}
      </div>

      {/* Resumo de valores */}
      <div className="grid grid-cols-3 gap-2.5 text-center sm:text-left">
        <div className="rounded-xl border border-slate-800 bg-[#0f1115] p-3">
          <p className="text-[11px] font-semibold text-slate-400">Total aprovado</p>
          <p className="mt-0.5 font-mono-num text-sm sm:text-base font-bold text-white">
            {formatBRL(totalAprovado)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0f1115] p-3">
          <p className="text-[11px] font-semibold text-slate-400">Recebido</p>
          <p className="mt-0.5 font-mono-num text-sm sm:text-base font-bold text-emerald-400">
            {formatBRL(totalRecebido)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0f1115] p-3">
          <p className="text-[11px] font-semibold text-slate-400">Falta receber</p>
          <p
            className={`mt-0.5 font-mono-num text-sm sm:text-base font-bold ${
              faltaReceber > 0.01 ? 'text-orange-400' : 'text-slate-400'
            }`}
          >
            {formatBRL(faltaReceber)}
          </p>
        </div>
      </div>

      {!isQuitado && !formOpen && pagamentos.length > 0 && (
        <button
          type="button"
          onClick={openAddForm}
          className="w-full min-h-[44px] rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
        >
          + Registrar outro pagamento
        </button>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleAddPayment}
          className="rounded-xl border border-emerald-500/40 bg-[#0f1115] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-emerald-300">Novo pagamento</p>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Fechar"
              className="text-slate-400 hover:text-white p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Valor *</label>
              <CurrencyInput
                value={valor}
                onChange={setValor}
                className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base font-mono-num font-bold text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Forma de pagamento *
              </label>
              <select
                value={forma}
                onChange={(e) => setForma(e.target.value as PagamentoForma)}
                className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#181c23] px-3 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Data do pagamento *
              </label>
              <input
                type="date"
                required
                value={pagoEm}
                onChange={(e) => setPagoEm(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#181c23] px-3 text-sm font-mono-num text-white focus:border-emerald-500 focus:outline-none [color-scheme:dark]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Ex.: Entrada 50%, parcela 1/2"
                className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Confirmar pagamento'}
            </button>
          </div>
        </form>
      )}

      {/* Lista de pagamentos lançados */}
      {loading ? (
        <p className="text-xs text-slate-500">Carregando pagamentos...</p>
      ) : pagamentos.length === 0 ? (
        <p className="text-xs text-slate-400">Nenhum pagamento registrado para este orçamento.</p>
      ) : (
        <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-[#0f1115] overflow-hidden">
          {pagamentos.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="font-bold text-white">{getPaymentMethodLabel(p.forma)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num text-slate-400">
                    {formatDateBR(`${p.pago_em}T12:00:00`)}
                  </span>
                </div>
                {p.observacao && (
                  <p className="text-xs text-slate-400 truncate mt-0.5">{p.observacao}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono-num text-sm font-bold text-emerald-400">
                  {formatBRL(p.valor)}
                </span>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(p)}
                  aria-label="Excluir pagamento"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/15 hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir pagamento?"
        description={`Deseja excluir o pagamento de ${formatBRL(deleteTarget?.valor)} (${getPaymentMethodLabel(
          deleteTarget?.forma || 'outro'
        )})?`}
        loading={deleting}
        onConfirm={handleDeletePayment}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
