import { AREA_MAP } from '../data/checklistData';
import type {
  Cliente,
  Oficina,
  Orcamento,
  OrcamentoItem,
  OrcamentoStatus,
  PagamentoForma,
  Veiculo,
} from '../types';

export const PUBLIC_APPROVAL_BASE_URL = 'https://app-oficina-t4fo.vercel.app';

export function buildApprovalLink(token: string | null | undefined): string | null {
  if (!token) return null;
  return `${PUBLIC_APPROVAL_BASE_URL}/?orcamento=${encodeURIComponent(token)}`;
}

export function formatBRL(value: number | string | null | undefined): string {
  const num = Number(value) || 0;
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T12:00:00` : isoDate;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatShortDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T12:00:00` : isoDate;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });
}

export function formatDateTimeBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPrevisaoEntregaBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const weekday = d
    .toLocaleDateString('pt-BR', { weekday: 'short' })
    .replace(/\.$/, '');
  const dayMonth = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });
  const time = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${weekday}, ${dayMonth} às ${time}`;
}

export function isoToDateTimeLocalInput(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function dateTimeLocalInputToIso(value: string): string | null {
  if (!value || !value.trim()) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function isPrevisaoAtrasada(
  previsao: string | null | undefined,
  status: OrcamentoStatus
): boolean {
  if (!previsao) return false;
  if (status === 'pronto_retirada' || status === 'finalizado' || status === 'recusado') {
    return false;
  }
  const time = new Date(previsao).getTime();
  if (Number.isNaN(time)) return false;
  return time < Date.now();
}

export function formatKm(km: number | null | undefined): string {
  const num = Number(km) || 0;
  return `${num.toLocaleString('pt-BR')} km`;
}

export function normalizePlaca(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
}

export function formatPlacaDisplay(placa: string | null | undefined): string {
  if (!placa) return '---';
  const clean = normalizePlaca(placa);
  if (clean.length === 7 && /^[A-Z]{3}[0-9]{4}$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

export function sanitizePhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function calcQuoteTotals(items: OrcamentoItem[], desconto: number) {
  let subtotalPecas = 0;
  let subtotalMaoDeObra = 0;

  for (const item of items) {
    const line = (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
    if (item.tipo === 'peca') {
      subtotalPecas += line;
    } else {
      subtotalMaoDeObra += line;
    }
  }

  const desc = Math.max(0, Number(desconto) || 0);
  const total = Math.max(0, subtotalPecas + subtotalMaoDeObra - desc);

  return {
    subtotalPecas,
    subtotalMaoDeObra,
    desconto: desc,
    total,
  };
}

export function hasClientItemDecisions(items: OrcamentoItem[]): boolean {
  return items.some((i) => i.decisao === 'aprovado' || i.decisao === 'recusado');
}

export function calcApprovedQuoteTotals(items: OrcamentoItem[], desconto: number) {
  const allTotals = calcQuoteTotals(items, desconto);
  const allSubtotal = allTotals.subtotalPecas + allTotals.subtotalMaoDeObra;

  const approvedItems = items.filter((i) => i.decisao === 'aprovado');
  const approvedRaw = calcQuoteTotals(approvedItems, 0);
  const approvedSubtotal = approvedRaw.subtotalPecas + approvedRaw.subtotalMaoDeObra;

  const quoteDiscount = Math.max(0, Number(desconto) || 0);
  const proportionalDiscount =
    quoteDiscount > 0 && allSubtotal > 0
      ? Math.round(quoteDiscount * Math.min(1, approvedSubtotal / allSubtotal) * 100) / 100
      : 0;

  const approvedTotals = calcQuoteTotals(approvedItems, proportionalDiscount);
  const hasDecisions = hasClientItemDecisions(items);

  return {
    hasDecisions,
    approvedCount: approvedItems.length,
    totalCount: items.length,
    isPartial: hasDecisions && approvedItems.length < items.length,
    approvedItems,
    allTotals,
    approvedTotals,
  };
}

/**
 * Separa os dados de um orçamento em 3 listas distintas e legíveis:
 * 1) Defeitos identificados (únicos, com área do carro)
 * 2) Peças
 * 3) Mão de obra
 */
export function splitQuoteSections(items: OrcamentoItem[]) {
  const defectsSeen = new Set<string>();
  const defeitos: { areaNome: string; defeito: string }[] = [];
  const pecas: OrcamentoItem[] = [];
  const maosDeObra: OrcamentoItem[] = [];

  for (const item of items) {
    if (item.defeito && item.defeito.trim() && item.defeito !== 'Serviço padrão') {
      const key = `${item.area_do_carro}::${item.defeito.trim()}`;
      if (!defeitos.some((d) => `${d.areaNome}::${d.defeito}` === key) && !defectsSeen.has(key)) {
        defectsSeen.add(key);
        const areaNome = AREA_MAP[item.area_do_carro]?.nome || 'Geral';
        defeitos.push({ areaNome, defeito: item.defeito.trim() });
      }
    }

    if (item.tipo === 'peca') {
      pecas.push(item);
    } else {
      maosDeObra.push(item);
    }
  }

  return { defeitos, pecas, maosDeObra };
}

export type UrgencyLevel = 'vermelho' | 'amarelo' | 'verde';

export interface DefectGroup {
  key: string;
  areaId: string;
  areaName: string;
  defeito: string;
  urgencia: UrgencyLevel;
  items: OrcamentoItem[];
  pecas: OrcamentoItem[];
  maosDeObra: OrcamentoItem[];
  subtotalGroup: number;
}

export function getUrgencyInfo(urgency?: UrgencyLevel | string) {
  switch (urgency) {
    case 'vermelho':
      return {
        level: 'vermelho' as UrgencyLevel,
        label: 'Urgente (segurança)',
        shortLabel: 'Urgente',
        colorClass: 'text-red-400',
        bgClass: 'bg-red-500/15',
        borderClass: 'border-red-500/40',
        dotClass: 'bg-red-500',
      };
    case 'verde':
      return {
        level: 'verde' as UrgencyLevel,
        label: 'Pode esperar',
        shortLabel: 'Pode esperar',
        colorClass: 'text-emerald-400',
        bgClass: 'bg-emerald-500/15',
        borderClass: 'border-emerald-500/40',
        dotClass: 'bg-emerald-500',
      };
    case 'amarelo':
    default:
      return {
        level: 'amarelo' as UrgencyLevel,
        label: 'Resolver em breve',
        shortLabel: 'Em breve',
        colorClass: 'text-amber-400',
        bgClass: 'bg-amber-500/15',
        borderClass: 'border-amber-500/40',
        dotClass: 'bg-amber-500',
      };
  }
}

export function groupItemsByDefect(items: OrcamentoItem[]): DefectGroup[] {
  const map = new Map<
    string,
    {
      areaId: string;
      areaName: string;
      defeito: string;
      urgencia: UrgencyLevel;
      items: OrcamentoItem[];
    }
  >();

  for (const it of items) {
    if (!it.defeito || !it.defeito.trim()) {
      const key = `geral::${it.id}`;
      map.set(key, {
        areaId: it.area_do_carro || 'geral',
        areaName: AREA_MAP[it.area_do_carro]?.nome || 'Outros',
        defeito: it.descricao || 'Item avulso',
        urgencia: it.urgencia || 'amarelo',
        items: [it],
      });
      continue;
    }
    const key = `${it.area_do_carro}::${it.defeito.trim()}`;
    if (!map.has(key)) {
      map.set(key, {
        areaId: it.area_do_carro,
        areaName: AREA_MAP[it.area_do_carro]?.nome || 'Geral',
        defeito: it.defeito.trim(),
        urgencia: it.urgencia || 'amarelo',
        items: [],
      });
    }
    const group = map.get(key)!;
    group.items.push(it);
    if (it.urgencia === 'vermelho') {
      group.urgencia = 'vermelho';
    } else if (it.urgencia === 'amarelo' && group.urgencia !== 'vermelho') {
      group.urgencia = 'amarelo';
    } else if (
      it.urgencia === 'verde' &&
      group.urgencia !== 'vermelho' &&
      group.urgencia !== 'amarelo'
    ) {
      group.urgencia = 'verde';
    }
  }

  const groups: DefectGroup[] = [];
  map.forEach((val, key) => {
    const pecas = val.items.filter((i) => i.tipo === 'peca');
    const maosDeObra = val.items.filter((i) => i.tipo === 'mao_de_obra');
    const subtotalGroup = val.items.reduce(
      (acc, i) => acc + (Number(i.quantidade) || 0) * (Number(i.valor_unitario) || 0),
      0
    );
    groups.push({
      key,
      areaId: val.areaId,
      areaName: val.areaName,
      defeito: val.defeito,
      urgencia: val.urgencia,
      items: val.items,
      pecas,
      maosDeObra,
      subtotalGroup,
    });
  });

  const order: Record<UrgencyLevel, number> = { vermelho: 1, amarelo: 2, verde: 3 };
  groups.sort((a, b) => (order[a.urgencia] || 2) - (order[b.urgencia] || 2));

  return groups;
}

export function calcUrgencySubtotals(items: OrcamentoItem[]) {
  const groups = groupItemsByDefect(items);
  let urgente = 0;
  let emBreve = 0;
  let podeEsperar = 0;

  for (const g of groups) {
    if (g.urgencia === 'vermelho') urgente += g.subtotalGroup;
    else if (g.urgencia === 'verde') podeEsperar += g.subtotalGroup;
    else emBreve += g.subtotalGroup;
  }

  return { urgente, emBreve, podeEsperar };
}

export function buildSupplierQuoteWhatsAppUrl(params: {
  supplierPhone: string;
  supplierName: string;
  partName: string;
  quantity: number;
  veiculo?: Veiculo | null;
}): string {
  const phone = sanitizePhoneForWhatsApp(params.supplierPhone);
  const carParts = params.veiculo
    ? `${params.veiculo.marca} ${params.veiculo.modelo} ${params.veiculo.ano} (Placa ${formatPlacaDisplay(params.veiculo.placa)})`.trim()
    : 'Veículo não informado';

  const msg =
    `Olá ${params.supplierName || 'parceiro'}! Tudo bem?\n` +
    `Preciso de cotação para a seguinte peça:\n` +
    `• Peça: ${params.quantity}x ${params.partName}\n` +
    `• Veículo: ${carParts}\n` +
    `Qual o valor e prazo de entrega?`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

export function buildClientQuoteWhatsAppUrl(params: {
  cliente?: Cliente | null;
  veiculo?: Veiculo | null;
  oficina?: Oficina | null;
  orcamento: Orcamento;
  items: OrcamentoItem[];
}): string {
  const phone = sanitizePhoneForWhatsApp(params.cliente?.telefone || '');
  const summary = calcApprovedQuoteTotals(params.items, params.orcamento.desconto);
  const effectiveItems = summary.hasDecisions ? summary.approvedItems : params.items;
  const totals = summary.hasDecisions ? summary.approvedTotals : summary.allTotals;
  const oficinaNome = params.oficina?.nome || 'OficinaPro';
  const approvalLink = buildApprovalLink(params.orcamento.token);
  const carro = params.veiculo
    ? `${params.veiculo.marca} ${params.veiculo.modelo} ${params.veiculo.ano} (${formatPlacaDisplay(params.veiculo.placa)})`
    : 'Veículo';

  const { defeitos, pecas, maosDeObra } = splitQuoteSections(effectiveItems);
  const pecasComValor = pecas.filter((p) => (Number(p.valor_unitario) || 0) > 0);
  const moComValor = maosDeObra.filter((m) => (Number(m.valor_unitario) || 0) > 0);

  const sections: string[] = [];

  if (defeitos.length > 0) {
    sections.push(
      `*Defeitos identificados:*\n${defeitos
        .map((d) => `• ${d.areaNome}: ${d.defeito}`)
        .join('\n')}`
    );
  }

  if (pecasComValor.length > 0) {
    sections.push(
      `*Peças${summary.hasDecisions ? ' aprovadas' : ''}:*\n${pecasComValor
        .map((p) => {
          const lineTotal = (Number(p.quantidade) || 0) * (Number(p.valor_unitario) || 0);
          return `• ${p.quantidade}x ${p.descricao} — ${formatBRL(lineTotal)}`;
        })
        .join('\n')}`
    );
  }

  if (moComValor.length > 0) {
    sections.push(
      `*Mão de obra${summary.hasDecisions ? ' aprovada' : ''}:*\n${moComValor
        .map((m) => {
          const lineTotal = (Number(m.quantidade) || 0) * (Number(m.valor_unitario) || 0);
          return `• ${m.descricao} — ${formatBRL(lineTotal)}`;
        })
        .join('\n')}`
    );
  }

  const msg =
    `*${summary.hasDecisions ? 'ORÇAMENTO APROVADO' : 'ORÇAMENTO'} — ${oficinaNome}*\n` +
    `Cliente: ${params.cliente?.nome || '-'}\n` +
    `Veículo: ${carro}\n\n` +
    (sections.length > 0 ? `${sections.join('\n\n')}\n\n` : '') +
    `Peças: ${formatBRL(totals.subtotalPecas)}\n` +
    `Mão de obra: ${formatBRL(totals.subtotalMaoDeObra)}\n` +
    (totals.desconto > 0
      ? `${summary.isPartial ? 'Desconto proporcional' : 'Desconto'}: -${formatBRL(totals.desconto)}\n`
      : '') +
    `*${summary.hasDecisions ? 'Total aprovado' : 'Total'}: ${formatBRL(totals.total)}*\n` +
    `Validade: ${params.orcamento.validade_dias} dias` +
    (params.orcamento.observacoes ? `\nObs.: ${params.orcamento.observacoes}` : '') +
    (!summary.hasDecisions && approvalLink
      ? `\n\nPara visualizar e aprovar online, acesse:\n${approvalLink}`
      : '');

  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

export function buildClientApprovalWhatsAppUrl(params: {
  cliente?: Cliente | null;
  veiculo?: Veiculo | null;
  oficina?: Oficina | null;
  orcamento: Orcamento;
  items: OrcamentoItem[];
}): string {
  const phone = sanitizePhoneForWhatsApp(params.cliente?.telefone || '');
  const totals = calcQuoteTotals(params.items, params.orcamento.desconto);
  const oficinaNome = params.oficina?.nome || 'OficinaPro';
  const approvalLink = buildApprovalLink(params.orcamento.token) || '';
  const carro = params.veiculo
    ? `${params.veiculo.marca} ${params.veiculo.modelo} (${formatPlacaDisplay(params.veiculo.placa)})`
    : 'seu veículo';

  const msg =
    `Olá ${params.cliente?.nome || ''}! Aqui é da *${oficinaNome}*.\n` +
    `O orçamento para ${carro} no valor de *${formatBRL(totals.total)}* está pronto.\n\n` +
    `Confira os detalhes (defeitos, peças e mão de obra) e aprove com 1 clique pelo link abaixo:\n${approvalLink}`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

export function buildClientEmailMailtoUrl(params: {
  cliente?: Cliente | null;
  veiculo?: Veiculo | null;
  oficina?: Oficina | null;
  orcamento: Orcamento;
  items: OrcamentoItem[];
}): string {
  const email = params.cliente?.email || '';
  const summary = calcApprovedQuoteTotals(params.items, params.orcamento.desconto);
  const effectiveItems = summary.hasDecisions ? summary.approvedItems : params.items;
  const totals = summary.hasDecisions ? summary.approvedTotals : summary.allTotals;
  const oficinaNome = params.oficina?.nome || 'OficinaPro';
  const placa = formatPlacaDisplay(params.veiculo?.placa);
  const approvalLink = buildApprovalLink(params.orcamento.token);
  const subject = `${summary.hasDecisions ? 'Orçamento Aprovado' : 'Orçamento'} ${placa} — ${oficinaNome}`;

  const { defeitos, pecas, maosDeObra } = splitQuoteSections(effectiveItems);
  const pecasComValor = pecas.filter((p) => (Number(p.valor_unitario) || 0) > 0);
  const moComValor = maosDeObra.filter((m) => (Number(m.valor_unitario) || 0) > 0);

  const detailLines: string[] = [];
  if (defeitos.length > 0) {
    detailLines.push('Defeitos identificados:');
    defeitos.forEach((d) => detailLines.push(`- ${d.areaNome}: ${d.defeito}`));
    detailLines.push('');
  }
  if (pecasComValor.length > 0) {
    detailLines.push(`Peças${summary.hasDecisions ? ' aprovadas' : ''}:`);
    pecasComValor.forEach((p) =>
      detailLines.push(
        `- ${p.quantidade}x ${p.descricao}: ${formatBRL(
          (Number(p.quantidade) || 0) * (Number(p.valor_unitario) || 0)
        )}`
      )
    );
    detailLines.push('');
  }
  if (moComValor.length > 0) {
    detailLines.push(`Mão de obra${summary.hasDecisions ? ' aprovada' : ''}:`);
    moComValor.forEach((m) =>
      detailLines.push(
        `- ${m.descricao}: ${formatBRL(
          (Number(m.quantidade) || 0) * (Number(m.valor_unitario) || 0)
        )}`
      )
    );
    detailLines.push('');
  }

  const body =
    `Olá ${params.cliente?.nome || ''},\n\n` +
    `Segue em anexo o PDF do orçamento para o veículo ${params.veiculo?.marca || ''} ${params.veiculo?.modelo || ''} (${placa}).\n\n` +
    (detailLines.length > 0 ? `${detailLines.join('\n')}` : '') +
    `Resumo:\n` +
    `Peças: ${formatBRL(totals.subtotalPecas)}\n` +
    `Mão de obra: ${formatBRL(totals.subtotalMaoDeObra)}\n` +
    (totals.desconto > 0
      ? `${summary.isPartial ? 'Desconto proporcional' : 'Desconto'}: -${formatBRL(totals.desconto)}\n`
      : '') +
    `${summary.hasDecisions ? 'Total aprovado' : 'Total'}: ${formatBRL(totals.total)}\n` +
    `Validade do orçamento: ${params.orcamento.validade_dias} dias.\n` +
    (!summary.hasDecisions && approvalLink
      ? `\nVocê também pode visualizar e aprovar o orçamento online pelo link:\n${approvalLink}\n`
      : '') +
    `\nQualquer dúvida estamos à disposição!\n` +
    `${oficinaNome}${params.oficina?.telefone ? ` · ${params.oficina.telefone}` : ''}`;

  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildStatusUpdateWhatsAppUrl(params: {
  cliente?: Cliente | null;
  veiculo?: Veiculo | null;
  oficina?: Oficina | null;
  statusLabel: string;
  previsaoIso?: string | null;
  mensagem?: string | null;
  token?: string | null;
}): string {
  const phone = sanitizePhoneForWhatsApp(params.cliente?.telefone || '');
  const oficinaNome = params.oficina?.nome?.trim() || 'OficinaPro';
  const carro = params.veiculo
    ? `${params.veiculo.marca} ${params.veiculo.modelo} (${formatPlacaDisplay(params.veiculo.placa)})`.trim()
    : 'seu veículo';
  const previsaoFmt = formatPrevisaoEntregaBR(params.previsaoIso);
  const trackingLink = buildApprovalLink(params.token);

  const lines: string[] = [
    `Olá ${params.cliente?.nome || ''}! Atualização da *${oficinaNome}* sobre ${carro}:`,
    ``,
    `📌 *Status:* ${params.statusLabel}`,
  ];

  if (previsaoFmt) {
    lines.push(`🕒 *Previsão de entrega:* ${previsaoFmt}`);
  }
  if (params.mensagem && params.mensagem.trim()) {
    lines.push(`💬 *Obs.:* ${params.mensagem.trim()}`);
  }
  if (trackingLink) {
    lines.push(``);
    lines.push(`Acompanhe em tempo real pelo link:\n${trackingLink}`);
  }

  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export const PAYMENT_METHODS: { value: PagamentoForma; label: string }[] = [
  { value: 'pix', label: 'Pix' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'cartao_debito', label: 'Cartão débito' },
  { value: 'cartao_credito', label: 'Cartão crédito' },
  { value: 'transferencia', label: 'Transferência' },
  { value: 'outro', label: 'Outro' },
];

export function getPaymentMethodLabel(forma: PagamentoForma | string): string {
  return PAYMENT_METHODS.find((m) => m.value === forma)?.label || forma;
}

export function formatWarrantyText(
  garantiaDias: number | null | undefined,
  garantiaKm: number | null | undefined
): string {
  const parts: string[] = [];
  if (garantiaDias && garantiaDias > 0) {
    parts.push(`${garantiaDias} ${garantiaDias === 1 ? 'dia' : 'dias'}`);
  }
  if (garantiaKm && garantiaKm > 0) {
    parts.push(formatKm(garantiaKm));
  }
  return parts.join(' ou ');
}

export type DashboardPeriod = 'hoje' | '7dias' | 'mes' | 'ano';

export function getPeriodDateRange(period: DashboardPeriod): { start: Date; end: Date } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let start: Date;

  switch (period) {
    case 'hoje':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
    case '7dias':
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      break;
    case 'ano':
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      break;
    case 'mes':
    default:
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      break;
  }

  return { start, end };
}

export function isIsoInRange(iso: string | null | undefined, start: Date, end: Date): boolean {
  if (!iso) return false;
  // For YYYY-MM-DD date strings (like pago_em), parse in local time midday to avoid timezone shift
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return false;
  return d >= start && d <= end;
}

export function formatRelativeTimeBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSeconds < 60) return 'agora mesmo';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `há ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `há ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ontem';
  if (diffDays < 30) return `há ${diffDays} dias`;

  return formatDateBR(isoDate);
}

