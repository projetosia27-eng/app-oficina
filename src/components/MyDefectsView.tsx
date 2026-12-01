import React, { useMemo, useState } from 'react';
import { ListChecks, Pencil, Plus, Trash2, X } from 'lucide-react';
import { CAR_AREAS } from '../data/checklistData';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { AreaId, DefeitoPersonalizado } from '../types';
import { ConfirmModal } from './ConfirmModal';

interface MyDefectsViewProps {
  userId: string;
  defeitos: DefeitoPersonalizado[];
  onRefresh: () => Promise<void>;
}

export const MyDefectsView: React.FC<MyDefectsViewProps> = ({
  userId,
  defeitos,
  onRefresh,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DefeitoPersonalizado | null>(null);
  const [area, setArea] = useState<AreaId>('motor');
  const [nome, setNome] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DefeitoPersonalizado | null>(null);
  const [deleting, setDeleting] = useState(false);

  const grouped = useMemo(() => {
    return CAR_AREAS.map((areaDef) => ({
      area: areaDef,
      items: defeitos.filter((d) => d.area === areaDef.id),
    }));
  }, [defeitos]);

  const openNew = (presetArea?: AreaId) => {
    setEditing(null);
    setArea(presetArea || 'motor');
    setNome('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (d: DefeitoPersonalizado) => {
    setEditing(d);
    setArea((d.area as AreaId) || 'motor');
    setNome(d.nome);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (!nome.trim()) {
      setErrorMsg('Digite o nome do defeito.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      if (editing) {
        const { error } = await supabase
          .from('defeitos_personalizados')
          .update({ area, nome: nome.trim() })
          .eq('id', editing.id)
          .eq('user_id', userId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('defeitos_personalizados').insert({
          user_id: userId,
          area,
          nome: nome.trim(),
        });
        if (error) throw error;
      }
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!supabase || !deleteTarget) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase
        .from('defeitos_personalizados')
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Meus Defeitos
          </h2>
          <p className="text-sm text-slate-400">
            Defeitos personalizados que aparecem junto com a lista padrão no checklist visual.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openNew()}
          className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 text-sm font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition whitespace-nowrap shrink-0"
        >
          <Plus className="h-5 w-5" />
          <span>Adicionar Defeito</span>
        </button>
      </div>

      {errorMsg && !modalOpen && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {defeitos.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center">
          <ListChecks className="h-10 w-10 mx-auto text-slate-600 mb-2" />
          <p className="text-base font-semibold text-slate-200">
            Nenhum defeito personalizado salvo ainda
          </p>
          <p className="mt-1 text-sm text-slate-400">
            Você pode cadastrar aqui ou direto na área do carro durante o checklist.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {grouped
            .filter((g) => g.items.length > 0)
            .map(({ area: areaDef, items }) => (
              <div
                key={areaDef.id}
                className="rounded-2xl border border-slate-800 bg-[#181c23] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 bg-[#141820]">
                  <div>
                    <h3 className="text-base font-bold text-white">{areaDef.nome}</h3>
                    <p className="text-xs text-slate-400 font-mono-num">
                      {items.length} {items.length === 1 ? 'personalizado' : 'personalizados'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNew(areaDef.id)}
                    className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 text-xs font-bold text-orange-400 hover:bg-slate-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Novo</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {items.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <span className="text-sm font-medium text-slate-100 min-w-0 flex-1">
                        {d.nome}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(d)}
                          aria-label={`Editar ${d.nome}`}
                          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(d)}
                          aria-label={`Excluir ${d.nome}`}
                          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#181c23] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-lg font-bold text-white">
                {editing ? 'Editar Defeito' : 'Novo Defeito Personalizado'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Área do carro *
                </label>
                <select
                  value={area}
                  onChange={(e) => setArea(e.target.value as AreaId)}
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 focus:border-orange-500 focus:outline-none"
                >
                  {CAR_AREAS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Nome do defeito *
                </label>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Retentor do volante vazando"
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
                disabled={saving}
                className="w-full min-h-[52px] rounded-xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar Defeito'}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir defeito personalizado?"
        description={`Tem certeza que deseja excluir "${deleteTarget?.nome}" da sua lista? Orçamentos antigos não serão afetados.`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
