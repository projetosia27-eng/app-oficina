/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, History, ListChecks, Plus, Search, Tag, Trash2, Truck, Wrench, X, Pencil } from 'lucide-react';
import { formatBRL, formatDateBR } from '../lib/formatters';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Fornecedor, Peca, ServicoPadrao, DefeitoPersonalizado, HistoricoPreco } from '../types';
import { SuppliersView } from './SuppliersView';
import { StandardServicesView } from './StandardServicesView';
import { MyDefectsView } from './MyDefectsView';
import { ConfirmModal } from './ConfirmModal';

interface PartsCatalogViewProps {
  userId: string;
  fornecedores: Fornecedor[];
  servicosPadrao: ServicoPadrao[];
  defeitosPersonalizados: DefeitoPersonalizado[];
  onRefresh: () => Promise<void>;
}

type CatalogSubTab = 'pecas' | 'fornecedores' | 'servicos' | 'defeitos' | 'historico';

export const PartsCatalogView: React.FC<PartsCatalogViewProps> = ({
  userId,
  fornecedores,
  servicosPadrao,
  defeitosPersonalizados,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<CatalogSubTab>('pecas');
  const [pecas, setPecas] = useState<Peca[]>([]);
  const [historicoPrecos, setHistoricoPrecos] = useState<HistoricoPreco[]>([]);
  const [loadingPecas, setLoadingPecas] = useState(false);
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal de edição/criação de peça
  const [pecaModalOpen, setPecaModalOpen] = useState(false);
  const [editingPeca, setEditingPeca] = useState<Peca | null>(null);
  const [pecaNome, setPecaNome] = useState('');
  const [pecaCodigo, setPecaCodigo] = useState('');
  const [savingPeca, setSavingPeca] = useState(false);
  const [deletePecaTarget, setDeletePecaTarget] = useState<Peca | null>(null);
  const [deletingPeca, setDeletingPeca] = useState(false);

  const loadCatalogData = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoadingPecas(true);
    try {
      const [pecasRes, histRes] = await Promise.all([
        supabase.from('pecas').select('*').eq('user_id', userId).order('nome'),
        supabase.from('v_historico_precos').select('*').order('criado_em', { ascending: false }).limit(100),
      ]);
      if (pecasRes.error) throw pecasRes.error;
      setPecas((pecasRes.data as Peca[]) || []);
      setHistoricoPrecos((histRes.data as HistoricoPreco[]) || []);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setLoadingPecas(false);
    }
  }, [userId]);

  useEffect(() => {
    loadCatalogData();
  }, [loadCatalogData]);

  const handleSavePeca = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !userId) return;
    if (!pecaNome.trim()) {
      setErrorMsg('Informe o nome da peça.');
      return;
    }

    setSavingPeca(true);
    setErrorMsg(null);
    try {
      if (editingPeca) {
        const { error } = await supabase
          .from('pecas')
          .update({
            nome: pecaNome.trim(),
            codigo: pecaCodigo.trim() || null,
          })
          .eq('id', editingPeca.id)
          .eq('user_id', userId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('pecas').insert({
          user_id: userId,
          nome: pecaNome.trim(),
          codigo: pecaCodigo.trim() || null,
        });
        if (error) throw error;
      }
      await loadCatalogData();
      setPecaModalOpen(false);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSavingPeca(false);
    }
  };

  const handleDeletePeca = async () => {
    if (!supabase || !deletePecaTarget || !userId) return;
    setDeletingPeca(true);
    try {
      const { error } = await supabase
        .from('pecas')
        .delete()
        .eq('id', deletePecaTarget.id)
        .eq('user_id', userId);
      if (error) throw error;
      await loadCatalogData();
      setDeletePecaTarget(null);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
      setDeletePecaTarget(null);
    } finally {
      setDeletingPeca(false);
    }
  };

  const filteredPecas = pecas.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.nome.toLowerCase().includes(q) || (p.codigo && p.codigo.toLowerCase().includes(q));
  });

  const filteredHistorico = historicoPrecos.filter((h) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      h.peca.toLowerCase().includes(q) ||
      (h.fornecedor && h.fornecedor.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Catálogo e Histórico
          </h2>
          <p className="text-sm text-slate-400">
            Gerencie peças, fornecedores, serviços padrões, defeitos e histórico de preços.
          </p>
        </div>

        {subTab === 'pecas' && (
          <button
            type="button"
            onClick={() => {
              setEditingPeca(null);
              setPecaNome('');
              setPecaCodigo('');
              setErrorMsg(null);
              setPecaModalOpen(true);
            }}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 text-sm font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition shrink-0"
          >
            <Plus className="h-5 w-5" />
            <span>Nova Peça</span>
          </button>
        )}
      </div>

      {/* Sub-abas de navegação do catálogo */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('pecas')}
          className={`min-h-[42px] px-4 rounded-xl text-sm font-bold whitespace-nowrap transition flex items-center gap-2 ${
            subTab === 'pecas'
              ? 'bg-orange-500 text-slate-950 shadow-lg shadow-orange-500/20'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Tag className="h-4 w-4" />
          <span>Peças ({pecas.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('fornecedores')}
          className={`min-h-[42px] px-4 rounded-xl text-sm font-bold whitespace-nowrap transition flex items-center gap-2 ${
            subTab === 'fornecedores'
              ? 'bg-orange-500 text-slate-950 shadow-lg shadow-orange-500/20'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Truck className="h-4 w-4" />
          <span>Fornecedores ({fornecedores.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('servicos')}
          className={`min-h-[42px] px-4 rounded-xl text-sm font-bold whitespace-nowrap transition flex items-center gap-2 ${
            subTab === 'servicos'
              ? 'bg-orange-500 text-slate-950 shadow-lg shadow-orange-500/20'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Wrench className="h-4 w-4" />
          <span>Serviços ({servicosPadrao.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('defeitos')}
          className={`min-h-[42px] px-4 rounded-xl text-sm font-bold whitespace-nowrap transition flex items-center gap-2 ${
            subTab === 'defeitos'
              ? 'bg-orange-500 text-slate-950 shadow-lg shadow-orange-500/20'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <ListChecks className="h-4 w-4" />
          <span>Defeitos ({defeitosPersonalizados.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('historico')}
          className={`min-h-[42px] px-4 rounded-xl text-sm font-bold whitespace-nowrap transition flex items-center gap-2 ${
            subTab === 'historico'
              ? 'bg-orange-500 text-slate-950 shadow-lg shadow-orange-500/20'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <History className="h-4 w-4" />
          <span>Histórico de Preços</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Conteúdo das Sub-abas */}
      {subTab === 'fornecedores' ? (
        <SuppliersView userId={userId} fornecedores={fornecedores} onRefresh={onRefresh} />
      ) : subTab === 'servicos' ? (
        <StandardServicesView userId={userId} servicos={servicosPadrao} onRefresh={onRefresh} />
      ) : subTab === 'defeitos' ? (
        <MyDefectsView userId={userId} defeitos={defeitosPersonalizados} onRefresh={onRefresh} />
      ) : subTab === 'historico' ? (
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar no histórico por nome da peça ou fornecedor..."
              className="w-full min-h-[50px] rounded-xl border border-slate-800 bg-[#181c23] pl-12 pr-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
            />
          </div>

          {filteredHistorico.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center">
              <History className="h-10 w-10 text-slate-600 mx-auto mb-2" />
              <p className="text-base font-semibold text-slate-200">Nenhum registro no histórico</p>
              <p className="mt-1 text-sm text-slate-400">
                O histórico de preços de peças compradas e usadas em orçamentos aparecerá aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredHistorico.map((h) => {
                const margem =
                  h.custo_unitario > 0
                    ? ((h.valor_unitario - h.custo_unitario) / h.custo_unitario) * 100
                    : 0;

                return (
                  <div
                    key={h.id}
                    className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-white">{h.peca}</span>
                        {h.fornecedor && (
                          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-orange-400">
                            {h.fornecedor}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">
                        {formatDateBR(h.criado_em)} · Qtd: {h.quantidade} un
                      </p>
                    </div>

                    <div className="flex items-center gap-4 text-right">
                      <div>
                        <p className="text-xs text-slate-400">Custo</p>
                        <p className="text-sm font-semibold font-mono-num text-slate-300">
                          {formatBRL(h.custo_unitario)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400">Preço Cliente</p>
                        <p className="text-sm font-bold font-mono-num text-orange-400">
                          {formatBRL(h.valor_unitario)}
                        </p>
                      </div>
                      {margem > 0 && (
                        <div className="hidden sm:block">
                          <p className="text-xs text-slate-400">Margem</p>
                          <p className="text-xs font-bold font-mono-num text-emerald-400">
                            +{margem.toFixed(0)}%
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Sub-aba Peças */
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar peça por nome ou código..."
              className="w-full min-h-[50px] rounded-xl border border-slate-800 bg-[#181c23] pl-12 pr-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
            />
          </div>

          {loadingPecas ? (
            <div className="py-12 text-center text-slate-400">Carregando peças...</div>
          ) : filteredPecas.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center">
              <Tag className="h-10 w-10 text-slate-600 mx-auto mb-2" />
              <p className="text-base font-semibold text-slate-200">Nenhuma peça cadastrada</p>
              <p className="mt-1 text-sm text-slate-400">
                Cadastre peças manualmente ou adicione direto nos orçamentos.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredPecas.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <h3 className="text-base font-bold text-white">{p.nome}</h3>
                    {p.codigo && (
                      <p className="mt-0.5 text-xs font-mono text-orange-400">Código: {p.codigo}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPeca(p);
                        setPecaNome(p.nome);
                        setPecaCodigo(p.codigo || '');
                        setErrorMsg(null);
                        setPecaModalOpen(true);
                      }}
                      aria-label={`Editar ${p.nome}`}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletePecaTarget(p)}
                      aria-label={`Excluir ${p.nome}`}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Nova/Editar Peça */}
      {pecaModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#181c23] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-lg font-bold text-white">
                {editingPeca ? 'Editar Peça' : 'Nova Peça no Catálogo'}
              </h3>
              <button
                type="button"
                onClick={() => setPecaModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePeca} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Nome da peça *
                </label>
                <input
                  type="text"
                  required
                  value={pecaNome}
                  onChange={(e) => setPecaNome(e.target.value)}
                  placeholder="Ex.: Pastilha de Freio Dianteira"
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Código da peça (opcional)
                </label>
                <input
                  type="text"
                  value={pecaCodigo}
                  onChange={(e) => setPecaCodigo(e.target.value)}
                  placeholder="Ex.: PD/75, VW-302"
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 focus:border-orange-500 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={savingPeca}
                className="w-full min-h-[52px] rounded-xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition disabled:opacity-50"
              >
                {savingPeca ? 'Salvando...' : 'Salvar Peça'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deletePecaTarget)}
        title="Excluir peça do catálogo?"
        description={`Tem certeza que deseja excluir "${deletePecaTarget?.nome}"?`}
        loading={deletingPeca}
        onConfirm={handleDeletePeca}
        onCancel={() => setDeletePecaTarget(null)}
      />
    </div>
  );
};
