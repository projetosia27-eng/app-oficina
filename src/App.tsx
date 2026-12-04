import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Car,
  Check,
  ClipboardList,
  Database,
  Eye,
  LogOut,
  Plus,
  RotateCcw,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ClientsVehiclesView } from './components/ClientsVehiclesView';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardPanelView } from './components/DashboardPanelView';
import { HelpView } from './components/HelpView';
import { HomeQuotesView } from './components/HomeQuotesView';
import { NotificationsView } from './components/NotificationsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrcamentoEditor } from './components/OrcamentoEditor';
import { PartsCatalogView } from './components/PartsCatalogView';
import { PublicQuoteApprovalView } from './components/PublicQuoteApprovalView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SqlSetupModal } from './components/SqlSetupModal';
import { TutorialModal } from './components/TutorialModal';
import { WorkshopBoardView } from './components/WorkshopBoardView';
import { WorkshopProfileView } from './components/WorkshopProfileView';
import { formatBRL } from './lib/formatters';
import { triggerNewNotificationFeedback } from './lib/notifications';
import { formatSupabaseError, isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  AppTab,
  Cliente,
  DefeitoPersonalizado,
  Fornecedor,
  Notificacao,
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
  const [inicioSubTab, setInicioSubTab] = useState<'painel' | 'quadro' | 'orcamentos'>('painel');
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

  // Notificações em tempo real
  const [notifications, setNotifications] = useState<Notificacao[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [unreadTotalCount, setUnreadTotalCount] = useState(0);
  const [unreadQuoteIds, setUnreadQuoteIds] = useState<Set<string>>(() => new Set());
  const [realtimeToast, setRealtimeToast] = useState<Notificacao | null>(null);
  const [undoDeleteTarget, setUndoDeleteTarget] = useState<Notificacao | null>(null);

  const realtimeToastTimerRef = useRef<number | null>(null);
  const pendingDeletesRef = useRef<Map<string, number>>(new Map());
  const prevTabBeforeNotifRef = useRef<AppTab>('inicio');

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

  const loadNotifications = useCallback(async () => {
    if (!supabase || !session?.user) return;
    setNotificationsLoading(true);
    try {
      const uid = session.user.id;
      const [listRes, unreadRes] = await Promise.all([
        supabase
          .from('notificacoes')
          .select('*')
          .eq('user_id', uid)
          .order('criado_em', { ascending: false })
          .limit(50),
        supabase
          .from('notificacoes')
          .select('id, orcamento_id')
          .eq('user_id', uid)
          .eq('lida', false),
      ]);

      if (!listRes.error && Array.isArray(listRes.data)) {
        const pendingIds = pendingDeletesRef.current;
        const filtered = (listRes.data as Notificacao[]).filter(
          (n) => !pendingIds.has(n.id)
        );
        setNotifications(filtered);
      }

      if (!unreadRes.error && Array.isArray(unreadRes.data)) {
        const pendingIds = pendingDeletesRef.current;
        const activeUnread = unreadRes.data.filter((u) => !pendingIds.has(u.id));
        setUnreadTotalCount(activeUnread.length);
        const ids = new Set<string>();
        activeUnread.forEach((u) => {
          if (u.orcamento_id) ids.add(u.orcamento_id);
        });
        setUnreadQuoteIds(ids);
      }
    } finally {
      setNotificationsLoading(false);
    }
  }, [session?.user]);

  useEffect(() => {
    if (!publicQuoteToken && session?.user) {
      loadAllData();
      loadNotifications();
    }
  }, [publicQuoteToken, session?.user, loadAllData, loadNotifications]);

  // Assinatura Realtime + reconexão + atualização ao voltar ao primeiro plano / 60s
  useEffect(() => {
    if (publicQuoteToken || !supabase || !session?.user) return;
    const client = supabase;
    const uid = session.user.id;

    const channel = client
      .channel(`notificacoes-${uid}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notificacoes',
          filter: `user_id=eq.${uid}`,
        },
        (payload) => {
          const incoming = payload.new as Notificacao;
          if (!incoming || !incoming.id) return;

          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 50);
          });

          if (!incoming.lida) {
            setUnreadTotalCount((c) => c + 1);
            if (incoming.orcamento_id) {
              setUnreadQuoteIds((prev) => {
                const next = new Set(prev);
                next.add(incoming.orcamento_id!);
                return next;
              });
            }
          }

          setRealtimeToast(incoming);
          if (realtimeToastTimerRef.current) {
            window.clearTimeout(realtimeToastTimerRef.current);
          }
          realtimeToastTimerRef.current = window.setTimeout(() => {
            setRealtimeToast(null);
          }, 6000);

          triggerNewNotificationFeedback();

          if (incoming.tipo === 'aprovado' || incoming.tipo === 'recusado') {
            loadAllData();
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          loadNotifications();
        }
      });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadNotifications();
      }
    };
    const handleOnline = () => {
      loadNotifications();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadNotifications();
      }
    }, 60000);

    return () => {
      client.removeChannel(channel);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(intervalId);
      if (realtimeToastTimerRef.current) {
        window.clearTimeout(realtimeToastTimerRef.current);
      }
    };
  }, [publicQuoteToken, session?.user, loadNotifications, loadAllData]);

  // Se houver ?orcamento=TOKEN, abre a página pública sem login
  if (publicQuoteToken) {
    return (
      <>
        <PublicQuoteApprovalView token={publicQuoteToken} />
        <OfflineIndicator />
      </>
    );
  }

  const markQuoteNotificationsAsRead = async (orcamentoId: string) => {
    if (!supabase || !session?.user || !orcamentoId) return;
    const uid = session.user.id;

    let removedCount = 0;
    setNotifications((prev) =>
      prev.map((n) => {
        if (n.orcamento_id === orcamentoId && !n.lida) {
          removedCount += 1;
          return { ...n, lida: true };
        }
        return n;
      })
    );

    if (unreadQuoteIds.has(orcamentoId)) {
      setUnreadQuoteIds((prev) => {
        const next = new Set(prev);
        next.delete(orcamentoId);
        return next;
      });
      setUnreadTotalCount((c) => Math.max(0, c - Math.max(1, removedCount)));
    }

    await supabase
      .from('notificacoes')
      .update({ lida: true })
      .eq('user_id', uid)
      .eq('orcamento_id', orcamentoId)
      .eq('lida', false);

    loadNotifications();
  };

  const handleMarkSingleNotificationRead = async (notifId: string) => {
    if (!supabase || !session?.user) return;
    await supabase
      .from('notificacoes')
      .update({ lida: true })
      .eq('id', notifId)
      .eq('user_id', session.user.id);
    await loadNotifications();
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!supabase || !session?.user) return;
    const uid = session.user.id;
    setNotifications((prev) => prev.map((n) => ({ ...n, lida: true })));
    setUnreadTotalCount(0);
    setUnreadQuoteIds(new Set());

    await supabase
      .from('notificacoes')
      .update({ lida: true })
      .eq('user_id', uid)
      .eq('lida', false);
  };

  const handleDeleteNotificationWithUndo = (notif: Notificacao) => {
    if (!supabase || !session?.user) return;
    const uid = session.user.id;

    // Remove imediatamente da lista local e agenda exclusão real em 5 segundos (sem nunca chamar INSERT no desfazer)
    setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    if (!notif.lida) {
      setUnreadTotalCount((c) => Math.max(0, c - 1));
    }

    // Se já houver outra aguardando desfazer, efetiva a anterior imediatamente
    if (undoDeleteTarget && undoDeleteTarget.id !== notif.id) {
      const prevTimer = pendingDeletesRef.current.get(undoDeleteTarget.id);
      if (prevTimer) {
        window.clearTimeout(prevTimer);
        pendingDeletesRef.current.delete(undoDeleteTarget.id);
      }
      supabase
        .from('notificacoes')
        .delete()
        .eq('id', undoDeleteTarget.id)
        .eq('user_id', uid)
        .then(() => loadNotifications());
    }

    setUndoDeleteTarget(notif);

    const timerId = window.setTimeout(async () => {
      pendingDeletesRef.current.delete(notif.id);
      setUndoDeleteTarget((curr) => (curr?.id === notif.id ? null : curr));
      if (supabase) {
        await supabase
          .from('notificacoes')
          .delete()
          .eq('id', notif.id)
          .eq('user_id', uid);
      }
      loadNotifications();
    }, 5000);

    pendingDeletesRef.current.set(notif.id, timerId);
  };

  const handleUndoDeleteNotification = () => {
    if (!undoDeleteTarget) return;
    const target = undoDeleteTarget;
    const timerId = pendingDeletesRef.current.get(target.id);
    if (timerId) {
      window.clearTimeout(timerId);
      pendingDeletesRef.current.delete(target.id);
    }
    setUndoDeleteTarget(null);
    setNotifications((prev) => {
      if (prev.some((n) => n.id === target.id)) return prev;
      return [target, ...prev].sort(
        (a, b) => new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime()
      );
    });
    if (!target.lida) {
      setUnreadTotalCount((c) => c + 1);
      if (target.orcamento_id) {
        setUnreadQuoteIds((prev) => {
          const next = new Set(prev);
          next.add(target.orcamento_id!);
          return next;
        });
      }
    }
  };

  const handleConfirmSignOut = async () => {
    setLoggingOut(true);
    try {
      // Efetiva exclusões pendentes antes de sair
      pendingDeletesRef.current.forEach((timerId) => window.clearTimeout(timerId));
      pendingDeletesRef.current.clear();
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
      setNotifications([]);
      setUnreadTotalCount(0);
      setUnreadQuoteIds(new Set());
      setRealtimeToast(null);
      setUndoDeleteTarget(null);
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
    markQuoteNotificationsAsRead(orc.id);
  };

  const openQuoteById = async (orcamentoId: string) => {
    markQuoteNotificationsAsRead(orcamentoId);
    const found = orcamentos.find((o) => o.id === orcamentoId);
    if (found) {
      openExistingQuote(found);
      return;
    }
    if (!supabase || !session?.user) return;
    const { data } = await supabase
      .from('orcamentos')
      .select('*, clientes(*), veiculos(*), orcamento_itens(*)')
      .eq('id', orcamentoId)
      .eq('user_id', session.user.id)
      .maybeSingle();
    if (data) {
      openExistingQuote(data as Orcamento);
    }
  };

  const handleOpenNotification = async (notif: Notificacao) => {
    if (!notif.lida) {
      await handleMarkSingleNotificationRead(notif.id);
    }
    if (notif.orcamento_id) {
      await openQuoteById(notif.orcamento_id);
    }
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
    { id: 'inicio', label: 'Início', shortLabel: 'Início', icon: BarChart3 },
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

          {/* Zona 3: Sino de Notificações + Ação Principal + Botão Sair */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block md:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'notificacoes') {
                  prevTabBeforeNotifRef.current = activeTab;
                }
                setEditorOpen(false);
                setActiveTab('notificacoes');
                loadNotifications();
              }}
              aria-label={`Notificações${
                unreadTotalCount > 0 ? ` (${unreadTotalCount} não lidas)` : ''
              }`}
              className={`relative min-h-[38px] min-w-[38px] md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-xl border transition shrink-0 ${
                !editorOpen && activeTab === 'notificacoes'
                  ? 'border-orange-500 bg-orange-500/15 text-orange-400'
                  : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Bell className="h-4 w-4 md:h-5 md:w-5" />
              {unreadTotalCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-slate-950 font-mono-num text-[10px] font-extrabold flex items-center justify-center leading-none shadow">
                  {unreadTotalCount > 99 ? '99+' : unreadTotalCount}
                </span>
              )}
            </button>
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
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast em tempo real no topo por 6 segundos */}
      {realtimeToast && (
        <div className="fixed top-16 md:top-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md">
          <div className="rounded-2xl border border-orange-500/60 bg-[#181c23] shadow-2xl shadow-black/60 flex items-stretch overflow-hidden">
            <button
              type="button"
              onClick={() => {
                const target = realtimeToast;
                setRealtimeToast(null);
                handleOpenNotification(target);
              }}
              className="flex-1 min-w-0 p-3.5 text-left flex items-start gap-3 hover:bg-slate-800/40 transition"
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  realtimeToast.tipo === 'aprovado'
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : realtimeToast.tipo === 'recusado'
                    ? 'bg-red-500/15 text-red-400'
                    : 'bg-sky-500/15 text-sky-400'
                }`}
              >
                {realtimeToast.tipo === 'aprovado' ? (
                  <Check className="h-4 w-4" />
                ) : realtimeToast.tipo === 'recusado' ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">
                  {realtimeToast.titulo}
                </p>
                <p className="text-xs text-slate-300 line-clamp-2 mt-0.5">
                  {realtimeToast.mensagem}
                </p>
                {realtimeToast.valor !== null &&
                  realtimeToast.valor !== undefined &&
                  Number(realtimeToast.valor) > 0 && (
                    <p className="font-mono-num text-[11px] font-bold text-emerald-400 mt-0.5">
                      {formatBRL(realtimeToast.valor)}
                    </p>
                  )}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setRealtimeToast(null)}
              aria-label="Fechar aviso"
              className="px-3 text-slate-400 hover:text-white hover:bg-slate-800/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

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
          <div className="space-y-5">
            {/* Sub-navegação da aba Início: Painel (padrão) | Carros na Oficina | Orçamentos */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-800 bg-[#181c23] p-1.5">
              <button
                type="button"
                onClick={() => setInicioSubTab('painel')}
                className={`min-h-[44px] rounded-xl px-2 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                  inicioSubTab === 'painel'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>Painel</span>
              </button>
              <button
                type="button"
                onClick={() => setInicioSubTab('quadro')}
                className={`min-h-[44px] rounded-xl px-2 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                  inicioSubTab === 'quadro'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Car className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Carros na Oficina</span>
                <span className="sm:hidden">Na Oficina</span>
              </button>
              <button
                type="button"
                onClick={() => setInicioSubTab('orcamentos')}
                className={`min-h-[44px] rounded-xl px-2 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                  inicioSubTab === 'orcamentos'
                    ? 'bg-orange-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ClipboardList className="h-4 w-4 shrink-0" />
                <span>Orçamentos</span>
              </button>
            </div>

            {inicioSubTab === 'painel' ? (
              <DashboardPanelView
                userId={session.user.id}
                oficina={oficina}
                orcamentos={orcamentos}
                onOpenQuoteById={openQuoteById}
                onCreateNew={() => openNewQuote()}
              />
            ) : inicioSubTab === 'quadro' ? (
              <WorkshopBoardView
                userId={session.user.id}
                orcamentos={orcamentos}
                unreadQuoteIds={unreadQuoteIds}
                onOpenQuoteById={openQuoteById}
                onRefresh={loadAllData}
              />
            ) : (
              <HomeQuotesView
                userId={session.user.id}
                orcamentos={orcamentos}
                unreadQuoteIds={unreadQuoteIds}
                loading={dataLoading}
                onCreateNew={() => openNewQuote()}
                onOpenQuote={openExistingQuote}
                onDuplicateQuote={handleDuplicateQuote}
                onRefresh={loadAllData}
              />
            )}
          </div>
        ) : activeTab === 'notificacoes' ? (
          <NotificationsView
            notifications={notifications}
            loading={notificationsLoading}
            onBack={() =>
              setActiveTab(
                prevTabBeforeNotifRef.current !== 'notificacoes'
                  ? prevTabBeforeNotifRef.current
                  : 'inicio'
              )
            }
            onOpenNotification={handleOpenNotification}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onDeleteNotification={handleDeleteNotificationWithUndo}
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

      {/* Barra Desfazer exclusão de notificação (5 segundos) */}
      {undoDeleteTarget && (
        <div className="fixed bottom-18 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md">
          <div className="rounded-xl border border-slate-700 bg-[#181c23] px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm text-slate-200 truncate">
              Notificação excluída
            </span>
            <button
              type="button"
              onClick={handleUndoDeleteNotification}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 text-xs font-bold text-slate-950 hover:bg-orange-400 shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Desfazer</span>
            </button>
          </div>
        </div>
      )}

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
