import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  BookOpen,
  Building2,
  ClipboardList,
  Database,
  ListChecks,
  LogOut,
  Plus,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ClientsVehiclesView } from './components/ClientsVehiclesView';
import { ConfirmModal } from './components/ConfirmModal';
import { HelpView } from './components/HelpView';
import { HomeQuotesView } from './components/HomeQuotesView';
import { MyDefectsView } from './components/MyDefectsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrcamentoEditor } from './components/OrcamentoEditor';
import { PartsCatalogView } from './components/PartsCatalogView';
import { PublicQuoteApprovalView } from './components/PublicQuoteApprovalView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SqlSetupModal } from './components/SqlSetupModal';
import { StandardServicesView } from './components/StandardServicesView';
import { SuppliersView } from './components/SuppliersView';
import { TutorialModal } from './components/TutorialModal';
import { WorkshopProfileView } from './components/WorkshopProfileView';
import { formatSupabaseError, isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  AppTab,
  Cliente,
  DefeitoPersonalizado,
  Fornecedor,
  Oficina,
  Orcamento,
  OrcamentoItem,
  ServicoPadrao,
  Veiculo,
} from './types';

export default function App() {
  // Detecta página pública de aprovação pelo cliente (?orcamento=TOKEN)
  const publicQuoteToken = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const tok = params.get('orcamento');
    return tok ? tok.trim() : null;
  }, []);

  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(!publicQuoteToken);

  const [activeTab, setActiveTab] = useState<AppTab>('inicio');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingOrcamento, setEditingOrcamento] = useState<Orcamento | null>(null);
  const [preselectedClienteId, setPreselectedClienteId] = useState<string | undefined>();
  const [preselectedVeiculoId, setPreselectedVeiculoId] = useState<string | undefined>();

  const [oficina, setOficina] = useState<Oficina | null>(null);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [servicosPadrao, setServicosPadrao] = useState<ServicoPadrao[]>([]);
  const [defeitosPersonalizados, setDefeitosPersonalizados] = useState<DefeitoPersonalizado[]>(
    []
  );

  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);

  useEffect(() => {
    if (oficina && oficina.tutorial_visto === false) {
      setShowTutorial(true);
    }
  }, [oficina]);

  useEffect(() => {
    if (publicQuoteToken) return;
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, [publicQuoteToken]);

  const loadAllData = useCallback(async () => {
    if (!supabase || !session?.user) return;
    setDataLoading(true);
    setDataError(null);

    try {
      const uid = session.user.id;
      const [oficinaRes, clientesRes, veiculosRes, orcRes, fornRes, srvRes, defRes] =
        await Promise.all([
          supabase.from('oficinas').select('*').eq('user_id', uid).maybeSingle(),
          supabase.from('clientes').select('*').eq('user_id', uid).order('nome'),
          supabase.from('veiculos').select('*').eq('user_id', uid).order('placa'),
          supabase
            .from('orcamentos')
            .select('*, clientes(*), veiculos(*), orcamento_itens(*)')
            .eq('user_id', uid)
            .order('criado_em', { ascending: false }),
          supabase.from('fornecedores').select('*').eq('user_id', uid).order('nome'),
          supabase.from('servicos_padrao').select('*').eq('user_id', uid).order('nome'),
          supabase
            .from('defeitos_personalizados')
            .select('*')
            .eq('user_id', uid)
            .order('nome'),
        ]);

      const firstErr =
        oficinaRes.error ||
        clientesRes.error ||
        veiculosRes.error ||
        orcRes.error ||
        fornRes.error ||
        srvRes.error ||
        defRes.error;

      if (firstErr) throw firstErr;

      setOficina((oficinaRes.data as Oficina) || null);
      setClientes((clientesRes.data as Cliente[]) || []);
      setVeiculos((veiculosRes.data as Veiculo[]) || []);
      setOrcamentos((orcRes.data as Orcamento[]) || []);
      setFornecedores((fornRes.data as Fornecedor[]) || []);
      setServicosPadrao((srvRes.data as ServicoPadrao[]) || []);
      setDefeitosPersonalizados((defRes.data as DefeitoPersonalizado[]) || []);
    } catch (err) {
      setDataError(formatSupabaseError(err));
    } finally {
      setDataLoading(false);
    }
  }, [session?.user]);

  useEffect(() => {
    if (!publicQuoteToken && session?.user) {
      loadAllData();
    }
  }, [publicQuoteToken, session?.user, loadAllData]);

  // Se houver ?orcamento=TOKEN, abre a página pública sem login
  if (publicQuoteToken) {
    return (
      <>
        <PublicQuoteApprovalView token={publicQuoteToken} />
        <OfflineIndicator />
      </>
    );
  }

  const handleConfirmSignOut = async () => {
    setLoggingOut(true);
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
    } finally {
      setSession(null);
      setOficina(null);
      setClientes([]);
      setVeiculos([]);
      setOrcamentos([]);
      setFornecedores([]);
      setServicosPadrao([]);
      setDefeitosPersonalizados([]);
      setEditorOpen(false);
      setEditingOrcamento(null);
      setDataError(null);
      setActiveTab('inicio');
      setConfirmLogoutOpen(false);
      setLoggingOut(false);
    }
  };

  const openNewQuote = (cId?: string, vId?: string) => {
    setEditingOrcamento(null);
    setPreselectedClienteId(cId);
    setPreselectedVeiculoId(vId);
    setEditorOpen(true);
  };

  const openExistingQuote = (orc: Orcamento) => {
    setEditingOrcamento(orc);
    setPreselectedClienteId(undefined);
    setPreselectedVeiculoId(undefined);
    setEditorOpen(true);
  };

  const handleDuplicateQuote = async (sourceOrc: Orcamento) => {
    if (!supabase || !session?.user) return;
    const uid = session.user.id;

    const { data: newOrc, error: orcErr } = await supabase
      .from('orcamentos')
      .insert({
        user_id: uid,
        cliente_id: sourceOrc.cliente_id,
        veiculo_id: sourceOrc.veiculo_id,
        status: 'rascunho',
        desconto: Number(sourceOrc.desconto) || 0,
        validade_dias: Number(sourceOrc.validade_dias) || 7,
        observacoes: sourceOrc.observacoes || '',
      })
      .select('*, clientes(*), veiculos(*)')
      .single();

    if (orcErr) throw orcErr;

    const sourceItems = sourceOrc.orcamento_itens || [];
    let copiedItems: OrcamentoItem[] = [];
    if (sourceItems.length > 0) {
      const itemsToInsert = sourceItems.map((it) => ({
        orcamento_id: newOrc.id,
        area_do_carro: it.area_do_carro,
        defeito: it.defeito,
        descricao: it.descricao,
        tipo: it.tipo,
        quantidade: it.quantidade,
        valor_unitario: it.valor_unitario,
        urgencia: it.urgencia || 'amarelo',
      }));
      const { data: insertedItems, error: itemsErr } = await supabase
        .from('orcamento_itens')
        .insert(itemsToInsert)
        .select();
      if (itemsErr) throw itemsErr;
      copiedItems = (insertedItems as OrcamentoItem[]) || [];
    }

    await loadAllData();
    setEditingOrcamento({
      ...(newOrc as Orcamento),
      orcamento_itens: copiedItems,
    });
    setPreselectedClienteId(undefined);
    setPreselectedVeiculoId(undefined);
    setEditorOpen(true);
  };

  if (authLoading) {
    return (
      <div className="min-h-dvh bg-[#0f1115] flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-300">
          <Wrench className="h-6 w-6 text-orange-500 animate-spin" />
          <span className="font-semibold">Carregando OficinaPro...</span>
        </div>
      </div>
    );
  }

  if (!session?.user) {
    return (
      <>
        <AuthScreen />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: { id: AppTab; label: string; shortLabel: string; icon: typeof ClipboardList }[] = [
    { id: 'inicio', label: 'Orçamentos', shortLabel: 'Início', icon: ClipboardList },
    { id: 'clientes', label: 'Clientes', shortLabel: 'Clientes', icon: Users },
    { id: 'catalogo', label: 'Catálogo', shortLabel: 'Catálogo', icon: BookOpen },
    { id: 'oficina', label: 'Minha Oficina', shortLabel: 'Oficina', icon: Building2 },
  ];

  const handleCompleteTutorial = async () => {
    if (!supabase || !session?.user) return;
    try {
      await supabase
        .from('oficinas')
        .upsert({ user_id: session.user.id, tutorial_visto: true }, { onConflict: 'user_id' });
      if (oficina) {
        setOficina({ ...oficina, tutorial_visto: true });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setShowTutorial(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#0f1115] text-slate-100 flex flex-col">
      {/* Barra Superior */}
      <header className="sticky top-0 z-30 h-13 md:h-16 border-b border-slate-800/90 bg-[#0f1115]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 sm:gap-6 px-4 sm:px-6">
          {/* Zona 1: Marca / Oficina */}
          <button
            type="button"
            onClick={() => {
              setEditorOpen(false);
              setActiveTab('inicio');
            }}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2.5 min-w-0 max-w-[160px] sm:max-w-xs md:max-w-sm"
          >
            {oficina?.logo_url ? (
              <img
                src={oficina.logo_url}
                alt={oficina.nome || 'Logo da oficina'}
                referrerPolicy="no-referrer"
                className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-contain bg-white/10 shrink-0 p-0.5"
              />
            ) : (
              <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400 shrink-0">
                <Wrench className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            )}
            <span className="truncate">
              {oficina?.nome?.trim() ? oficina.nome : 'OficinaPro'}
            </span>
          </button>

          {/* Zona 2: Links desktop */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-semibold">
            {navItems.map((item) => {
              const active = !editorOpen && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEditorOpen(false);
                    setActiveTab(item.id);
                  }}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition ${
                    active
                      ? 'border-orange-500 text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zona 3: Ação Principal + Botão Sair visível no cabeçalho */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block md:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => openNewQuote()}
              className="min-h-[38px] md:min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3 sm:px-4 text-xs md:text-sm font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Novo Orçamento</span>
              <span className="sm:hidden">Novo</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              aria-label="Sair da conta"
              className="min-h-[38px] md:min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 text-xs md:text-sm font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4 text-orange-400" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-5 pb-24 lg:pb-10">
        {dataError && (
          <div className="mb-5 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-red-200">{dataError}</p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSqlModal(true)}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-orange-400 hover:bg-slate-700"
              >
                <Database className="h-4 w-4" />
                <span>Ver Script SQL</span>
              </button>
              <button
                type="button"
                onClick={loadAllData}
                className="min-h-[42px] rounded-xl bg-red-600 px-3.5 text-xs font-bold text-white hover:bg-red-500"
              >
                Tentar de novo
              </button>
            </div>
          </div>
        )}

        {editorOpen ? (
          <OrcamentoEditor
            key={editingOrcamento?.id || 'new'}
            userId={session.user.id}
            oficina={oficina}
            clientes={clientes}
            veiculos={veiculos}
            fornecedores={fornecedores}
            servicosPadrao={servicosPadrao}
            defeitosPersonalizados={defeitosPersonalizados}
            initialOrcamento={editingOrcamento}
            preselectedClienteId={preselectedClienteId}
            preselectedVeiculoId={preselectedVeiculoId}
            onClose={() => {
              setEditorOpen(false);
              loadAllData();
            }}
            onSaved={loadAllData}
            onDuplicateQuote={handleDuplicateQuote}
          />
        ) : activeTab === 'inicio' ? (
          <HomeQuotesView
            userId={session.user.id}
            orcamentos={orcamentos}
            loading={dataLoading}
            onCreateNew={() => openNewQuote()}
            onOpenQuote={openExistingQuote}
            onDuplicateQuote={handleDuplicateQuote}
            onRefresh={loadAllData}
          />
        ) : activeTab === 'clientes' ? (
          <ClientsVehiclesView
            userId={session.user.id}
            clientes={clientes}
            veiculos={veiculos}
            orcamentos={orcamentos}
            onRefresh={loadAllData}
            onOpenQuote={openExistingQuote}
            onStartQuoteForVehicle={(cId, vId) => openNewQuote(cId, vId)}
          />
        ) : activeTab === 'catalogo' ? (
          <PartsCatalogView
            userId={session.user.id}
            fornecedores={fornecedores}
            servicosPadrao={servicosPadrao}
            defeitosPersonalizados={defeitosPersonalizados}
            onRefresh={loadAllData}
          />
        ) : (
          <div className="space-y-8">
            <WorkshopProfileView
              userId={session.user.id}
              userEmail={session.user.email || ''}
              oficina={oficina}
              onUpdated={(next) => setOficina(next)}
            />
            <div className="border-t border-slate-800 pt-8">
              <HelpView onRestartTutorial={() => setShowTutorial(true)} />
            </div>
          </div>
        )}
      </main>

      {/* Navegação Inferior Fixa para Polegar (Mobile/Tablet) */}
      {!editorOpen && (
        <nav
          aria-label="Navegação principal"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-[#0f1115]/95 backdrop-blur-md pb-safe"
        >
          <div className="grid grid-cols-4 h-14 items-center">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex flex-col items-center justify-center h-full transition ${
                    active ? 'text-orange-400' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="mt-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {showTutorial && <TutorialModal onComplete={handleCompleteTutorial} />}

      <ConfirmModal
        open={confirmLogoutOpen}
        title="Sair da conta?"
        description="Você será desconectado do OficinaPro neste aparelho e voltará para a tela de login."
        confirmLabel="Sim, sair"
        cancelLabel="Ficar"
        loading={loggingOut}
        onConfirm={handleConfirmSignOut}
        onCancel={() => setConfirmLogoutOpen(false)}
      />

      <OfflineIndicator />
      <SqlSetupModal open={showSqlModal} onClose={() => setShowSqlModal(false)} />
    </div>
  );
}
