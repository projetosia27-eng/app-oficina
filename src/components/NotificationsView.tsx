/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  Eye,
  Info,
  Trash2,
  X,
} from 'lucide-react';
import { formatBRL, formatRelativeTimeBR } from '../lib/formatters';
import type { Notificacao } from '../types';

interface NotificationsViewProps {
  notifications: Notificacao[];
  loading: boolean;
  onBack: () => void;
  onOpenNotification: (notificacao: Notificacao) => Promise<void> | void;
  onMarkAllRead: () => Promise<void>;
  onDeleteNotification: (notificacao: Notificacao) => void;
}

function getNotificationVisual(tipo: Notificacao['tipo']) {
  switch (tipo) {
    case 'aprovado':
      return {
        icon: Check,
        iconBoxClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        valuePrefix: 'Aprovado',
        valueClass: 'text-emerald-400',
      };
    case 'recusado':
      return {
        icon: X,
        iconBoxClass: 'bg-red-500/15 text-red-400 border-red-500/30',
        valuePrefix: 'Valor',
        valueClass: 'text-red-300',
      };
    case 'visualizado':
    default:
      return {
        icon: Eye,
        iconBoxClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
        valuePrefix: 'Valor',
        valueClass: 'text-sky-300',
      };
  }
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  loading,
  onBack,
  onOpenNotification,
  onMarkAllRead,
  onDeleteNotification,
}) => {
  const [filter, setFilter] = useState<'todas' | 'nao_lidas'>('todas');
  const [markingAll, setMarkingAll] = useState(false);

  const unreadList = useMemo(
    () => notifications.filter((n) => !n.lida),
    [notifications]
  );

  const visibleList = useMemo(() => {
    const base = filter === 'nao_lidas' ? unreadList : notifications;
    return base.slice(0, 50);
  }, [notifications, unreadList, filter]);

  const handleMarkAll = async () => {
    if (unreadList.length === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Cabeçalho da Tela */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-800 bg-[#181c23] text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-5 w-5 text-orange-400" />
          </button>
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Notificações
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 font-mono-num">
              {unreadList.length > 0
                ? `${unreadList.length} não ${unreadList.length === 1 ? 'lida' : 'lidas'}`
                : 'Tudo em dia'}
            </p>
          </div>
        </div>

        {unreadList.length > 0 && (
          <button
            type="button"
            disabled={markingAll}
            onClick={handleMarkAll}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#181c23] px-4 text-xs sm:text-sm font-bold text-orange-300 hover:bg-slate-800 disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            <span>{markingAll ? 'Marcando...' : 'Marcar todas como lidas'}</span>
          </button>
        )}
      </div>

      {/* Aviso fixo discreto no topo */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#181c23] px-3.5 py-2.5 text-xs text-slate-400">
        <Info className="h-4 w-4 text-slate-500 shrink-0" />
        <span>Os avisos aparecem quando o OficinaPro está aberto.</span>
      </div>

      {/* Filtro Todas / Não lidas */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#181c23] p-1">
        <button
          type="button"
          onClick={() => setFilter('todas')}
          className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-bold transition ${
            filter === 'todas'
              ? 'bg-orange-500 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Todas ({Math.min(50, notifications.length)})
        </button>
        <button
          type="button"
          onClick={() => setFilter('nao_lidas')}
          className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-bold transition ${
            filter === 'nao_lidas'
              ? 'bg-orange-500 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Não lidas ({unreadList.length})
        </button>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 rounded-2xl border border-slate-800 bg-[#181c23] animate-pulse"
            />
          ))}
        </div>
      ) : visibleList.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center space-y-2">
          <Bell className="h-10 w-10 mx-auto text-slate-600" />
          <p className="text-sm sm:text-base font-semibold text-slate-200">
            {filter === 'nao_lidas' && notifications.length > 0
              ? 'Nenhuma notificação não lida.'
              : 'Você será avisado aqui quando o cliente abrir, aprovar ou recusar um orçamento.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleList.map((n) => {
            const visual = getNotificationVisual(n.tipo);
            const Icon = visual.icon;
            const hasValor =
              n.valor !== null && n.valor !== undefined && Number(n.valor) > 0;

            return (
              <div
                key={n.id}
                className={`rounded-2xl border transition flex items-stretch overflow-hidden ${
                  !n.lida
                    ? 'border-orange-500/45 bg-[#1b2029]'
                    : 'border-slate-800 bg-[#181c23]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenNotification(n)}
                  className="flex-1 min-w-0 p-4 text-left flex items-start gap-3.5 hover:bg-slate-800/30 active:bg-slate-800/50 transition"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${visual.iconBoxClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {!n.lida && (
                          <span
                            className="h-2 w-2 rounded-full bg-orange-500 shrink-0"
                            aria-label="Não lida"
                          />
                        )}
                        <p className="text-sm font-bold text-white truncate">
                          {n.titulo}
                        </p>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                        {formatRelativeTimeBR(n.criado_em)}
                      </span>
                    </div>

                    {n.mensagem && (
                      <p className="text-sm text-slate-300 leading-snug whitespace-pre-line break-words">
                        {n.mensagem}
                      </p>
                    )}

                    {hasValor && (
                      <p className={`font-mono-num text-xs font-bold ${visual.valueClass}`}>
                        {visual.valuePrefix}: {formatBRL(n.valor)}
                      </p>
                    )}

                    {n.detalhe && n.detalhe.trim() && (
                      <p className="rounded-lg border border-slate-800 bg-[#0f1115] px-3 py-2 text-xs text-slate-300 whitespace-pre-line break-words">
                        Motivo: {n.detalhe}
                      </p>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteNotification(n)}
                  aria-label="Excluir notificação"
                  className="min-w-[48px] border-l border-slate-800/80 flex items-center justify-center text-slate-500 hover:bg-red-500/15 hover:text-red-400 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
