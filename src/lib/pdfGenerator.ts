import { jsPDF } from 'jspdf';
import { AREA_MAP, getStatusInfo } from '../data/checklistData';
import type { Cliente, Oficina, Orcamento, OrcamentoItem, Veiculo } from '../types';
import {
  buildApprovalLink,
  calcApprovedQuoteTotals,
  formatBRL,
  formatDateBR,
  formatKm,
  formatPlacaDisplay,
  formatPrevisaoEntregaBR,
  formatWarrantyText,
  groupItemsByDefect,
} from './formatters';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface GenerateQuotePdfParams {
  oficina: Oficina | null;
  cliente: Cliente | null;
  veiculo: Veiculo | null;
  orcamento: Orcamento;
  items: OrcamentoItem[];
  onlyApproved?: boolean;
}

export async function generateQuotePdfBlob(params: GenerateQuotePdfParams): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const { oficina, cliente, veiculo, orcamento, items, onlyApproved } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  let y = 14;

  // Cabeçalho escuro com barra laranja
  doc.setFillColor(15, 17, 21);
  doc.rect(0, 0, pageWidth, 40, 'F');
  doc.setFillColor(249, 115, 22);
  doc.rect(0, 38.5, pageWidth, 1.5, 'F');

  let textStartX = margin;
  if (oficina?.logo_url) {
    const logoData = await loadImageAsDataUrl(oficina.logo_url);
    if (logoData) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin, 7, 24, 24, 2, 2, 'F');
        doc.addImage(logoData, margin + 1, 8, 22, 22, undefined, 'FAST');
        textStartX = margin + 28;
      } catch {
        // Segue sem logo
      }
    }
  }

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(oficina?.nome || 'Minha Oficina', textStartX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const oficinaLinhas: string[] = [];
  const docFiscal = oficina?.documento || oficina?.cnpj_cpf;
  if (docFiscal) oficinaLinhas.push(`CPF/CNPJ: ${docFiscal}`);
  if (oficina?.telefone || oficina?.email) {
    oficinaLinhas.push([oficina.telefone, oficina.email].filter(Boolean).join('  |  '));
  }
  if (oficina?.endereco) oficinaLinhas.push(oficina.endereco);
  oficinaLinhas.slice(0, 3).forEach((line, idx) => {
    doc.text(line, textStartX, 20 + idx * 4.5);
  });

  // Bloco direito: número e data
  doc.setTextColor(249, 115, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(onlyApproved ? 'ORDEM DE SERVIÇO' : 'ORÇAMENTO', pageWidth - margin, 13, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  const shortCode = orcamento.id.slice(0, 8).toUpperCase();
  const statusLabel = getStatusInfo(orcamento.status).label;
  doc.text(`Nº ${shortCode}`, pageWidth - margin, 19, { align: 'right' });
  doc.text(`Emissão: ${formatDateBR(orcamento.criado_em)}`, pageWidth - margin, 23.5, {
    align: 'right',
  });
  doc.text(`Validade: ${orcamento.validade_dias} dias`, pageWidth - margin, 28, {
    align: 'right',
  });
  doc.text(`Status: ${statusLabel}`, pageWidth - margin, 32.5, { align: 'right' });

  y = 46;

  // Dados do Cliente e Veículo (2 colunas)
  const colW = (contentWidth - 4) / 2;
  const kmEntrada =
    orcamento.km !== null && orcamento.km !== undefined && Number(orcamento.km) > 0
      ? Number(orcamento.km)
      : null;
  const kmSaida =
    orcamento.km_saida !== null &&
    orcamento.km_saida !== undefined &&
    Number(orcamento.km_saida) > 0
      ? Number(orcamento.km_saida)
      : null;
  const warrantyText = formatWarrantyText(orcamento.garantia_dias, orcamento.garantia_km);
  const dataEntrada = veiculo?.data_entrada || null;
  const mecanicoResp = veiculo?.mecanico_responsavel?.trim() || null;
  const infoRowCount =
    (kmEntrada !== null ? 1 : 0) +
    (kmSaida !== null ? 1 : 0) +
    (dataEntrada ? 1 : 0) +
    (mecanicoResp ? 1 : 0) +
    (warrantyText ? 1 : 0);
  const cardH = Math.max(24, 21 + infoRowCount * 4.5);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, colW, cardH, 2, 2, 'FD');
  doc.roundedRect(margin + colW + 4, y, colW, cardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(234, 88, 12);
  doc.text('CLIENTE', margin + 3, y + 5.5);
  doc.text('VEÍCULO', margin + colW + 7, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(cliente?.nome || 'Cliente não informado', margin + 3, y + 11);
  doc.text(
    `${veiculo?.marca || ''} ${veiculo?.modelo || 'Veículo'}`.trim(),
    margin + colW + 7,
    y + 11
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tel: ${cliente?.telefone || '-'}`, margin + 3, y + 16.5);
  doc.text(`E-mail: ${cliente?.email || '-'}`, margin + 3, y + 21);

  doc.text(
    `Placa: ${formatPlacaDisplay(veiculo?.placa)}   |   Ano: ${veiculo?.ano || '-'}`,
    margin + colW + 7,
    y + 16.5
  );
  let vehY = y + 16.5;
  if (kmEntrada !== null) {
    vehY += 4.5;
    doc.text(`Km na entrada: ${formatKm(kmEntrada)}`, margin + colW + 7, vehY);
  }
  if (kmSaida !== null) {
    vehY += 4.5;
    doc.text(`Km na entrega: ${formatKm(kmSaida)}`, margin + colW + 7, vehY);
  }
  if (dataEntrada) {
    vehY += 4.5;
    doc.text(`Entrada na oficina: ${formatDateBR(dataEntrada)}`, margin + colW + 7, vehY);
  }
  if (mecanicoResp) {
    vehY += 4.5;
    doc.text(`Mecânico: ${mecanicoResp}`, margin + colW + 7, vehY);
  }
  if (warrantyText) {
    vehY += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(`Garantia: ${warrantyText}`, margin + colW + 7, vehY);
  }

  y += cardH + 5;

  if (onlyApproved && orcamento.previsao_entrega) {
    const previsaoFmt = formatPrevisaoEntregaBR(orcamento.previsao_entrega);
    if (previsaoFmt) {
      doc.setFillColor(255, 247, 237);
      doc.setDrawColor(253, 186, 116);
      doc.roundedRect(margin, y, contentWidth, 9, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(194, 65, 12);
      doc.text(`PREVISÃO DE ENTREGA: ${previsaoFmt}`, margin + 3.5, y + 6);
      y += 13;
    }
  }

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 26) {
      doc.addPage();
      y = 16;
    }
  };

  // Seção "Defeitos relatados pelo cliente" (PDF e Ordem de Serviço)
  const relatoTexto = (orcamento.relato_cliente || '').trim();
  if (relatoTexto) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const relatoLines = doc.splitTextToSize(relatoTexto, contentWidth - 7) as string[];
    const lineH = 4.3;
    const headerH = 8.5;
    const paddingBottom = 3.5;
    const totalBoxH = headerH + relatoLines.length * lineH + paddingBottom;

    if (y + totalBoxH <= pageHeight - 26) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, y, contentWidth, totalBoxH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(234, 88, 12);
      doc.text('DEFEITOS RELATADOS PELO CLIENTE', margin + 3.5, y + 5.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(relatoLines, margin + 3.5, y + 10.2);

      y += totalBoxH + 5;
    } else {
      ensureSpace(16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(234, 88, 12);
      doc.text('DEFEITOS RELATADOS PELO CLIENTE', margin + 3.5, y + 5);
      y += 9;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      relatoLines.forEach((line) => {
        ensureSpace(lineH + 2);
        doc.text(line, margin + 3.5, y);
        y += lineH;
      });
      y += 4;
    }
  }

  const approvalSummary = calcApprovedQuoteTotals(items, orcamento.desconto);
  const hasDecisions = approvalSummary.hasDecisions;

  const activeItems = onlyApproved ? approvalSummary.approvedItems : items;
  const defectGroups = groupItemsByDefect(activeItems);
  const pecasVisiveis = onlyApproved
    ? activeItems.filter((p) => p.tipo === 'peca')
    : activeItems.filter(
        (p) =>
          p.tipo === 'peca' &&
          ((hasDecisions && p.decisao === 'aprovado') || (Number(p.valor_unitario) || 0) > 0)
      );
  const moVisiveis = onlyApproved
    ? activeItems.filter((m) => m.tipo === 'mao_de_obra')
    : activeItems.filter(
        (m) =>
          m.tipo === 'mao_de_obra' &&
          ((hasDecisions && m.decisao === 'aprovado') || (Number(m.valor_unitario) || 0) > 0)
      );

  // 1) SEÇÃO DEFEITOS (com bolinha colorida de urgência)
  if (defectGroups.length > 0) {
    ensureSpace(14 + defectGroups.length * 5.2);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    const boxH = 9 + defectGroups.length * 5.2;
    doc.roundedRect(margin, y, contentWidth, boxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(234, 88, 12);
    doc.text(
      onlyApproved ? 'DEFEITOS APROVADOS NA ORDEM DE SERVIÇO' : 'DEFEITOS IDENTIFICADOS NO CHECKLIST',
      margin + 3.5,
      y + 5.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    defectGroups.forEach((dg, idx) => {
      const rowY = y + 10.6 + idx * 5.2;
      if (dg.urgencia === 'vermelho') {
        doc.setFillColor(239, 68, 68);
      } else if (dg.urgencia === 'verde') {
        doc.setFillColor(16, 185, 129);
      } else {
        doc.setFillColor(245, 158, 11);
      }
      doc.circle(margin + 5, rowY - 1, 1.3, 'F');

      const urgLabel =
        dg.urgencia === 'vermelho'
          ? '[Urgente]'
          : dg.urgencia === 'verde'
          ? '[Pode esperar]'
          : '[Em breve]';

      const originalGroupItems = items.filter(
        (it) => it.area_do_carro === dg.areaId && (it.defeito || '').trim() === dg.defeito
      );
      const approvedCnt = originalGroupItems.filter((i) => i.decisao === 'aprovado').length;
      const partialNote =
        approvedCnt > 0 && approvedCnt < originalGroupItems.length
          ? ' (Aprovação parcial)'
          : !onlyApproved && hasDecisions && approvedCnt === 0
          ? ' (Não aprovado)'
          : '';

      if (!onlyApproved && hasDecisions && approvedCnt === 0) {
        doc.setTextColor(148, 163, 184);
      } else {
        doc.setTextColor(30, 41, 59);
      }
      doc.text(
        `${dg.areaName}: ${dg.defeito} ${urgLabel}${partialNote}`,
        margin + 8.5,
        rowY
      );
    });
    y += boxH + 5;
  }

  const renderSectionTable = (
    sectionTitle: string,
    sectionRows: OrcamentoItem[],
    accentRgb: [number, number, number]
  ) => {
    if (sectionRows.length === 0) return;
    ensureSpace(18);

    const drawHeader = () => {
      doc.setFillColor(30, 34, 43);
      doc.rect(margin, y, contentWidth, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.text(sectionTitle, margin + 3, y + 5.3);
      doc.setTextColor(226, 232, 240);
      doc.text('QTD', margin + 124, y + 5.3, { align: 'right' });
      doc.text('UNITÁRIO', margin + 152, y + 5.3, { align: 'right' });
      doc.text('TOTAL', pageWidth - margin - 3, y + 5.3, { align: 'right' });
      y += 8;
    };

    drawHeader();

    sectionRows.forEach((item, index) => {
      const areaName = AREA_MAP[item.area_do_carro]?.nome || 'Geral';
      const decisao = item.decisao || 'pendente';
      const isExcludedByClient = hasDecisions && decisao !== 'aprovado';
      const decisaoLabel =
        decisao === 'aprovado'
          ? 'Aprovado'
          : decisao === 'recusado'
          ? 'Recusado (não somado)'
          : hasDecisions
          ? 'Pendente (não somado)'
          : 'Pendente';
      const descLines = doc.splitTextToSize(item.descricao || '-', 102) as string[];
      const rowHeight = Math.max(10.5, descLines.length * 4.2 + 5.5);

      ensureSpace(rowHeight + 4);
      if (y === 16) drawHeader();

      if (index % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      if (isExcludedByClient) {
        doc.setTextColor(148, 163, 184);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(descLines, margin + 3, y + 4.8);

      const metaY = y + 4.8 + descLines.length * 4.1;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(`${areaName}  |  Status:`, margin + 3, metaY);

      const prefixWidth = doc.getTextWidth(`${areaName}  |  Status: `);
      doc.setFont('helvetica', 'bold');
      if (decisao === 'aprovado') {
        doc.setTextColor(5, 150, 105);
      } else if (decisao === 'recusado') {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(100, 116, 139);
      }
      doc.text(decisaoLabel, margin + 3 + prefixWidth, metaY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      if (isExcludedByClient) {
        doc.setTextColor(148, 163, 184);
      } else {
        doc.setTextColor(30, 41, 59);
      }
      doc.text(String(item.quantidade), margin + 124, y + 5.2, { align: 'right' });
      doc.text(formatBRL(item.valor_unitario), margin + 152, y + 5.2, { align: 'right' });

      const lineTotal = (Number(item.quantidade) || 0) * (Number(item.valor_unitario) || 0);
      const formattedLineTotal = formatBRL(lineTotal);
      doc.setFont('helvetica', 'bold');
      doc.text(formattedLineTotal, pageWidth - margin - 3, y + 5.2, { align: 'right' });
      if (isExcludedByClient) {
        const valW = doc.getTextWidth(formattedLineTotal);
        doc.setDrawColor(148, 163, 184);
        doc.line(
          pageWidth - margin - 3 - valW,
          y + 4.2,
          pageWidth - margin - 3,
          y + 4.2
        );
      }

      y += rowHeight;
    });

    y += 5;
  };

  if (pecasVisiveis.length === 0 && moVisiveis.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      onlyApproved
        ? 'Nenhuma linha aprovada pelo cliente até o momento.'
        : 'Nenhum item com valor lançado neste orçamento.',
      margin + 3,
      y + 5
    );
    y += 12;
  } else {
    renderSectionTable('PEÇAS', pecasVisiveis, [249, 115, 22]);
    renderSectionTable('MÃO DE OBRA / SERVIÇOS', moVisiveis, [45, 212, 191]);
  }

  y += 2;
  ensureSpace(52);

  // Totais (considera apenas itens aprovados quando o cliente já decidiu os itens)
  const useApprovedTotals = Boolean(onlyApproved || hasDecisions);
  const totals = useApprovedTotals ? approvalSummary.approvedTotals : approvalSummary.allTotals;
  const showOriginalReference =
    !onlyApproved && hasDecisions && approvalSummary.isPartial;

  const summaryW = 82;
  const summaryX = pageWidth - margin - summaryW;
  const boxHeight = (totals.desconto > 0 ? 31 : 25) + (showOriginalReference ? 5 : 0);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(summaryX, y, summaryW, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(useApprovedTotals ? 'Peças aprovadas:' : 'Subtotal Peças:', summaryX + 4, y + 6);
  doc.text(formatBRL(totals.subtotalPecas), pageWidth - margin - 4, y + 6, { align: 'right' });

  doc.text(
    useApprovedTotals ? 'Mão de obra aprovada:' : 'Subtotal Mão de Obra:',
    summaryX + 4,
    y + 11.5
  );
  doc.text(formatBRL(totals.subtotalMaoDeObra), pageWidth - margin - 4, y + 11.5, {
    align: 'right',
  });

  let totalY = y + 19;
  if (totals.desconto > 0) {
    doc.setTextColor(220, 38, 38);
    doc.text(
      useApprovedTotals && approvalSummary.isPartial ? 'Desc. Proporcional:' : 'Desconto:',
      summaryX + 4,
      y + 17
    );
    doc.text(`- ${formatBRL(totals.desconto)}`, pageWidth - margin - 4, y + 17, {
      align: 'right',
    });
    totalY = y + 25;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(summaryX + 3, totalY - 4.5, pageWidth - margin - 3, totalY - 4.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    onlyApproved ? 'TOTAL OS:' : hasDecisions ? 'TOTAL APROVADO:' : 'TOTAL:',
    summaryX + 4,
    totalY
  );
  doc.setTextColor(234, 88, 12);
  doc.text(formatBRL(totals.total), pageWidth - margin - 4, totalY, { align: 'right' });

  if (showOriginalReference) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Orçado inicial: ${formatBRL(approvalSummary.allTotals.total)}`,
      pageWidth - margin - 4,
      totalY + 4.8,
      { align: 'right' }
    );
  }

  // Observações no lado esquerdo
  if (orcamento.observacoes && orcamento.observacoes.trim()) {
    const obsWidth = contentWidth - summaryW - 6;
    const obsLines = doc.splitTextToSize(orcamento.observacoes.trim(), obsWidth - 6) as string[];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(234, 88, 12);
    doc.text('OBSERVAÇÕES', margin, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(obsLines, margin, y + 10);
  }

  // Link de aprovação online no rodapé
  const approvalLink = buildApprovalLink(orcamento.token);
  if (approvalLink) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(234, 88, 12);
    doc.text('Aprovação online do cliente:', margin, pageHeight - 19);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(37, 99, 235);
    doc.textWithLink(approvalLink, margin, pageHeight - 14.8, { url: approvalLink });
  }

  // Rodapé
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Orçamento válido por ${orcamento.validade_dias} dias a partir de ${formatDateBR(orcamento.criado_em)}. Valores sujeitos a confirmação de estoque.`,
    pageWidth / 2,
    pageHeight - 8,
    { align: 'center' }
  );

  const placaSlug = formatPlacaDisplay(veiculo?.placa).replace(/[^A-Z0-9]/gi, '') || 'veiculo';
  const fileName = `orcamento-${placaSlug}-${shortCode}.pdf`;
  const blob = doc.output('blob');
  return { blob, fileName };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
