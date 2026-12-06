import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileText,
  Gauge,
  History,
  Link2,
  Lock,
  Mail,
  MessageCircle,
  MessageSquareText,
  Package,
  PackageCheck,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  AREA_MAP,
  CAR_AREAS,
  getDefectDefaults,
  getStatusInfo,
  STATUS_OPTIONS,
} from '../data/checklistData';
import {
  buildApprovalLink,
  buildClientApprovalWhatsAppUrl,
  buildClientEmailMailtoUrl,
  buildClientQuoteWhatsAppUrl,
  buildStatusUpdateWhatsAppUrl,
  buildSupplierQuoteWhatsAppUrl,
  calcApprovedQuoteTotals,
  calcUrgencySubtotals,
  dateTimeLocalInputToIso,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatKm,
  formatPlacaDisplay,
  formatPrevisaoEntregaBR,
  formatShortDateBR,
  getTodayDateInput,
  getUrgencyInfo,
  groupItemsByDefect,
  isoToDateTimeLocalInput,
  normalizePlaca,
  UrgencyLevel,
} from '../lib/formatters';
import { uploadKmPhoto } from '../lib/kmStorage';
import { generateQuotePdfBlob, triggerBlobDownload } from '../lib/pdfGenerator';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type {
  AreaId,
  Cliente,
  DefeitoPersonalizado,
  Fornecedor,
  ItemTipo,
  Oficina,
  Orcamento,
  OrcamentoItem,
  OrcamentoStatus,
  OrcamentoStatusHist,
  PecaPedidoStatus,
  ServicoPadrao,
  Veiculo,
  VeiculoKmHist,
} from '../types';
import { BrDateInput } from './BrDateInput';
import { CarChecklistSvg } from './CarChecklistSvg';
import { ConfirmModal } from './ConfirmModal';
import { CurrencyInput } from './CurrencyInput';
import { DeliveryKmModal } from './DeliveryKmModal';
import { KmInput } from './KmInput';
import { KmPhotoPicker } from './KmPhotoPicker';
import { QuotePaymentsCard } from './QuotePaymentsCard';

interface OrcamentoEditorProps {
  userId: string;
  oficina: Oficina | null;
  clientes: Cliente[];
  veiculos: Veiculo[];
  fornecedores: Fornecedor[];
  servicosPadrao: ServicoPadrao[];
  defeitosPersonalizados: DefeitoPersonalizado[];
  initialOrcamento: Orcamento | null;
  preselectedClienteId?: string;
  preselectedVeiculoId?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDuplicateQuote: (orcamento: Orcamento) => Promise<void>;
}

const AREA_OBS_MARKER = '--- OBSERVAÇÕES DA INSPEÇÃO ---';

const RELATO_SUGGESTIONS = [
  'Barulho ao frear',
  'Luz de injeção acesa',
  'Carro não pega',
  'Vibração no volante',
  'Superaquecendo',
  'Fumaça no escapamento',
  'Ar-condicionado não gela',
  'Revisão',
] as const;

function parseObservacoes(raw: string): {
  generalObs: string;
  areaNotes: Record<string, string>;
} {
  if (!raw) return { generalObs: '', areaNotes: {} };
  const idx = raw.indexOf(AREA_OBS_MARKER);
  if (idx === -1) return { generalObs: raw.trim(), areaNotes: {} };

  const generalObs = raw.slice(0, idx).trim();
  const rest = raw.slice(idx + AREA_OBS_MARKER.length).trim();
  const areaNotes: Record<string, string> = {};

  rest.split('\n').forEach((line) => {
    const match = line.match(/^\[([a-z_]+)\]\s*(.+)$/);
    if (match) {
      areaNotes[match[1]] = match[2].trim();
    }
  });
  return { generalObs, areaNotes };
}

function serializeObservacoes(
  generalObs: string,
  areaNotes: Record<string, string>
): string {
  const noteLines = Object.entries(areaNotes)
    .filter(([, text]) => text.trim().length > 0)
    .map(([areaId, text]) => `[${areaId}] ${text.trim()}`);

  const cleanGeneral = generalObs.trim();
  if (noteLines.length === 0) return cleanGeneral;
  if (!cleanGeneral) return `${AREA_OBS_MARKER}\n${noteLines.join('\n')}`;
  return `${cleanGeneral}\n\n${AREA_OBS_MARKER}\n${noteLines.join('\n')}`;
}

export const OrcamentoEditor: React.FC<OrcamentoEditorProps> = ({
  userId,
  oficina,
  clientes,
  veiculos,
  fornecedores,
  servicosPadrao,
  defeitosPersonalizados,
  initialOrcamento,
  preselectedClienteId,
  preselectedVeiculoId,
  onClose,
  onSaved,
  onDuplicateQuote,
}) => {
  const parsed = useMemo(
    () => parseObservacoes(initialOrcamento?.observacoes || ''),
    [initialOrcamento]
  );

  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    initialOrcamento ? (initialOrcamento.status === 'rascunho' ? 2 : 4) : 1
  );
  const [orcamentoId, setOrcamentoId] = useState<string | null>(initialOrcamento?.id || null);
  const [orcamentoToken, setOrcamentoToken] = useState<string | null>(
    initialOrcamento?.token || null
  );
  const [aprovadoEm, setAprovadoEm] = useState<string | null>(
    initialOrcamento?.aprovado_em || null
  );

  // Passo 1: Cliente e Veículo
  const [clienteId, setClienteId] = useState(
    initialOrcamento?.cliente_id || preselectedClienteId || ''
  );
  const [veiculoId, setVeiculoId] = useState(
    initialOrcamento?.veiculo_id || preselectedVeiculoId || ''
  );
  const [clientSearch, setClientSearch] = useState('');
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [qcNome, setQcNome] = useState('');
  const [qcTel, setQcTel] = useState('');
  const [qcEmail, setQcEmail] = useState('');

  const [quickVehicleOpen, setQuickVehicleOpen] = useState(false);
  const [qvPlaca, setQvPlaca] = useState('');
  const [qvMarca, setQvMarca] = useState('');
  const [qvModelo, setQvModelo] = useState('');
  const [qvAno, setQvAno] = useState(String(new Date().getFullYear()));
  const [qvKm, setQvKm] = useState('');
  const [qvDataEntrada, setQvDataEntrada] = useState(getTodayDateInput);
  const [qvMecanico, setQvMecanico] = useState('');

  const [vDataEntrada, setVDataEntrada] = useState(
    () =>
      initialOrcamento?.veiculos?.data_entrada?.slice(0, 10) ||
      getTodayDateInput()
  );
  const [vMecanicoResponsavel, setVMecanicoResponsavel] = useState(
    () => initialOrcamento?.veiculos?.mecanico_responsavel || ''
  );

  // Passo 2 & 3: Itens & Notas
  const [items, setItems] = useState<OrcamentoItem[]>(
    initialOrcamento?.orcamento_itens || []
  );
  const [areaNotes, setAreaNotes] = useState<Record<string, string>>(parsed.areaNotes);
  const [activeArea, setActiveArea] = useState<AreaId | null>(null);

  // Adicionar defeito personalizado ou de uso único direto no checklist
  const [addingCustomMode, setAddingCustomMode] = useState<'none' | 'save' | 'once'>('none');
  const [newDefectName, setNewDefectName] = useState('');
  const [addingDefectBusy, setAddingDefectBusy] = useState(false);

  // Passo 4: Resumo, Status & Acompanhamento
  const [status, setStatus] = useState<OrcamentoStatus>(
    initialOrcamento?.status || 'rascunho'
  );
  const [selectedTrackingStatus, setSelectedTrackingStatus] = useState<OrcamentoStatus>(
    initialOrcamento?.status && initialOrcamento.status !== 'rascunho'
      ? initialOrcamento.status
      : 'em_manutencao'
  );
  const [previsaoEntregaIso, setPrevisaoEntregaIso] = useState<string | null>(
    initialOrcamento?.previsao_entrega || null
  );
  const [previsaoLocalInput, setPrevisaoLocalInput] = useState<string>(() =>
    isoToDateTimeLocalInput(initialOrcamento?.previsao_entrega)
  );
  const [mensagemCliente, setMensagemCliente] = useState('');
  const [statusHistory, setStatusHistory] = useState<OrcamentoStatusHist[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [desconto, setDesconto] = useState<number>(Number(initialOrcamento?.desconto) || 0);
  const [validadeDias, setValidadeDias] = useState(
    String(initialOrcamento?.validade_dias ?? 7)
  );
  const [generalObs, setGeneralObs] = useState(parsed.generalObs);
  const [relatoCliente, setRelatoCliente] = useState<string>(() =>
    (initialOrcamento?.relato_cliente || '').slice(0, 1000)
  );
  const lastSavedRelatoRef = useRef<string>(
    (initialOrcamento?.relato_cliente || '').trim().slice(0, 1000)
  );
  const [checklistRelatoOpen, setChecklistRelatoOpen] = useState<boolean>(() =>
    Boolean(initialOrcamento?.relato_cliente?.trim())
  );

  // Quilometragem e Garantia
  const [kmEntrada, setKmEntrada] = useState<number | null>(
    initialOrcamento?.km !== undefined && initialOrcamento?.km !== null
      ? Number(initialOrcamento.km)
      : null
  );
  const [kmSaida, setKmSaida] = useState<number | null>(
    initialOrcamento?.km_saida !== undefined && initialOrcamento?.km_saida !== null
      ? Number(initialOrcamento.km_saida)
      : null
  );
  const [garantiaDias, setGarantiaDias] = useState<number | null>(
    initialOrcamento?.garantia_dias !== undefined && initialOrcamento?.garantia_dias !== null
      ? Number(initialOrcamento.garantia_dias)
      : null
  );
  const [garantiaKm, setGarantiaKm] = useState<number | null>(
    initialOrcamento?.garantia_km !== undefined && initialOrcamento?.garantia_km !== null
      ? Number(initialOrcamento.garantia_km)
      : null
  );
  const [kmPhotoBlob, setKmPhotoBlob] = useState<Blob | null>(null);
  const [kmPhotoPreview, setKmPhotoPreview] = useState<string | null>(null);
  const [lastVehicleKmRecord, setLastVehicleKmRecord] = useState<VeiculoKmHist | null>(null);
  const [entryKmLoggedValue, setEntryKmLoggedValue] = useState<number | null>(null);
  const [confirmLowerEntryKm, setConfirmLowerEntryKm] = useState(false);

  // Modal de Km na entrega ao avançar para pronto_retirada / finalizado
  const [deliveryKmModalOpen, setDeliveryKmModalOpen] = useState(false);
  const [pendingStatusNotify, setPendingStatusNotify] = useState(false);

  // Modais de Itens & Cotação
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [mTipo, setMTipo] = useState<ItemTipo>('peca');
  const [mArea, setMArea] = useState<string>('geral');
  const [mDesc, setMDesc] = useState('');
  const [mQtd, setMQtd] = useState('1');
  const [mValor, setMValor] = useState<number>(0);

  const [stdPickerOpen, setStdPickerOpen] = useState(false);
  const [quoteSupplierItem, setQuoteSupplierItem] = useState<OrcamentoItem | null>(null);
  const [markOrderedOnWhatsApp, setMarkOrderedOnWhatsApp] = useState(false);
  const [customSupplierPhone, setCustomSupplierPhone] = useState('');
  const [deleteItemTarget, setDeleteItemTarget] = useState<OrcamentoItem | null>(null);

  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadStatusHistory = useCallback(
    async (idOverride?: string | null) => {
      const targetId = idOverride || orcamentoId;
      if (!supabase || !targetId) return;
      setHistoryLoading(true);
      try {
        const { data, error } = await supabase
          .from('orcamento_status_hist')
          .select('*')
          .eq('orcamento_id', targetId)
          .order('criado_em', { ascending: true });
        if (!error && Array.isArray(data)) {
          setStatusHistory(data as OrcamentoStatusHist[]);
        }
      } finally {
        setHistoryLoading(false);
      }
    },
    [orcamentoId]
  );

  useEffect(() => {
    if (orcamentoId) {
      loadStatusHistory(orcamentoId);
    }
  }, [orcamentoId, loadStatusHistory]);

  // Busca último km registrado do veículo e se este orçamento já possui registro de entrada
  useEffect(() => {
    let active = true;
    if (!supabase || !veiculoId) {
      setLastVehicleKmRecord(null);
      return;
    }

    supabase
      .from('veiculo_km_hist')
      .select('*')
      .eq('veiculo_id', veiculoId)
      .order('criado_em', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setLastVehicleKmRecord((data as VeiculoKmHist) || null);
      });

    if (orcamentoId) {
      supabase
        .from('veiculo_km_hist')
        .select('km')
        .eq('orcamento_id', orcamentoId)
        .eq('evento', 'entrada')
        .order('criado_em', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (active && data && typeof data.km === 'number') {
            setEntryKmLoggedValue(Number(data.km));
          }
        });
    }

    return () => {
      active = false;
    };
  }, [veiculoId, orcamentoId]);

  const selectedCliente = useMemo(
    () => clientes.find((c) => c.id === clienteId) || initialOrcamento?.clientes || null,
    [clientes, clienteId, initialOrcamento]
  );

  const selectedVeiculo = useMemo(
    () => veiculos.find((v) => v.id === veiculoId) || initialOrcamento?.veiculos || null,
    [veiculos, veiculoId, initialOrcamento]
  );

  const mechanicSuggestions = useMemo(() => {
    const set = new Set<string>();
    veiculos.forEach((v) => {
      const m = v.mecanico_responsavel?.trim();
      if (m) set.add(m);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [veiculos]);

  useEffect(() => {
    if (!veiculoId) return;
    const found = veiculos.find((v) => v.id === veiculoId) || initialOrcamento?.veiculos;
    if (found) {
      setVDataEntrada(found.data_entrada ? found.data_entrada.slice(0, 10) : getTodayDateInput());
      setVMecanicoResponsavel(found.mecanico_responsavel || '');
    }
  }, [veiculoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const clientVehicles = useMemo(
    () => veiculos.filter((v) => v.cliente_id === clienteId),
    [veiculos, clienteId]
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter((c) => {
      const cars = veiculos.filter((v) => v.cliente_id === c.id);
      const carMatch = cars.some(
        (v) =>
          v.placa.toLowerCase().includes(q) ||
          formatPlacaDisplay(v.placa).toLowerCase().includes(q) ||
          v.modelo.toLowerCase().includes(q)
      );
      return (
        c.nome.toLowerCase().includes(q) ||
        c.telefone.toLowerCase().includes(q) ||
        carMatch
      );
    });
  }, [clientes, veiculos, clientSearch]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const isRelatoEditable = status === 'rascunho' || status === 'enviado';

  const persistRelatoCliente = useCallback(
    async (rawText: string) => {
      if (!supabase || !orcamentoId || !isRelatoEditable) return;
      const clean = rawText.trim().slice(0, 1000);
      if (clean === lastSavedRelatoRef.current) return;
      try {
        const { error } = await supabase
          .from('orcamentos')
          .update({ relato_cliente: clean || null })
          .eq('id', orcamentoId)
          .eq('user_id', userId);
        if (error) throw error;
        lastSavedRelatoRef.current = clean;
      } catch (err) {
        setErrorMsg(formatSupabaseError(err));
      }
    },
    [orcamentoId, isRelatoEditable, userId]
  );

  useEffect(() => {
    if (!orcamentoId || !isRelatoEditable) return;
    const clean = relatoCliente.trim().slice(0, 1000);
    if (clean === lastSavedRelatoRef.current) return;
    const timer = window.setTimeout(() => {
      persistRelatoCliente(relatoCliente);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [orcamentoId, isRelatoEditable, relatoCliente, persistRelatoCliente]);

  const handleAppendRelatoChip = (phrase: string) => {
    if (!isRelatoEditable) return;
    setRelatoCliente((prev) => {
      const trimmed = prev.trimEnd();
      let next = '';
      if (!trimmed) {
        next = phrase;
      } else {
        const lastChar = trimmed.slice(-1);
        const sep = [',', ';', '.', '!', '?'].includes(lastChar) ? ' ' : ', ';
        next = `${trimmed}${sep}${phrase}`;
      }
      return next.slice(0, 1000);
    });
  };

  const previousRecordedKm = useMemo(() => {
    if (lastVehicleKmRecord && typeof lastVehicleKmRecord.km === 'number') {
      return Number(lastVehicleKmRecord.km);
    }
    if (selectedVeiculo && Number(selectedVeiculo.km) > 0) {
      return Number(selectedVeiculo.km);
    }
    return null;
  }, [lastVehicleKmRecord, selectedVeiculo]);

  const isEntryKmLowerThanHistory =
    kmEntrada !== null &&
    previousRecordedKm !== null &&
    previousRecordedKm > 0 &&
    kmEntrada < previousRecordedKm;

  // Garante que o orçamento existe no banco antes de salvar itens ou gerar link
  const ensureOrcamentoSaved = async (
    overrideStatus?: OrcamentoStatus
  ): Promise<{ id: string; token: string | null }> => {
    if (!supabase) throw new Error('Supabase não configurado.');
    if (!clienteId || !veiculoId) {
      throw new Error('Escolha um cliente e um veículo antes de continuar.');
    }

    const obsFinal = serializeObservacoes(generalObs, areaNotes);
    const nextStatus = overrideStatus || status;
    const cleanRelato = relatoCliente.trim().slice(0, 1000);
    const basePayload = {
      user_id: userId,
      cliente_id: clienteId,
      veiculo_id: veiculoId,
      status: nextStatus,
      desconto: Math.max(0, Number(desconto) || 0),
      validade_dias: Math.max(1, Number(validadeDias) || 7),
      observacoes: obsFinal,
      km: kmEntrada !== null ? kmEntrada : null,
      km_saida: kmSaida !== null ? kmSaida : null,
      garantia_dias: garantiaDias !== null && garantiaDias > 0 ? garantiaDias : null,
      garantia_km: garantiaKm !== null && garantiaKm > 0 ? garantiaKm : null,
    };

    let savedId = orcamentoId;
    let savedToken = orcamentoToken;

    if (orcamentoId) {
      const updatePayload = isRelatoEditable
        ? { ...basePayload, relato_cliente: cleanRelato || null }
        : basePayload;
      const { data, error } = await supabase
        .from('orcamentos')
        .update(updatePayload)
        .eq('id', orcamentoId)
        .eq('user_id', userId)
        .select('id, token, aprovado_em')
        .single();
      if (error) throw error;
      if (isRelatoEditable) {
        lastSavedRelatoRef.current = cleanRelato;
      }
      if (data?.token) {
        setOrcamentoToken(data.token);
        savedToken = data.token;
      }
      if (data?.aprovado_em) setAprovadoEm(data.aprovado_em);
    } else {
      const { data, error } = await supabase
        .from('orcamentos')
        .insert({
          ...basePayload,
          relato_cliente: cleanRelato || null,
        })
        .select('id, token, aprovado_em')
        .single();
      if (error) throw error;
      lastSavedRelatoRef.current = cleanRelato;
      savedId = data.id;
      savedToken = data.token || null;
      setOrcamentoId(data.id);
      setOrcamentoToken(savedToken);
      setAprovadoEm(data.aprovado_em || null);
    }

    // Registra histórico de quilometragem de forma imutável (apenas INSERT, nunca UPDATE/DELETE)
    if (savedId && veiculoId && kmEntrada !== null && kmEntrada >= 0) {
      const shouldInsertEntry = entryKmLoggedValue === null;
      const shouldInsertCorrection =
        entryKmLoggedValue !== null &&
        (entryKmLoggedValue !== kmEntrada || kmPhotoBlob !== null);

      if (shouldInsertEntry || shouldInsertCorrection) {
        let fotoPath: string | null = null;
        if (kmPhotoBlob) {
          fotoPath = await uploadKmPhoto({
            userId,
            veiculoId,
            blob: kmPhotoBlob,
          });
        }

        const { error: kmHistErr } = await supabase.from('veiculo_km_hist').insert({
          veiculo_id: veiculoId,
          orcamento_id: savedId,
          km: kmEntrada,
          evento: shouldInsertEntry ? 'entrada' : 'manual',
          foto_path: fotoPath,
          observacao: shouldInsertEntry
            ? null
            : `Correção do km na entrada (anterior: ${formatKm(entryKmLoggedValue)})`,
        });
        if (kmHistErr) throw kmHistErr;

        await supabase
          .from('veiculos')
          .update({ km: kmEntrada })
          .eq('id', veiculoId)
          .eq('user_id', userId);

        setEntryKmLoggedValue(kmEntrada);
        setKmPhotoBlob(null);
        setKmPhotoPreview(null);
      }
    }

    // Atualiza data de entrada e mecânico responsável no cadastro do veículo
    if (veiculoId) {
      const currentEntry = selectedVeiculo?.data_entrada?.slice(0, 10) || '';
      const currentMec = selectedVeiculo?.mecanico_responsavel || '';
      const nextEntry = vDataEntrada || '';
      const nextMec = vMecanicoResponsavel.trim();
      if (nextEntry !== currentEntry || nextMec !== currentMec) {
        const { error: vehErr } = await supabase
          .from('veiculos')
          .update({
            data_entrada: nextEntry || null,
            mecanico_responsavel: nextMec || null,
          })
          .eq('id', veiculoId)
          .eq('user_id', userId);
        if (vehErr) throw vehErr;
      }
    }

    if (!orcamentoId) {
      await onSaved();
    }

    return { id: savedId!, token: savedToken };
  };

  const handleQuickCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !qcNome.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('clientes')
        .insert({
          user_id: userId,
          nome: qcNome.trim(),
          telefone: qcTel.trim(),
          email: qcEmail.trim(),
        })
        .select()
        .single();
      if (error) throw error;
      await onSaved();
      setClienteId(data.id);
      setVeiculoId('');
      setQuickClientOpen(false);
      setQuickVehicleOpen(true);
      setQcNome('');
      setQcTel('');
      setQcEmail('');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !clienteId) return;
    const cleanPlaca = normalizePlaca(qvPlaca);
    if (cleanPlaca.length < 7 || !qvModelo.trim()) {
      setErrorMsg('Informe a placa (7 caracteres) e o modelo do veículo.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('veiculos')
        .insert({
          user_id: userId,
          cliente_id: clienteId,
          placa: cleanPlaca,
          marca: qvMarca.trim(),
          modelo: qvModelo.trim(),
          ano: Number(qvAno) || new Date().getFullYear(),
          km: Number(qvKm) || 0,
          data_entrada: qvDataEntrada || null,
          mecanico_responsavel: qvMecanico.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;
      await onSaved();
      setVeiculoId(data.id);
      setVDataEntrada(data.data_entrada ? String(data.data_entrada).slice(0, 10) : getTodayDateInput());
      setVMecanicoResponsavel(data.mecanico_responsavel || '');
      setQuickVehicleOpen(false);
      setQvPlaca('');
      setQvMarca('');
      setQvModelo('');
      setQvKm('');
      setQvDataEntrada(getTodayDateInput());
      setQvMecanico('');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStepChange = async (targetStep: 1 | 2 | 3 | 4) => {
    setErrorMsg(null);
    if (targetStep > 1) {
      if (!clienteId || !veiculoId) {
        setErrorMsg('Selecione ou cadastre o cliente e o veículo primeiro.');
        return;
      }
      if (step === 1 && isEntryKmLowerThanHistory && !confirmLowerEntryKm) {
        setConfirmLowerEntryKm(true);
        return;
      }
      setSaving(true);
      try {
        await ensureOrcamentoSaved();
        if (targetStep === 2 && relatoCliente.trim()) {
          setChecklistRelatoOpen(true);
        }
        setStep(targetStep);
      } catch (err) {
        setErrorMsg(formatSupabaseError(err));
      } finally {
        setSaving(false);
      }
    } else {
      setStep(1);
    }
  };

  // Contagem de defeitos marcados por área
  const defectsByArea = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    items.forEach((it) => {
      if (it.area_do_carro && it.defeito) {
        if (!map[it.area_do_carro]) map[it.area_do_carro] = new Set();
        map[it.area_do_carro].add(it.defeito);
      }
    });
    return map;
  }, [items]);

  const selectedCounts = useMemo(() => {
    const res: Record<string, number> = {};
    Object.entries(defectsByArea).forEach(([areaId, set]) => {
      res[areaId] = set.size;
    });
    return res;
  }, [defectsByArea]);

  // Marca / desmarca defeito no checklist visual
  const handleToggleDefect = async (areaId: AreaId, defeito: string) => {
    if (!supabase) return;
    setErrorMsg(null);
    const alreadyChecked = defectsByArea[areaId]?.has(defeito) || false;

    try {
      const { id } = await ensureOrcamentoSaved();

      if (alreadyChecked) {
        const toRemove = items.filter(
          (it) => it.area_do_carro === areaId && it.defeito === defeito
        );
        const ids = toRemove.map((i) => i.id);
        if (ids.length > 0) {
          const { error } = await supabase.from('orcamento_itens').delete().in('id', ids);
          if (error) throw error;
          setItems((prev) => prev.filter((it) => !ids.includes(it.id)));
        }
      } else {
        const defaults = getDefectDefaults(defeito, selectedVeiculo);
        const newRows = [
          {
            orcamento_id: id,
            area_do_carro: areaId,
            defeito,
            descricao: defaults.peca,
            tipo: 'peca' as ItemTipo,
            quantidade: 1,
            valor_unitario: 0,
          },
          {
            orcamento_id: id,
            area_do_carro: areaId,
            defeito,
            descricao: defaults.maoDeObra,
            tipo: 'mao_de_obra' as ItemTipo,
            quantidade: 1,
            valor_unitario: 0,
          },
        ];
        const { data, error } = await supabase
          .from('orcamento_itens')
          .insert(newRows)
          .select();
        if (error) throw error;
        setItems((prev) => [...prev, ...(data as OrcamentoItem[])]);
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const handleUpdateDefectUrgency = async (
    areaId: string,
    defeito: string,
    urgencia: UrgencyLevel
  ) => {
    if (!supabase) return;
    setErrorMsg(null);
    try {
      setItems((prev) =>
        prev.map((it) =>
          it.area_do_carro === areaId && it.defeito === defeito
            ? { ...it, urgencia }
            : it
        )
      );

      if (orcamentoId) {
        const { error } = await supabase
          .from('orcamento_itens')
          .update({ urgencia })
          .eq('orcamento_id', orcamentoId)
          .eq('area_do_carro', areaId)
          .eq('defeito', defeito);
        if (error) throw error;
      }
      showToast('Urgência atualizada!');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const handleAddItemToDefect = async (
    areaId: string,
    defeito: string,
    tipo: ItemTipo
  ) => {
    if (!supabase) return;
    setErrorMsg(null);
    try {
      const { id } = await ensureOrcamentoSaved();
      const defaults = getDefectDefaults(defeito, selectedVeiculo);
      const { data, error } = await supabase
        .from('orcamento_itens')
        .insert({
          orcamento_id: id,
          area_do_carro: areaId,
          defeito,
          descricao: tipo === 'peca' ? defaults.peca : defaults.maoDeObra,
          tipo,
          quantidade: 1,
          valor_unitario: 0,
        })
        .select()
        .single();
      if (error) throw error;
      setItems((prev) => [...prev, data as OrcamentoItem]);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  // Adiciona defeito personalizado (salvo para próximos orçamentos) OU avulso de uso único
  const handleCreateCustomOrOneOffDefect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !activeArea || !newDefectName.trim()) return;
    const cleanName = newDefectName.trim();

    setAddingDefectBusy(true);
    setErrorMsg(null);
    try {
      if (addingCustomMode === 'save') {
        const { error } = await supabase.from('defeitos_personalizados').insert({
          user_id: userId,
          area: activeArea,
          nome: cleanName,
        });
        if (error) throw error;
        await onSaved();
      }

      if (!defectsByArea[activeArea]?.has(cleanName)) {
        await handleToggleDefect(activeArea, cleanName);
      }

      setNewDefectName('');
      setAddingCustomMode('none');
      showToast(
        addingCustomMode === 'save'
          ? 'Defeito salvo na sua lista e marcado!'
          : 'Defeito avulso adicionado a este orçamento!'
      );
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setAddingDefectBusy(false);
    }
  };

  const handleSaveAreaNote = async () => {
    try {
      await ensureOrcamentoSaved();
      setActiveArea(null);
      setAddingCustomMode('none');
      setNewDefectName('');
      showToast('Checklist da área salvo.');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const updateItemLocal = (id: string, patch: Partial<OrcamentoItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const persistItemPatch = async (id: string, patch: Partial<OrcamentoItem>) => {
    if (!supabase) return;
    try {
      const { error } = await supabase.from('orcamento_itens').update(patch).eq('id', id);
      if (error) throw error;
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const handleUpdatePartOrderStatus = async (
    item: OrcamentoItem,
    nextStatus: PecaPedidoStatus
  ) => {
    if (!supabase) return;
    setErrorMsg(null);
    const nowIso = new Date().toISOString();
    const patch: Partial<OrcamentoItem> = {
      peca_status: nextStatus,
    };
    if (nextStatus === 'pedida') {
      patch.peca_pedida_em = nowIso;
      patch.peca_chegou_em = null;
    } else if (nextStatus === 'chegou') {
      patch.peca_chegou_em = nowIso;
    } else if (nextStatus === 'nao_pedida') {
      patch.peca_pedida_em = null;
      patch.peca_chegou_em = null;
    }

    updateItemLocal(item.id, patch);
    try {
      const { error } = await supabase.from('orcamento_itens').update(patch).eq('id', item.id);
      if (error) throw error;
      await onSaved();
      if (nextStatus === 'pedida') {
        showToast(`Peça "${item.descricao}" marcada como pedida!`);
      } else if (nextStatus === 'chegou') {
        const placaTxt = selectedVeiculo ? formatPlacaDisplay(selectedVeiculo.placa) : 'este carro';
        showToast(`Peça chegou! Identificada para ${placaTxt}.`);
      } else if (nextStatus === 'entregue') {
        showToast('Peça confirmada no carro!');
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const handleAddManualItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !mDesc.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const { id } = await ensureOrcamentoSaved();
      const { data, error } = await supabase
        .from('orcamento_itens')
        .insert({
          orcamento_id: id,
          area_do_carro: mArea,
          defeito: '',
          descricao: mDesc.trim(),
          tipo: mTipo,
          quantidade: Math.max(0.1, Number(mQtd.replace(',', '.')) || 1),
          valor_unitario: Math.max(0, Number(mValor) || 0),
        })
        .select()
        .single();
      if (error) throw error;
      setItems((prev) => [...prev, data as OrcamentoItem]);
      setManualModalOpen(false);
      setMDesc('');
      setMQtd('1');
      setMValor(0);
      showToast('Item adicionado ao orçamento.');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddStandardService = async (srv: ServicoPadrao) => {
    if (!supabase) return;
    setErrorMsg(null);
    try {
      const { id } = await ensureOrcamentoSaved();
      const { data, error } = await supabase
        .from('orcamento_itens')
        .insert({
          orcamento_id: id,
          area_do_carro: 'geral',
          defeito: 'Serviço padrão',
          descricao: srv.nome,
          tipo: 'mao_de_obra',
          quantidade: 1,
          valor_unitario: srv.valor,
        })
        .select()
        .single();
      if (error) throw error;
      setItems((prev) => [...prev, data as OrcamentoItem]);
      setStdPickerOpen(false);
      showToast(`"${srv.nome}" adicionado!`);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const handleDeleteItem = async () => {
    if (!supabase || !deleteItemTarget) return;
    try {
      const { error } = await supabase
        .from('orcamento_itens')
        .delete()
        .eq('id', deleteItemTarget.id);
      if (error) throw error;
      setItems((prev) => prev.filter((it) => it.id !== deleteItemTarget.id));
      setDeleteItemTarget(null);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
      setDeleteItemTarget(null);
    }
  };

  const handleSaveSummary = async (nextStatus?: OrcamentoStatus): Promise<string | null> => {
    if (!supabase) return orcamentoToken;
    setSaving(true);
    setErrorMsg(null);
    try {
      const st = nextStatus || status;
      if (nextStatus) setStatus(nextStatus);
      const { id, token } = await ensureOrcamentoSaved(st);
      const cleanRelato = relatoCliente.trim().slice(0, 1000);
      const updateSummaryPayload: Record<string, unknown> = {
        status: st,
        desconto: Math.max(0, Number(desconto) || 0),
        validade_dias: Math.max(1, Number(validadeDias) || 7),
        observacoes: serializeObservacoes(generalObs, areaNotes),
        km: kmEntrada !== null ? kmEntrada : null,
        km_saida: kmSaida !== null ? kmSaida : null,
        garantia_dias: garantiaDias !== null && garantiaDias > 0 ? garantiaDias : null,
        garantia_km: garantiaKm !== null && garantiaKm > 0 ? garantiaKm : null,
      };
      if (isRelatoEditable) {
        updateSummaryPayload.relato_cliente = cleanRelato || null;
      }
      const { error } = await supabase
        .from('orcamentos')
        .update(updateSummaryPayload)
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw error;
      if (isRelatoEditable) {
        lastSavedRelatoRef.current = cleanRelato;
      }
      await onSaved();
      if (!nextStatus) showToast('Orçamento salvo com sucesso!');
      return token;
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
      return orcamentoToken;
    } finally {
      setSaving(false);
    }
  };

  // Promove status de rascunho para enviado chamando atualizar_status (para registrar no histórico)
  const promoteToEnviadoIfDraft = async (): Promise<string | null> => {
    if (!supabase) return orcamentoToken;
    const { id, token } = await ensureOrcamentoSaved();
    if (status === 'rascunho') {
      const previsaoIso = dateTimeLocalInputToIso(previsaoLocalInput) || previsaoEntregaIso;
      const { error } = await supabase.rpc('atualizar_status', {
        p_orcamento: id,
        p_status: 'enviado',
        p_mensagem: null,
        p_previsao: previsaoIso,
      });
      if (error) throw error;
      setStatus('enviado');
      setSelectedTrackingStatus('em_manutencao');
      await loadStatusHistory(id);
      await onSaved();
    }
    return token;
  };

  const executeTrackingStatusUpdate = async (notifyClient: boolean) => {
    if (!supabase) return;
    setUpdatingStatus(true);
    setErrorMsg(null);
    try {
      const { id, token } = await ensureOrcamentoSaved();
      const previsaoIso = dateTimeLocalInputToIso(previsaoLocalInput);
      const cleanMsg = mensagemCliente.trim().slice(0, 300);

      const { error } = await supabase.rpc('atualizar_status', {
        p_orcamento: id,
        p_status: selectedTrackingStatus,
        p_mensagem: cleanMsg || null,
        p_previsao: previsaoIso,
      });
      if (error) throw error;

      setStatus(selectedTrackingStatus);
      setPrevisaoEntregaIso(previsaoIso);
      setMensagemCliente('');
      await loadStatusHistory(id);
      await onSaved();

      if (notifyClient) {
        if (selectedCliente?.telefone) {
          const statusLabel = getStatusInfo(selectedTrackingStatus).label;
          const waUrl = buildStatusUpdateWhatsAppUrl({
            cliente: selectedCliente,
            veiculo: selectedVeiculo,
            oficina,
            statusLabel,
            previsaoIso,
            mensagem: cleanMsg || null,
            token,
          });
          const link = document.createElement('a');
          link.href = waUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          showToast('Status atualizado e WhatsApp aberto!');
        } else {
          showToast('Status atualizado! Cadastre o telefone do cliente para avisar no WhatsApp.');
        }
      } else {
        showToast('Acompanhamento atualizado!');
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleUpdateTrackingStatus = async (notifyClient: boolean) => {
    if (!supabase) return;
    const needsDeliveryKm =
      (selectedTrackingStatus === 'pronto_retirada' ||
        selectedTrackingStatus === 'finalizado') &&
      (kmSaida === null || kmSaida === undefined);

    if (needsDeliveryKm) {
      setUpdatingStatus(true);
      setErrorMsg(null);
      try {
        await ensureOrcamentoSaved();
        setPendingStatusNotify(notifyClient);
        setDeliveryKmModalOpen(true);
      } catch (err) {
        setErrorMsg(formatSupabaseError(err));
      } finally {
        setUpdatingStatus(false);
      }
      return;
    }

    await executeTrackingStatusUpdate(notifyClient);
  };

  const handleCopyApprovalLink = async () => {
    setErrorMsg(null);
    try {
      const token = await promoteToEnviadoIfDraft();
      const link = buildApprovalLink(token);
      if (!link) {
        setErrorMsg('Salve o orçamento para gerar o link de aprovação.');
        return;
      }
      await navigator.clipboard.writeText(link);
      showToast('Link de aprovação copiado! Status atualizado para Orçamento enviado.');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const handleSendApprovalWhatsApp = async () => {
    if (!selectedCliente?.telefone) {
      setErrorMsg('Cadastre o telefone do cliente para enviar pelo WhatsApp.');
      return;
    }
    setErrorMsg(null);
    try {
      const token = await promoteToEnviadoIfDraft();
      const snapshot = buildCurrentOrcamentoSnapshot(token);
      const url = buildClientApprovalWhatsAppUrl({
        cliente: selectedCliente,
        veiculo: selectedVeiculo,
        oficina,
        orcamento: snapshot,
        items,
      });
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('WhatsApp aberto com o link de aprovação!');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    }
  };

  const buildCurrentOrcamentoSnapshot = (tokenOverride?: string | null): Orcamento => ({
    id: orcamentoId || 'novo',
    user_id: userId,
    cliente_id: clienteId,
    veiculo_id: veiculoId,
    status,
    desconto: Math.max(0, Number(desconto) || 0),
    validade_dias: Math.max(1, Number(validadeDias) || 7),
    observacoes: serializeObservacoes(generalObs, areaNotes),
    criado_em: initialOrcamento?.criado_em || new Date().toISOString(),
    token: tokenOverride ?? orcamentoToken,
    aprovado_em: aprovadoEm,
    previsao_entrega: dateTimeLocalInputToIso(previsaoLocalInput) || previsaoEntregaIso || null,
    km: kmEntrada,
    km_saida: kmSaida,
    garantia_dias: garantiaDias,
    garantia_km: garantiaKm,
    relato_cliente: relatoCliente.trim().slice(0, 1000) || null,
  });

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    setErrorMsg(null);
    try {
      const token = await handleSaveSummary();
      const { blob, fileName } = await generateQuotePdfBlob({
        oficina,
        cliente: selectedCliente,
        veiculo: selectedVeiculo,
        orcamento: buildCurrentOrcamentoSnapshot(token),
        items,
      });
      triggerBlobDownload(blob, fileName);
      showToast(`PDF "${fileName}" gerado e baixado!`);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleSharePdfNative = async () => {
    setPdfBusy(true);
    setErrorMsg(null);
    try {
      const token = await handleSaveSummary();
      const { blob, fileName } = await generateQuotePdfBlob({
        oficina,
        cliente: selectedCliente,
        veiculo: selectedVeiculo,
        orcamento: buildCurrentOrcamentoSnapshot(token),
        items,
      });
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Orçamento ${formatPlacaDisplay(selectedVeiculo?.placa)}`,
          text: `Orçamento da ${oficina?.nome || 'OficinaPro'}`,
          files: [file],
        });
      } else {
        triggerBlobDownload(blob, fileName);
        showToast('PDF baixado no aparelho.');
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(formatSupabaseError(err));
      }
    } finally {
      setPdfBusy(false);
    }
  };

  const handleEmailSend = async () => {
    setPdfBusy(true);
    setErrorMsg(null);
    try {
      const token = await promoteToEnviadoIfDraft();
      const snapshot = buildCurrentOrcamentoSnapshot(token);
      const { blob, fileName } = await generateQuotePdfBlob({
        oficina,
        cliente: selectedCliente,
        veiculo: selectedVeiculo,
        orcamento: snapshot,
        items,
      });
      triggerBlobDownload(blob, fileName);
      showToast('PDF baixado! Anexe o arquivo no e-mail que está abrindo.');

      const mailUrl = buildClientEmailMailtoUrl({
        cliente: selectedCliente,
        veiculo: selectedVeiculo,
        oficina,
        orcamento: snapshot,
        items,
      });
      const link = document.createElement('a');
      link.href = mailUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDuplicateCurrent = async () => {
    if (!orcamentoId) return;
    setDuplicating(true);
    setErrorMsg(null);
    try {
      await handleSaveSummary();
      await onDuplicateQuote({
        ...buildCurrentOrcamentoSnapshot(),
        clientes: selectedCliente,
        veiculos: selectedVeiculo,
        orcamento_itens: items,
      });
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setDuplicating(false);
    }
  };

  const approvedSummary = useMemo(
    () => calcApprovedQuoteTotals(items, desconto),
    [items, desconto]
  );
  const totals = approvedSummary.allTotals;
  const urgencySubs = useMemo(() => calcUrgencySubtotals(items), [items]);

  const handleDownloadOrderOfServicePdf = async () => {
    setPdfBusy(true);
    setErrorMsg(null);
    try {
      const token = await handleSaveSummary();
      const { blob, fileName } = await generateQuotePdfBlob({
        oficina,
        cliente: selectedCliente,
        veiculo: selectedVeiculo,
        orcamento: buildCurrentOrcamentoSnapshot(token),
        items,
        onlyApproved: true,
      });
      triggerBlobDownload(blob, fileName.replace('orcamento-', 'ordem-servico-'));
      showToast('Ordem de Serviço (PDF) gerada e baixada!');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setPdfBusy(false);
    }
  };

  const clientWhatsAppUrl = useMemo(() => {
    if (!selectedCliente?.telefone) return null;
    return buildClientQuoteWhatsAppUrl({
      cliente: selectedCliente,
      veiculo: selectedVeiculo,
      oficina,
      orcamento: buildCurrentOrcamentoSnapshot(),
      items,
    });
  }, [
    selectedCliente,
    selectedVeiculo,
    oficina,
    status,
    desconto,
    validadeDias,
    generalObs,
    areaNotes,
    items,
    orcamentoToken,
  ]);

  const activeAreaDef = activeArea ? AREA_MAP[activeArea] : null;

  // Lista combinada de defeitos para a área ativa (padrão + personalizados + avulsos já marcados)
  const activeAreaDefectList = useMemo(() => {
    if (!activeAreaDef) return [];
    const customNames = defeitosPersonalizados
      .filter((d) => d.area === activeAreaDef.id)
      .map((d) => d.nome);
    const alreadyChecked = Array.from(defectsByArea[activeAreaDef.id] || []);
    const merged = new Set<string>([
      ...activeAreaDef.defeitosComuns,
      ...customNames,
      ...alreadyChecked,
    ]);
    return Array.from(merged);
  }, [activeAreaDef, defeitosPersonalizados, defectsByArea]);

  const customNameSet = useMemo(() => {
    if (!activeAreaDef) return new Set<string>();
    return new Set(
      defeitosPersonalizados.filter((d) => d.area === activeAreaDef.id).map((d) => d.nome)
    );
  }, [activeAreaDef, defeitosPersonalizados]);

  const approvalLinkPreview = buildApprovalLink(orcamentoToken);

  return (
    <div className="space-y-5 pb-8">
      {/* Barra Superior do Editor */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[46px] inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-[#181c23] px-4 text-sm font-semibold text-slate-200 hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4 text-orange-400" />
          <span>Voltar</span>
        </button>

        <div className="flex items-center gap-3 min-w-0">
          {orcamentoId && (
            <button
              type="button"
              disabled={duplicating}
              onClick={handleDuplicateCurrent}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#181c23] px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5 text-orange-400" />
              <span className="hidden sm:inline">
                {duplicating ? 'Duplicando...' : 'Duplicar orçamento'}
              </span>
              <span className="sm:hidden">Duplicar</span>
            </button>
          )}

          <div className="min-w-0 text-right">
            <p className="text-sm font-bold text-white truncate">
              {selectedVeiculo
                ? `${formatPlacaDisplay(selectedVeiculo.placa)} · ${selectedVeiculo.modelo}`
                : 'Novo Orçamento'}
            </p>
            {approvedSummary.hasDecisions ? (
              <p className="font-mono-num text-xs font-bold text-emerald-400">
                Aprovado: {formatBRL(approvedSummary.approvedTotals.total)}
                {approvedSummary.isPartial && (
                  <span className="text-slate-500 line-through ml-1.5 font-normal">
                    {formatBRL(totals.total)}
                  </span>
                )}
              </p>
            ) : (
              <p className="font-mono-num text-xs font-bold text-orange-400">
                Total: {formatBRL(totals.total)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Passos do Fluxo */}
      <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-slate-800 bg-[#181c23] p-1.5">
        {[
          { num: 1 as const, label: '1. Carro' },
          { num: 2 as const, label: '2. Checklist' },
          { num: 3 as const, label: '3. Itens' },
          { num: 4 as const, label: '4. Status/PDF' },
        ].map((s) => (
          <button
            key={s.num}
            type="button"
            disabled={saving}
            onClick={() => handleStepChange(s.num)}
            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap px-1 ${
              step === s.num
                ? 'bg-orange-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {toastMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-sm font-semibold text-emerald-200">
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* PASSO 1: CLIENTE E VEÍCULO */}
      {step === 1 && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-white">Escolha o Cliente</h3>
              <button
                type="button"
                onClick={() => setQuickClientOpen((v) => !v)}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-orange-400 hover:bg-slate-700"
              >
                <Plus className="h-4 w-4" />
                <span>Novo Cliente</span>
              </button>
            </div>

            {quickClientOpen && (
              <form
                onSubmit={handleQuickCreateClient}
                className="rounded-xl border border-orange-500/40 bg-[#0f1115] p-4 space-y-3"
              >
                <p className="text-xs font-bold text-orange-400">Cadastro rápido de cliente</p>
                <input
                  type="text"
                  required
                  value={qcNome}
                  onChange={(e) => setQcNome(e.target.value)}
                  placeholder="Nome do cliente *"
                  className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="tel"
                    value={qcTel}
                    onChange={(e) => setQcTel(e.target.value)}
                    placeholder="WhatsApp / Telefone"
                    className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                  />
                  <input
                    type="email"
                    value={qcEmail}
                    onChange={(e) => setQcEmail(e.target.value)}
                    placeholder="E-mail (opcional)"
                    className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickClientOpen(false)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 min-h-[44px] rounded-xl bg-orange-500 text-sm font-bold text-slate-950"
                  >
                    Salvar Cliente
                  </button>
                </div>
              </form>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="search"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Filtrar cliente por nome, telefone ou placa..."
                className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {filteredClients.map((c) => {
                const selected = c.id === clienteId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setClienteId(c.id);
                      const cars = veiculos.filter((v) => v.cliente_id === c.id);
                      setVeiculoId(cars[0]?.id || '');
                    }}
                    className={`min-h-[58px] rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-orange-500 bg-orange-500/15'
                        : 'border-slate-800 bg-[#0f1115] hover:border-slate-700'
                    }`}
                  >
                    <p className="text-sm font-bold text-white truncate">{c.nome}</p>
                    <p className="text-xs text-slate-400 font-mono-num truncate">
                      {c.telefone || 'Sem telefone'}
                    </p>
                  </button>
                );
              })}
              {filteredClients.length === 0 && (
                <p className="text-sm text-slate-400 col-span-full py-3 text-center">
                  Nenhum cliente encontrado. Toque em "+ Novo Cliente".
                </p>
              )}
            </div>
          </div>

          {clienteId && (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-white">Escolha o Veículo</h3>
                <button
                  type="button"
                  onClick={() => setQuickVehicleOpen((v) => !v)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 text-xs font-bold text-orange-400 hover:bg-slate-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Novo Veículo</span>
                </button>
              </div>

              {quickVehicleOpen && (
                <form
                  onSubmit={handleQuickCreateVehicle}
                  className="rounded-xl border border-orange-500/40 bg-[#0f1115] p-4 space-y-3"
                >
                  <p className="text-xs font-bold text-orange-400">Cadastro rápido de veículo</p>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      maxLength={8}
                      value={qvPlaca}
                      onChange={(e) => setQvPlaca(normalizePlaca(e.target.value))}
                      placeholder="Placa (ABC1D23) *"
                      className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base font-mono-num uppercase text-orange-300 focus:border-orange-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={qvMarca}
                      onChange={(e) => setQvMarca(e.target.value)}
                      placeholder="Marca (ex.: Fiat)"
                      className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={qvModelo}
                    onChange={(e) => setQvModelo(e.target.value)}
                    placeholder="Modelo (ex.: Argo 1.3) *"
                    className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      value={qvAno}
                      onChange={(e) => setQvAno(e.target.value)}
                      placeholder="Ano"
                      className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      value={qvKm}
                      onChange={(e) => setQvKm(e.target.value)}
                      placeholder="KM atual (opcional)"
                      className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Data de entrada na oficina
                      </label>
                      <BrDateInput
                        value={qvDataEntrada}
                        onChange={setQvDataEntrada}
                        className="min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] text-sm text-white focus-within:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Mecânico responsável
                      </label>
                      <input
                        type="text"
                        list="editor-mecanicos-list"
                        value={qvMecanico}
                        onChange={(e) => setQvMecanico(e.target.value)}
                        placeholder="Ex.: Carlos"
                        className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setQuickVehicleOpen(false)}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 min-h-[44px] rounded-xl bg-orange-500 text-sm font-bold text-slate-950"
                    >
                      Salvar Veículo
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {clientVehicles.map((v) => {
                  const selected = v.id === veiculoId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVeiculoId(v.id)}
                      className={`min-h-[64px] rounded-xl border p-3.5 text-left transition ${
                        selected
                          ? 'border-orange-500 bg-orange-500/15'
                          : 'border-slate-800 bg-[#0f1115] hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-base font-bold text-orange-400">
                          {formatPlacaDisplay(v.placa)}
                        </span>
                        <span className="font-mono-num text-xs text-slate-400">
                          {v.ano}
                          {v.km !== null && v.km !== undefined && Number(v.km) > 0
                            ? ` · ${formatKm(v.km)}`
                            : ''}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-white truncate">
                        {v.marca} {v.modelo}
                      </p>
                    </button>
                  );
                })}
                {clientVehicles.length === 0 && !quickVehicleOpen && (
                  <p className="text-sm text-slate-400 col-span-full py-2">
                    Este cliente ainda não possui veículo. Toque em "+ Novo Veículo".
                  </p>
                )}
              </div>
            </div>
          )}

          {clienteId && veiculoId && (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                    <Gauge className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">Km na entrada (opcional)</h3>
                    <p className="text-xs text-slate-400">Confira no painel do carro</p>
                  </div>
                </div>

                {previousRecordedKm !== null && previousRecordedKm > 0 && (
                  <div className="text-right text-xs text-slate-400">
                    <span className="block">Último registro</span>
                    <span className="font-mono-num font-bold text-slate-200">
                      {formatKm(previousRecordedKm)}
                      {lastVehicleKmRecord?.criado_em
                        ? ` (${formatDateBR(lastVehicleKmRecord.criado_em)})`
                        : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <KmInput
                  id="orcamento-km-entrada"
                  value={kmEntrada}
                  onChange={(val) => {
                    setKmEntrada(val);
                    setConfirmLowerEntryKm(false);
                  }}
                  placeholder="Ex.: 85.400 (opcional)"
                  className="w-full min-h-[52px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-lg font-mono-num font-bold text-white focus:border-orange-500 focus:outline-none"
                />
                <p className="text-xs text-slate-400">
                  Registrar o km ajuda a comprovar quanto o carro rodou depois do serviço.
                </p>
              </div>

              {kmEntrada !== null && kmEntrada >= 0 && (
                <KmPhotoPicker
                  label="Foto do painel na entrada (opcional)"
                  previewUrl={kmPhotoPreview}
                  disabled={saving}
                  onPhotoReady={(blob, url) => {
                    setKmPhotoBlob(blob);
                    setKmPhotoPreview(url);
                  }}
                />
              )}

              {isEntryKmLowerThanHistory && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3.5 text-xs text-amber-200 space-y-1">
                  <div className="flex items-center gap-2 font-bold text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Km informado ({formatKm(kmEntrada)}) é menor que o último registro (
                      {formatKm(previousRecordedKm)})
                    </span>
                  </div>
                  <p>
                    {confirmLowerEntryKm
                      ? 'Toque novamente no botão laranja abaixo para confirmar este km mesmo assim.'
                      : 'Confira o hodômetro. Se o valor estiver correto, avance novamente para confirmar.'}
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="orcamento-data-entrada"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    Data que o veículo entrou na oficina
                  </label>
                  <BrDateInput
                    id="orcamento-data-entrada"
                    value={vDataEntrada}
                    onChange={setVDataEntrada}
                    className="min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] text-sm text-white focus-within:border-orange-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="orcamento-mecanico-responsavel"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-orange-400" />
                    <span>Mecânico responsável</span>
                  </label>
                  <input
                    id="orcamento-mecanico-responsavel"
                    type="text"
                    list="editor-mecanicos-list"
                    value={vMecanicoResponsavel}
                    onChange={(e) => setVMecanicoResponsavel(e.target.value)}
                    placeholder="Ex.: Carlos"
                    className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                  <datalist id="editor-mecanicos-list">
                    {mechanicSuggestions.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>
          )}

          {clienteId && veiculoId && (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                    <MessageSquareText className="h-5 w-5" />
                  </div>
                  <div>
                    <label
                      htmlFor="orcamento-relato-cliente"
                      className="block text-base font-bold text-white"
                    >
                      Defeitos relatados pelo cliente
                    </label>
                    <p className="text-xs text-slate-400">
                      Registrar o relato protege você em caso de dúvida depois
                    </p>
                  </div>
                </div>

                <span className="font-mono-num text-xs text-slate-400 shrink-0 pt-1">
                  {relatoCliente.length}/1000
                </span>
              </div>

              {isRelatoEditable ? (
                <>
                  <textarea
                    id="orcamento-relato-cliente"
                    rows={4}
                    maxLength={1000}
                    value={relatoCliente}
                    onChange={(e) => setRelatoCliente(e.target.value.slice(0, 1000))}
                    onBlur={() => {
                      if (orcamentoId) {
                        persistRelatoCliente(relatoCliente);
                      }
                    }}
                    placeholder="Escreva com as palavras do cliente. Ex.: barulho ao frear, luz do motor acesa, carro puxando para a direita"
                    className="w-full rounded-xl border border-slate-700 bg-[#0f1115] p-3.5 text-sm sm:text-base text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none leading-relaxed"
                  />

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Toque para acrescentar sugestões rápidas
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {RELATO_SUGGESTIONS.map((phrase) => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => handleAppendRelatoChip(phrase)}
                          className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0f1115] px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-200 hover:border-orange-500/60 hover:text-orange-300 active:scale-[0.98] transition"
                        >
                          + {phrase}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-800 bg-[#0f1115] p-3.5">
                    {relatoCliente.trim() ? (
                      <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                        {relatoCliente}
                      </p>
                    ) : (
                      <p className="text-sm text-slate-500 italic">
                        Nenhum relato registrado na entrada.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>Registro da entrada, não pode ser alterado</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={!clienteId || !veiculoId || saving}
            onClick={() => handleStepChange(2)}
            className="w-full min-h-[56px] rounded-2xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition disabled:opacity-40"
          >
            {saving
              ? 'Salvando...'
              : isEntryKmLowerThanHistory && confirmLowerEntryKm
              ? 'Confirmar Km e ir para Checklist'
              : 'Ir para Checklist Visual do Carro'}
          </button>
        </div>
      )}

      {/* PASSO 2: CHECKLIST VISUAL */}
      {step === 2 && (
        <div className="space-y-5">
          {/* Cartão recolhível: Relato do cliente no topo do checklist */}
          <div className="rounded-2xl border border-orange-500/30 bg-[#181c23] overflow-hidden">
            <button
              type="button"
              onClick={() => setChecklistRelatoOpen((prev) => !prev)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <MessageSquareText className="h-4 w-4 text-orange-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-sm font-bold text-white block">Relato do cliente</span>
                  {!checklistRelatoOpen && (
                    <span className="text-xs text-slate-400 truncate block">
                      {relatoCliente.trim()
                        ? relatoCliente.trim()
                        : 'Nenhum relato informado na entrada'}
                    </span>
                  )}
                </div>
              </div>
              {checklistRelatoOpen ? (
                <ChevronUp className="h-5 w-5 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="h-5 w-5 text-slate-400 shrink-0" />
              )}
            </button>

            {checklistRelatoOpen && (
              <div className="border-t border-slate-800 px-4 py-3.5 bg-[#0f1115]/60 space-y-2">
                {relatoCliente.trim() ? (
                  <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                    {relatoCliente}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Nenhum relato foi informado na entrada.
                  </p>
                )}
                {isRelatoEditable && (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-bold text-orange-400 hover:text-orange-300"
                  >
                    Editar relato no passo 1
                  </button>
                )}
              </div>
            )}
          </div>

          <CarChecklistSvg
            selectedCounts={selectedCounts}
            notesByArea={areaNotes}
            onSelectArea={(id) => {
              setAddingCustomMode('none');
              setNewDefectName('');
              setActiveArea(id);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleStepChange(3)}
              className="w-full min-h-[56px] rounded-2xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition sm:order-2"
            >
              Ir para Peças e Mão de Obra ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="w-full min-h-[52px] rounded-2xl border border-slate-700 bg-[#181c23] text-sm font-semibold text-slate-200 hover:bg-slate-800 sm:order-1"
            >
              Alterar Cliente / Veículo
            </button>
          </div>
        </div>
      )}

      {/* PASSO 3: ITENS (PEÇAS, MÃO DE OBRA, COTAÇÃO WHATSAPP) */}
      {step === 3 && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setMTipo('peca');
                setMArea('geral');
                setMDesc('');
                setMQtd('1');
                setMValor(0);
                setManualModalOpen(true);
              }}
              className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border border-orange-500/50 bg-orange-500/10 px-4 text-sm font-bold text-orange-300 hover:bg-orange-500/20"
            >
              <Plus className="h-5 w-5" />
              <span>Adicionar Item Manual</span>
            </button>

            <button
              type="button"
              onClick={() => setStdPickerOpen(true)}
              className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#181c23] px-4 text-sm font-bold text-slate-100 hover:bg-slate-800"
            >
              <Wrench className="h-5 w-5 text-orange-400" />
              <span>Adicionar Serviço Padrão</span>
            </button>
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-8 text-center">
              <p className="text-base font-semibold text-slate-200">
                Nenhum item lançado ainda
              </p>
              <p className="mt-1 text-sm text-slate-400">
                Marque defeitos no Checklist Visual ou adicione itens manuais e serviços padrão acima.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {(() => {
                const defectGroups = groupItemsByDefect(items);
                const standaloneItems = items.filter(
                  (it) => !it.defeito || !it.defeito.trim() || it.defeito === 'Serviço padrão'
                );

                const renderItemInputs = (item: OrcamentoItem) => {
                  const lineTotal =
                    (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
                  const isPeca = item.tipo === 'peca';
                  const decisao = item.decisao || 'pendente';

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        decisao === 'aprovado'
                          ? 'border-emerald-500/35 bg-[#0f1115]'
                          : decisao === 'recusado'
                          ? 'border-red-500/25 bg-[#0f1115]/70'
                          : 'border-slate-800 bg-[#0f1115]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-xs font-bold ${
                              isPeca ? 'text-orange-400' : 'text-teal-400'
                            }`}
                          >
                            {isPeca
                              ? 'Peça (informe nome + modelo do carro)'
                              : 'Mão de obra (serviço executado)'}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                              decisao === 'aprovado'
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : decisao === 'recusado'
                                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {decisao === 'aprovado'
                              ? 'Aprovado'
                              : decisao === 'recusado'
                              ? 'Recusado'
                              : 'Pendente'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDeleteItemTarget(item)}
                          aria-label={isPeca ? 'Remover peça' : 'Remover mão de obra'}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={item.descricao}
                        onChange={(e) => updateItemLocal(item.id, { descricao: e.target.value })}
                        onBlur={(e) => persistItemPatch(item.id, { descricao: e.target.value })}
                        placeholder={
                          isPeca
                            ? 'Ex.: Kit embreagem novo Fiat Argo 1.3'
                            : 'Ex.: Troca de embreagem'
                        }
                        className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-base font-semibold text-white focus:border-orange-500 focus:outline-none"
                      />

                      <div className="grid grid-cols-12 gap-2.5 items-end">
                        <div className="col-span-3">
                          <label className="block text-xs text-slate-400 mb-1">Qtd</label>
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            value={item.quantidade}
                            onChange={(e) =>
                              updateItemLocal(item.id, { quantidade: Number(e.target.value) || 0 })
                            }
                            onBlur={(e) =>
                              persistItemPatch(item.id, {
                                quantidade: Math.max(0.1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                          />
                        </div>

                        <div className="col-span-5">
                          <label className="block text-xs text-slate-400 mb-1">Valor Unit.</label>
                          <CurrencyInput
                            value={Number(item.valor_unitario) || 0}
                            onChange={(nextVal) =>
                              updateItemLocal(item.id, { valor_unitario: nextVal })
                            }
                            onBlur={(currVal) =>
                              persistItemPatch(item.id, { valor_unitario: currVal })
                            }
                            className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#181c23] px-3 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                          />
                        </div>

                        <div className="col-span-4 text-right pb-2.5">
                          <p className="text-[11px] text-slate-400">Subtotal</p>
                          <p className="font-mono-num text-base font-bold text-white">
                            {formatBRL(lineTotal)}
                          </p>
                        </div>
                      </div>

                      {isPeca && (() => {
                        const pecaStatus: PecaPedidoStatus = item.peca_status || 'nao_pedida';
                        const carroLabel = selectedVeiculo
                          ? `${formatPlacaDisplay(selectedVeiculo.placa)} · ${selectedVeiculo.marca} ${selectedVeiculo.modelo}`.trim()
                          : 'Este veículo';

                        return (
                          <div className="space-y-2 pt-1">
                            {pecaStatus === 'chegou' && (
                              <div className="rounded-xl border border-emerald-500/45 bg-emerald-500/15 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                                    <PackageCheck className="h-4 w-4 shrink-0" />
                                    <span>Peça chegou! — Para {carroLabel}</span>
                                  </p>
                                  {vMecanicoResponsavel.trim() && (
                                    <p className="text-[11px] text-emerald-200/80 mt-0.5">
                                      Mecânico responsável: {vMecanicoResponsavel.trim()}
                                    </p>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePartOrderStatus(item, 'entregue')}
                                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-500 shrink-0"
                                >
                                  <Check className="h-4 w-4" />
                                  <span>Confirmar no carro</span>
                                </button>
                              </div>
                            )}

                            {pecaStatus === 'pedida' && (
                              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                                    <Package className="h-4 w-4 shrink-0" />
                                    <span>
                                      Peça pedida
                                      {item.peca_pedida_em
                                        ? ` em ${formatShortDateBR(item.peca_pedida_em)}`
                                        : ''}{' '}
                                      — aguardando entrega
                                    </span>
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdatePartOrderStatus(item, 'nao_pedida')}
                                    className="min-h-[40px] rounded-xl border border-slate-700 px-3 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                                  >
                                    Desfazer
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdatePartOrderStatus(item, 'chegou')}
                                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-500"
                                  >
                                    <PackageCheck className="h-4 w-4" />
                                    <span>Peça chegou!</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {pecaStatus === 'entregue' && (
                              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#181c23] px-3 py-2 text-xs">
                                <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                                  <span>Peça recebida e entregue no carro</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePartOrderStatus(item, 'nao_pedida')}
                                  className="text-slate-400 hover:text-slate-200 font-semibold"
                                >
                                  Reabrir
                                </button>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {pecaStatus === 'nao_pedida' && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePartOrderStatus(item, 'pedida')}
                                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs sm:text-sm font-bold text-amber-300 hover:bg-amber-500/20 active:scale-[0.98] transition"
                                >
                                  <Package className="h-4 w-4" />
                                  <span>Marcar como pedida</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setCustomSupplierPhone('');
                                  setMarkOrderedOnWhatsApp(false);
                                  setQuoteSupplierItem(item);
                                }}
                                className={`${
                                  pecaStatus === 'nao_pedida' ? '' : 'sm:col-span-2'
                                } w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 text-xs sm:text-sm font-bold text-emerald-300 hover:bg-emerald-500/20 active:scale-[0.98] transition`}
                              >
                                <MessageCircle className="h-4 w-4" />
                                <span>Pedir cotação no WhatsApp</span>
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                };

                return (
                  <>
                    {defectGroups.map((group) => {
                      const urgencyInfo = getUrgencyInfo(group.urgencia);
                      return (
                        <div
                          key={group.key}
                          className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-400">
                                Defeito identificado · {group.areaName}
                              </p>
                              <h4 className="text-base font-bold text-white">{group.defeito}</h4>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleAddItemToDefect(group.areaId, group.defeito, 'peca')
                                }
                                className="min-h-[36px] rounded-lg border border-orange-500/40 bg-orange-500/10 px-2.5 text-xs font-bold text-orange-300 hover:bg-orange-500/20"
                              >
                                + Peça
                              </button>
                              {group.maosDeObra.length === 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAddItemToDefect(
                                      group.areaId,
                                      group.defeito,
                                      'mao_de_obra'
                                    )
                                  }
                                  className="min-h-[36px] rounded-lg border border-teal-500/40 bg-teal-500/10 px-2.5 text-xs font-bold text-teal-300 hover:bg-teal-500/20"
                                >
                                  + Mão de obra
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Botões de Urgência */}
                          <div className="flex items-center gap-2 py-1 flex-wrap">
                            <span className="text-xs text-slate-400 font-semibold">Urgência:</span>
                            {(['vermelho', 'amarelo', 'verde'] as const).map((urg) => {
                              const info = getUrgencyInfo(urg);
                              const active = group.urgencia === urg;
                              return (
                                <button
                                  key={urg}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateDefectUrgency(group.areaId, group.defeito, urg)
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                                    active
                                      ? `${info.bgClass} ${info.colorClass} border ${info.borderClass}`
                                      : 'bg-slate-800 text-slate-400 border border-slate-700 hover:text-slate-200'
                                  }`}
                                >
                                  {urg === 'vermelho'
                                    ? '🔴 Urgente'
                                    : urg === 'amarelo'
                                    ? '🟡 Em breve'
                                    : '🟢 Pode esperar'}
                                </button>
                              );
                            })}
                          </div>

                          {(() => {
                            const approvedInGroup = group.items.filter(
                              (i) => i.decisao === 'aprovado'
                            ).length;
                            const refusedInGroup = group.items.filter(
                              (i) => i.decisao === 'recusado'
                            ).length;
                            const hasAnyDecision = approvedInGroup > 0 || refusedInGroup > 0;
                            const isPartialApproval =
                              approvedInGroup > 0 && approvedInGroup < group.items.length;

                            if (!hasAnyDecision && status !== 'aprovado') return null;

                            return (
                              <div className="text-xs font-bold flex flex-col gap-1.5 pt-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {approvedInGroup === group.items.length &&
                                  group.items.length > 0 ? (
                                    <span className="text-emerald-400">
                                      ✓ Todos os itens aprovados pelo cliente
                                    </span>
                                  ) : isPartialApproval ? (
                                    <span className="bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded-lg border border-amber-500/40">
                                      Aprovação parcial — combine com o cliente quem compra a peça ou
                                      faz o serviço
                                    </span>
                                  ) : refusedInGroup > 0 ? (
                                    <span className="text-red-400">
                                      ✕ Recusado pelo cliente
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">
                                      Aguardando decisão do cliente
                                    </span>
                                  )}

                                  {group.urgencia === 'vermelho' && refusedInGroup > 0 && (
                                    <span className="bg-red-500/20 text-red-300 px-2.5 py-1 rounded-lg border border-red-500/40">
                                      ⚠️ Cliente recusou item urgente
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          <div className="space-y-2.5">
                            {group.pecas.map(renderItemInputs)}
                            {group.maosDeObra.map(renderItemInputs)}
                          </div>
                        </div>
                      );
                    })}

                    {standaloneItems.length > 0 && (
                      <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 space-y-3">
                        <p className="text-xs font-bold text-slate-400">
                          Itens manuais e serviços padrão
                        </p>
                        <div className="space-y-2.5">
                          {standaloneItems.map(renderItemInputs)}
                        </div>
                      </div>
                    )}

                    {items.some((it) => (Number(it.valor_unitario) || 0) <= 0) && (
                      <p className="text-xs text-slate-400 px-1">
                        Dica: itens deixados com R$ 0,00 não aparecem na mensagem do cliente —
                        remova na lixeira ou informe o valor.
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Barra Resumo Rápido (recalcula ao digitar) */}
          <div className="rounded-2xl border border-slate-800 bg-[#141820] p-4 flex items-center justify-between gap-4">
            <div className="text-xs text-slate-400 space-y-0.5 font-mono-num">
              <p>
                Peças:{' '}
                {formatBRL(
                  approvedSummary.hasDecisions
                    ? approvedSummary.approvedTotals.subtotalPecas
                    : totals.subtotalPecas
                )}
              </p>
              <p>
                Mão de obra:{' '}
                {formatBRL(
                  approvedSummary.hasDecisions
                    ? approvedSummary.approvedTotals.subtotalMaoDeObra
                    : totals.subtotalMaoDeObra
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-400">
                {approvedSummary.hasDecisions ? 'Total aprovado' : 'Total parcial'}
              </p>
              <p
                className={`font-mono-num text-xl font-bold ${
                  approvedSummary.hasDecisions ? 'text-emerald-400' : 'text-orange-400'
                }`}
              >
                {formatBRL(
                  approvedSummary.hasDecisions ? approvedSummary.approvedTotals.total : totals.total
                )}
              </p>
              {approvedSummary.isPartial && (
                <p className="font-mono-num text-xs text-slate-500 line-through">
                  Orçado: {formatBRL(totals.total)}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleStepChange(4)}
            className="w-full min-h-[56px] rounded-2xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition"
          >
            Ir para Resumo, PDF e Envio
          </button>
        </div>
      )}

      {/* PASSO 4: RESUMO, LINK DE APROVAÇÃO, PDF E ENVIO */}
      {step === 4 && (
        <div className="space-y-5">
          {status === 'aprovado' && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-bold text-emerald-300">Aprovado pelo cliente</p>
                <p className="text-xs text-slate-300 font-mono-num">
                  Data da aprovação: {formatDateTimeBR(aprovadoEm || initialOrcamento?.criado_em)}
                </p>
              </div>
            </div>
          )}

          {/* Link de Aprovação pelo Cliente */}
          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-white">Link de Aprovação do Cliente</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                O cliente abre sem precisar de login e aprova com 1 toque. Ao enviar ou copiar, o
                status muda de rascunho para enviado.
              </p>
            </div>

            {approvalLinkPreview && (
              <p className="rounded-xl border border-slate-800 bg-[#0f1115] px-3.5 py-2.5 text-xs font-mono-num text-slate-300 break-all">
                {approvalLinkPreview}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={handleCopyApprovalLink}
                className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl border border-orange-500/50 bg-orange-500/15 px-4 text-sm font-bold text-orange-300 hover:bg-orange-500/25 active:scale-[0.98] transition"
              >
                <Link2 className="h-4 w-4" />
                <span>Copiar link de aprovação</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSendApprovalWhatsApp}
                className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-500 active:scale-[0.98] transition"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Enviar link pelo WhatsApp</span>
              </button>
            </div>
          </div>

          {/* Card Acompanhamento (aparece depois que o orçamento foi enviado) */}
          {status === 'rascunho' ? (
            <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Acompanhamento do Serviço</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Copie ou envie o link de aprovação acima para mudar o status para{' '}
                  <strong className="text-sky-300">Orçamento enviado</strong> e liberar o
                  acompanhamento e histórico.
                </p>
              </div>
              <button
                type="button"
                disabled={saving || updatingStatus}
                onClick={() => promoteToEnviadoIfDraft().catch((e) => setErrorMsg(formatSupabaseError(e)))}
                className="min-h-[44px] rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 text-xs font-bold text-sky-300 hover:bg-sky-500/25 shrink-0"
              >
                Marcar como enviado
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-orange-500/30 bg-[#181c23] p-4 sm:p-5 space-y-4">
              {(() => {
                const currentStatusInfo = getStatusInfo(status);
                const previsaoAtualFmt = formatPrevisaoEntregaBR(previsaoEntregaIso);
                const previsaoDigitadaFmt = formatPrevisaoEntregaBR(
                  dateTimeLocalInputToIso(previsaoLocalInput)
                );
                const needsForecastHint =
                  (selectedTrackingStatus === 'em_manutencao' ||
                    selectedTrackingStatus === 'aguardando_peca') &&
                  !previsaoLocalInput;

                const quickSteps: { value: OrcamentoStatus; label: string }[] = [
                  { value: 'em_manutencao', label: 'Iniciar manutenção' },
                  { value: 'aguardando_peca', label: 'Aguardando peça' },
                  { value: 'pronto_retirada', label: 'Pronto para retirar' },
                  { value: 'finalizado', label: 'Finalizar (entregue)' },
                ];

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                      <div>
                        <h3 className="text-lg font-bold text-white">Acompanhamento</h3>
                        {previsaoAtualFmt && (
                          <p className="text-xs text-slate-300 mt-0.5 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-orange-400" />
                            <span>Previsão atual: {previsaoAtualFmt}</span>
                          </p>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs sm:text-sm font-bold ${currentStatusInfo.badgeClass}`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full ${currentStatusInfo.dotClass}`} />
                        <span>{currentStatusInfo.label}</span>
                      </span>
                    </div>

                    {/* Botões rápidos para o próximo passo */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                        Próximo passo rápido
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {quickSteps.map((qs) => {
                          const active = selectedTrackingStatus === qs.value;
                          const info = getStatusInfo(qs.value);
                          return (
                            <button
                              key={qs.value}
                              type="button"
                              onClick={() => setSelectedTrackingStatus(qs.value)}
                              className={`min-h-[48px] rounded-xl border px-3 py-2 text-xs sm:text-sm font-bold text-left flex items-center gap-2 transition ${
                                active
                                  ? `${info.badgeClass} ring-2 ring-orange-500/50`
                                  : 'border-slate-700 bg-[#0f1115] text-slate-200 hover:border-slate-600'
                              }`}
                            >
                              <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${info.dotClass}`} />
                              <span className="leading-tight">{qs.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Escolher qualquer status da lista */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Ou escolha qualquer status
                      </label>
                      <select
                        value={selectedTrackingStatus}
                        onChange={(e) =>
                          setSelectedTrackingStatus(e.target.value as OrcamentoStatus)
                        }
                        className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] px-3.5 text-sm font-semibold text-white focus:border-orange-500 focus:outline-none"
                      >
                        {STATUS_OPTIONS.filter((st) => st.value !== 'rascunho').map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Previsão de entrega */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="previsao-entrega-input"
                          className="flex items-center gap-1.5 text-sm font-semibold text-slate-200"
                        >
                          <CalendarClock className="h-4 w-4 text-orange-400" />
                          <span>Previsão de entrega</span>
                        </label>
                        {previsaoLocalInput && (
                          <button
                            type="button"
                            onClick={() => setPrevisaoLocalInput('')}
                            className="text-xs text-slate-400 hover:text-red-400 font-semibold"
                          >
                            Limpar data
                          </button>
                        )}
                      </div>
                      <input
                        id="previsao-entrega-input"
                        type="datetime-local"
                        value={previsaoLocalInput}
                        onChange={(e) => setPrevisaoLocalInput(e.target.value)}
                        className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-3.5 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none [color-scheme:dark]"
                      />
                      {previsaoDigitadaFmt && (
                        <p className="text-xs text-orange-300 font-medium">
                          Será exibido para o cliente: {previsaoDigitadaFmt}
                        </p>
                      )}
                      {needsForecastHint && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 flex items-center gap-2 text-xs text-amber-200">
                          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                          <span>
                            Sugestão: informe uma previsão de entrega para o cliente acompanhar
                            quando o carro fica pronto.
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Mensagem opcional para o cliente */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="mensagem-cliente-input"
                          className="text-sm font-semibold text-slate-200"
                        >
                          Mensagem para o cliente (opcional)
                        </label>
                        <span className="text-xs font-mono-num text-slate-400">
                          {mensagemCliente.length}/300
                        </span>
                      </div>
                      <textarea
                        id="mensagem-cliente-input"
                        rows={2}
                        maxLength={300}
                        value={mensagemCliente}
                        onChange={(e) => setMensagemCliente(e.target.value.slice(0, 300))}
                        placeholder="Ex.: A peça chega amanhã de manhã"
                        className="w-full rounded-xl border border-slate-700 bg-[#0f1115] p-3 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                      />
                    </div>

                    {/* Botões Salvar e avisar o cliente */}
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        disabled={updatingStatus || saving}
                        onClick={() => handleUpdateTrackingStatus(true)}
                        className="flex-1 min-h-[54px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 text-sm sm:text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        <span>
                          {updatingStatus ? 'Salvando...' : 'Salvar e avisar o cliente'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={updatingStatus || saving}
                        onClick={() => handleUpdateTrackingStatus(false)}
                        className="min-h-[50px] sm:min-h-[54px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                      >
                        Só salvar
                      </button>
                    </div>

                    {/* Peças deste orçamento com pedido em andamento */}
                    {items.some(
                      (i) =>
                        i.tipo === 'peca' &&
                        (i.peca_status === 'pedida' || i.peca_status === 'chegou')
                    ) && (
                      <div className="pt-3 border-t border-slate-800 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                          <Package className="h-4 w-4 text-orange-400" />
                          <span>Peças deste veículo</span>
                        </div>
                        <div className="space-y-2">
                          {items
                            .filter(
                              (i) =>
                                i.tipo === 'peca' &&
                                (i.peca_status === 'pedida' || i.peca_status === 'chegou')
                            )
                            .map((part) => (
                              <div
                                key={part.id}
                                className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                  part.peca_status === 'chegou'
                                    ? 'border-emerald-500/45 bg-emerald-500/10'
                                    : 'border-amber-500/35 bg-[#0f1115]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                                    {part.quantidade}x {part.descricao}
                                  </p>
                                  <p
                                    className={`text-[11px] font-semibold ${
                                      part.peca_status === 'chegou'
                                        ? 'text-emerald-300'
                                        : 'text-amber-300'
                                    }`}
                                  >
                                    {part.peca_status === 'chegou'
                                      ? '✓ Peça chegou para este carro'
                                      : 'Aguardando chegada da peça'}
                                  </p>
                                </div>
                                {part.peca_status === 'pedida' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdatePartOrderStatus(part, 'chegou')}
                                    className="min-h-[40px] rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 shrink-0"
                                  >
                                    Peça chegou!
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdatePartOrderStatus(part, 'entregue')}
                                    className="min-h-[40px] rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 shrink-0"
                                  >
                                    Confirmar no carro
                                  </button>
                                )}
                              </div>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Histórico do orçamento */}
                    <div className="pt-3 border-t border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                          <History className="h-4 w-4 text-orange-400" />
                          <span>Histórico do orçamento</span>
                        </div>
                        {historyLoading && (
                          <span className="text-[11px] text-slate-500">Atualizando...</span>
                        )}
                      </div>

                      {statusHistory.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          Nenhuma mudança de status registrada no histórico ainda.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {statusHistory.map((h, idx) => {
                            const hInfo = getStatusInfo(h.status);
                            return (
                              <div
                                key={h.id || `${h.status}-${h.criado_em}-${idx}`}
                                className="rounded-xl border border-slate-800 bg-[#0f1115] px-3 py-2.5 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${hInfo.badgeClass}`}
                                  >
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full ${hInfo.dotClass}`}
                                    />
                                    <span>{hInfo.label}</span>
                                  </span>
                                  <span className="font-mono-num text-[11px] text-slate-400">
                                    {formatDateTimeBR(h.criado_em)}
                                  </span>
                                </div>
                                {h.mensagem && h.mensagem.trim() && (
                                  <p className="text-xs text-slate-200 whitespace-pre-line">
                                    {h.mensagem}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Card Pagamentos (apenas após aprovado) */}
          {orcamentoId &&
            (status === 'aprovado' ||
              status === 'aguardando_peca' ||
              status === 'em_manutencao' ||
              status === 'pronto_retirada' ||
              status === 'finalizado') && (
              <QuotePaymentsCard
                orcamentoId={orcamentoId}
                totalAprovado={
                  approvedSummary.hasDecisions
                    ? approvedSummary.approvedTotals.total
                    : totals.total
                }
                onPaymentsChanged={onSaved}
              />
            )}

          {/* Quilometragem, Garantia, Desconto, Validade e Observações */}
          <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80 text-xs">
              {(kmEntrada !== null && kmEntrada > 0) || (kmSaida !== null && kmSaida > 0) ? (
                <div className="flex items-center gap-2 text-slate-300">
                  <Gauge className="h-4 w-4 text-orange-400" />
                  {kmEntrada !== null && kmEntrada > 0 && (
                    <span>
                      Km entrada:{' '}
                      <strong className="font-mono-num text-white">
                        {formatKm(kmEntrada)}
                      </strong>
                    </span>
                  )}
                  {kmEntrada !== null && kmEntrada > 0 && kmSaida !== null && kmSaida > 0 && (
                    <span aria-hidden="true">·</span>
                  )}
                  {kmSaida !== null && kmSaida > 0 && (
                    <span>
                      Km entrega:{' '}
                      <strong className="font-mono-num text-teal-300">
                        {formatKm(kmSaida)}
                      </strong>
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-400">
                  <Gauge className="h-4 w-4 text-slate-500" />
                  <span>Garantia e condições</span>
                </div>
              )}
              <div className="flex items-center gap-1.5 text-slate-400">
                <ShieldCheck className="h-4 w-4 text-orange-400" />
                <span>Garantia (opcional)</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Garantia (dias)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Ex.: 90"
                  value={garantiaDias ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setGarantiaDias(v ? Math.max(0, Number(v)) : null);
                  }}
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Garantia (km)
                </label>
                <KmInput
                  value={garantiaKm}
                  onChange={setGarantiaKm}
                  placeholder="Ex.: 10.000"
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Desconto
                </label>
                <CurrencyInput
                  value={desconto}
                  onChange={setDesconto}
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Validade (dias)
                </label>
                <input
                  type="number"
                  min="1"
                  value={validadeDias}
                  onChange={(e) => setValidadeDias(e.target.value)}
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Observações gerais para o cliente
              </label>
              <textarea
                rows={3}
                value={generalObs}
                onChange={(e) => setGeneralObs(e.target.value)}
                placeholder="Garantia de 90 dias nos serviços executados, prazo de entrega..."
                className="w-full rounded-xl border border-slate-700 bg-[#0f1115] p-3.5 text-base text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveSummary()}
              className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 text-sm font-bold text-white hover:bg-slate-700"
            >
              {saving ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          </div>

          {/* Card de Totais com Urgência */}
          <div className="rounded-2xl border border-orange-500/30 bg-[#181c23] p-5 space-y-2.5">
            <div className="flex justify-between text-sm text-red-400 font-bold">
              <span>🔴 Urgentes (Segurança):</span>
              <span className="font-mono-num">{formatBRL(urgencySubs.urgente)}</span>
            </div>
            <div className="flex justify-between text-sm text-amber-300">
              <span>🟡 Resolver em breve:</span>
              <span className="font-mono-num">{formatBRL(urgencySubs.emBreve)}</span>
            </div>
            <div className="flex justify-between text-sm text-emerald-300">
              <span>🟢 Pode esperar:</span>
              <span className="font-mono-num">{formatBRL(urgencySubs.podeEsperar)}</span>
            </div>
            <div className="border-t border-slate-700 pt-2 flex justify-between text-sm text-slate-300">
              <span>Subtotal Peças</span>
              <span className="font-mono-num font-semibold">{formatBRL(totals.subtotalPecas)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-300">
              <span>Subtotal Mão de Obra</span>
              <span className="font-mono-num font-semibold">
                {formatBRL(totals.subtotalMaoDeObra)}
              </span>
            </div>
            {totals.desconto > 0 && (
              <div className="flex justify-between text-sm text-red-400">
                <span>Desconto</span>
                <span className="font-mono-num font-semibold">- {formatBRL(totals.desconto)}</span>
              </div>
            )}
            <div className="border-t border-slate-700 pt-3 flex justify-between items-baseline">
              <span className="text-base font-bold text-white">Total do Orçamento</span>
              <span className="font-mono-num text-2xl font-bold text-orange-400">
                {formatBRL(totals.total)}
              </span>
            </div>

            {(approvedSummary.hasDecisions || status === 'aprovado') && (
              <div className="mt-2 pt-3 border-t border-emerald-500/30 space-y-1.5">
                <div className="flex justify-between text-xs text-emerald-300">
                  <span>
                    Linhas aprovadas ({approvedSummary.approvedCount} de {approvedSummary.totalCount})
                  </span>
                  <span className="font-mono-num">
                    {formatBRL(
                      approvedSummary.approvedTotals.subtotalPecas +
                        approvedSummary.approvedTotals.subtotalMaoDeObra
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-slate-400">
                  <span>
                    Peças aprovadas: {formatBRL(approvedSummary.approvedTotals.subtotalPecas)}
                  </span>
                  <span>
                    Mão de obra: {formatBRL(approvedSummary.approvedTotals.subtotalMaoDeObra)}
                  </span>
                </div>
                {approvedSummary.approvedTotals.desconto > 0 && (
                  <div className="flex justify-between text-xs text-red-300">
                    <span>
                      {approvedSummary.isPartial ? 'Desconto proporcional aprovado' : 'Desconto'}
                    </span>
                    <span className="font-mono-num">
                      - {formatBRL(approvedSummary.approvedTotals.desconto)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-baseline">
                  <span className="text-sm font-bold text-emerald-300">Total aprovado</span>
                  <span className="font-mono-num text-xl font-bold text-emerald-400">
                    {formatBRL(approvedSummary.approvedTotals.total)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {(status === 'aprovado' ||
            status === 'aguardando_peca' ||
            status === 'em_manutencao' ||
            status === 'pronto_retirada' ||
            status === 'finalizado' ||
            items.some((i) => i.decisao === 'aprovado')) && (
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleDownloadOrderOfServicePdf}
              className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white hover:bg-emerald-500 active:scale-[0.98] transition disabled:opacity-50 mb-3"
            >
              <FileText className="h-5 w-5" />
              <span>{pdfBusy ? 'Gerando OS...' : 'Gerar Ordem de Serviço (PDF — Aprovados)'}</span>
            </button>
          )}

          {/* Botões de PDF e Envio */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleDownloadPdf}
              className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 px-5 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition disabled:opacity-50"
            >
              <Download className="h-5 w-5" />
              <span>{pdfBusy ? 'Gerando PDF...' : 'Baixar PDF'}</span>
            </button>

            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <button
                type="button"
                disabled={pdfBusy}
                onClick={handleSharePdfNative}
                className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl border border-orange-500/50 bg-orange-500/15 px-5 text-base font-bold text-orange-300 hover:bg-orange-500/25 active:scale-[0.98] transition disabled:opacity-50"
              >
                <Share2 className="h-5 w-5" />
                <span>Compartilhar PDF</span>
              </button>
            )}

            {clientWhatsAppUrl ? (
              <a
                href={clientWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (status === 'rascunho') {
                    promoteToEnviadoIfDraft().catch((e) => setErrorMsg(formatSupabaseError(e)));
                  }
                }}
                className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white hover:bg-emerald-500 active:scale-[0.98] transition"
              >
                <MessageCircle className="h-5 w-5" />
                <span>Resumo no WhatsApp</span>
              </a>
            ) : (
              <div className="min-h-[56px] flex items-center justify-center rounded-2xl border border-slate-800 bg-[#141820] px-4 text-xs text-slate-400 text-center">
                Cadastre o telefone do cliente para enviar por WhatsApp
              </div>
            )}

            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleEmailSend}
              className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-[#181c23] px-5 text-base font-bold text-slate-100 hover:bg-slate-800 active:scale-[0.98] transition disabled:opacity-50"
            >
              <Mail className="h-5 w-5 text-orange-400" />
              <span>Enviar por E-mail</span>
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM SHEET / MODAL DA ÁREA DO CHECKLIST */}
      {activeAreaDef && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
        >
          <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border border-slate-700 bg-[#181c23] shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-700 rounded-full mx-auto mt-3 sm:hidden" />

            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-lg font-bold text-white">{activeAreaDef.nome}</h3>
                <p className="text-xs text-slate-400">{activeAreaDef.resumo}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveArea(null)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {activeAreaDefectList.map((defeito) => {
                const checked = defectsByArea[activeAreaDef.id]?.has(defeito) || false;
                const isCustom = customNameSet.has(defeito);

                return (
                  <button
                    key={defeito}
                    type="button"
                    onClick={() => handleToggleDefect(activeAreaDef.id, defeito)}
                    className={`w-full min-h-[54px] rounded-xl border px-4 py-3 text-left flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                      checked
                        ? 'border-orange-500 bg-orange-500/15 text-white'
                        : 'border-slate-800 bg-[#0f1115] text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-sm sm:text-base font-medium block">{defeito}</span>
                      {isCustom && (
                        <span className="text-[11px] text-orange-400 font-semibold">
                          Personalizado
                        </span>
                      )}
                    </div>
                    <div
                      className={`h-7 w-7 shrink-0 rounded-lg border flex items-center justify-center ${
                        checked
                          ? 'border-orange-500 bg-orange-500 text-slate-950'
                          : 'border-slate-600 bg-transparent'
                      }`}
                    >
                      {checked && <Check className="h-4 w-4 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}

              {/* Botões para adicionar defeito permanente ou de uso único */}
              {addingCustomMode === 'none' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewDefectName('');
                      setAddingCustomMode('save');
                    }}
                    className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-500/50 bg-orange-500/10 px-3 text-xs sm:text-sm font-bold text-orange-300 hover:bg-orange-500/20"
                  >
                    <Plus className="h-4 w-4" />
                    <span>+ Adicionar defeito</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewDefectName('');
                      setAddingCustomMode('once');
                    }}
                    className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0f1115] px-3 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4 text-slate-400" />
                    <span>Outro (descrever)</span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleCreateCustomOrOneOffDefect}
                  className="rounded-xl border border-orange-500/40 bg-[#0f1115] p-3.5 space-y-2.5 mt-2"
                >
                  <p className="text-xs font-bold text-orange-400">
                    {addingCustomMode === 'save'
                      ? 'Novo defeito (salva na sua lista para próximos orçamentos)'
                      : 'Outro defeito (uso único só neste orçamento)'}
                  </p>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newDefectName}
                    onChange={(e) => setNewDefectName(e.target.value)}
                    placeholder="Descreva o defeito..."
                    className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#181c23] px-3.5 text-sm text-white focus:border-orange-500 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingCustomMode('none');
                        setNewDefectName('');
                      }}
                      className="min-h-[42px] px-4 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={addingDefectBusy}
                      className="flex-1 min-h-[42px] rounded-xl bg-orange-500 text-xs font-bold text-slate-950 hover:bg-orange-400 disabled:opacity-50"
                    >
                      {addingDefectBusy
                        ? 'Adicionando...'
                        : addingCustomMode === 'save'
                        ? 'Salvar e marcar'
                        : 'Adicionar só neste'}
                    </button>
                  </div>
                </form>
              )}

              <div className="pt-3">
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Observação livre ({activeAreaDef.nome})
                </label>
                <textarea
                  rows={2}
                  value={areaNotes[activeAreaDef.id] || ''}
                  onChange={(e) =>
                    setAreaNotes((prev) => ({
                      ...prev,
                      [activeAreaDef.id]: e.target.value,
                    }))
                  }
                  placeholder={`Ex.: detalhes encontrados em ${activeAreaDef.nome.toLowerCase()}...`}
                  className="w-full rounded-xl border border-slate-700 bg-[#0f1115] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-800 p-4">
              <button
                type="button"
                onClick={handleSaveAreaNote}
                className="w-full min-h-[52px] rounded-xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400"
              >
                Concluir {activeAreaDef.nome}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ITEM MANUAL */}
      {manualModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#181c23] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-lg font-bold text-white">Adicionar Item Manual</h3>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddManualItem} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMTipo('peca')}
                  className={`min-h-[48px] rounded-xl text-sm font-bold ${
                    mTipo === 'peca'
                      ? 'bg-orange-500 text-slate-950'
                      : 'border border-slate-700 bg-[#0f1115] text-slate-300'
                  }`}
                >
                  Peça
                </button>
                <button
                  type="button"
                  onClick={() => setMTipo('mao_de_obra')}
                  className={`min-h-[48px] rounded-xl text-sm font-bold ${
                    mTipo === 'mao_de_obra'
                      ? 'bg-orange-500 text-slate-950'
                      : 'border border-slate-700 bg-[#0f1115] text-slate-300'
                  }`}
                >
                  Mão de obra
                </button>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Área do carro
                </label>
                <select
                  value={mArea}
                  onChange={(e) => setMArea(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                >
                  <option value="geral">Geral</option>
                  {CAR_AREAS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Descrição *
                </label>
                <input
                  type="text"
                  required
                  value={mDesc}
                  onChange={(e) => setMDesc(e.target.value)}
                  placeholder={mTipo === 'peca' ? 'Ex.: Jogo de pastilhas Cobreq' : 'Ex.: Troca de pastilhas'}
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-white focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                    Quantidade
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={mQtd}
                    onChange={(e) => setMQtd(e.target.value)}
                    className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                    Valor Unit.
                  </label>
                  <CurrencyInput
                    value={mValor}
                    onChange={setMValor}
                    className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-white focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[52px] rounded-xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400"
              >
                {saving ? 'Adicionando...' : 'Adicionar ao Orçamento'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL SERVIÇO PADRÃO */}
      {stdPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl border border-slate-700 bg-[#181c23] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <h3 className="text-lg font-bold text-white">Escolher Serviço Padrão</h3>
              <button
                type="button"
                onClick={() => setStdPickerOpen(false)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {servicosPadrao.length === 0 ? (
                <div className="p-4 text-center text-sm text-slate-400">
                  <FileText className="h-8 w-8 mx-auto text-slate-600 mb-2" />
                  Você ainda não cadastrou serviços padrão na aba "Serviços".
                </div>
              ) : (
                servicosPadrao.map((srv) => (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => handleAddStandardService(srv)}
                    className="w-full min-h-[58px] rounded-xl border border-slate-800 bg-[#0f1115] px-4 py-3 flex items-center justify-between gap-3 hover:border-orange-500 transition text-left"
                  >
                    <span className="text-sm font-bold text-white">{srv.nome}</span>
                    <span className="font-mono-num text-sm font-bold text-orange-400 shrink-0">
                      {formatBRL(srv.valor)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL PEDIR COTAÇÃO PARA FORNECEDOR */}
      {quoteSupplierItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl border border-slate-700 bg-[#181c23] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-white">Pedir Cotação no WhatsApp</h3>
                <p className="text-xs text-orange-400 truncate">
                  {quoteSupplierItem.quantidade}x {quoteSupplierItem.descricao}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteSupplierItem(null)}
                aria-label="Fechar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {quoteSupplierItem.peca_status !== 'pedida' &&
                quoteSupplierItem.peca_status !== 'chegou' && (
                  <label className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markOrderedOnWhatsApp}
                      onChange={(e) => setMarkOrderedOnWhatsApp(e.target.checked)}
                      className="h-5 w-5 rounded accent-orange-500 shrink-0"
                    />
                    <span className="text-xs font-semibold text-amber-200">
                      Também marcar esta peça como <strong>pedida</strong> ao abrir o WhatsApp
                    </span>
                  </label>
                )}

              {fornecedores.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-400">
                    Toque no fornecedor para abrir o WhatsApp:
                  </p>
                  {fornecedores.map((f) => {
                    const url = buildSupplierQuoteWhatsAppUrl({
                      supplierPhone: f.telefone,
                      supplierName: f.nome,
                      partName: quoteSupplierItem.descricao,
                      quantity: quoteSupplierItem.quantidade,
                      veiculo: selectedVeiculo,
                    });
                    return (
                      <a
                        key={f.id}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          const target = quoteSupplierItem;
                          if (markOrderedOnWhatsApp) {
                            handleUpdatePartOrderStatus(target, 'pedida');
                          }
                          setQuoteSupplierItem(null);
                        }}
                        className="min-h-[58px] rounded-xl border border-slate-800 bg-[#0f1115] px-4 py-3 flex items-center justify-between gap-3 hover:border-emerald-500 transition"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">{f.nome}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {f.especialidade || f.telefone}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white shrink-0">
                          <MessageCircle className="h-4 w-4" />
                          Cotar
                        </span>
                      </a>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-slate-800 space-y-2.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Ou digite o WhatsApp de outro fornecedor:
                </label>
                <input
                  type="tel"
                  value={customSupplierPhone}
                  onChange={(e) => setCustomSupplierPhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-[#0f1115] px-3.5 text-base text-white focus:border-orange-500 focus:outline-none"
                />
                {customSupplierPhone.replace(/\D/g, '').length >= 10 && (
                  <a
                    href={buildSupplierQuoteWhatsAppUrl({
                      supplierPhone: customSupplierPhone,
                      supplierName: '',
                      partName: quoteSupplierItem.descricao,
                      quantity: quoteSupplierItem.quantidade,
                      veiculo: selectedVeiculo,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      const target = quoteSupplierItem;
                      if (markOrderedOnWhatsApp) {
                        handleUpdatePartOrderStatus(target, 'pedida');
                      }
                      setQuoteSupplierItem(null);
                    }}
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-500"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Enviar Cotação no WhatsApp</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteItemTarget)}
        title="Excluir item do orçamento?"
        description={`Deseja remover "${deleteItemTarget?.descricao}" deste orçamento?`}
        onConfirm={handleDeleteItem}
        onCancel={() => setDeleteItemTarget(null)}
      />

      {orcamentoId && (
        <DeliveryKmModal
          open={deliveryKmModalOpen}
          userId={userId}
          orcamentoId={orcamentoId}
          veiculoId={veiculoId}
          placaLabel={formatPlacaDisplay(selectedVeiculo?.placa)}
          kmEntrada={kmEntrada}
          targetStatus={selectedTrackingStatus}
          onCompleted={async (savedKmSaida) => {
            setKmSaida(savedKmSaida);
            setDeliveryKmModalOpen(false);
            await executeTrackingStatusUpdate(pendingStatusNotify);
          }}
          onSkip={async () => {
            setDeliveryKmModalOpen(false);
            await executeTrackingStatusUpdate(pendingStatusNotify);
          }}
          onCancel={() => setDeliveryKmModalOpen(false)}
        />
      )}
    </div>
  );
};
