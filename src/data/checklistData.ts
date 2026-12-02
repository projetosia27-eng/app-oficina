import type { AreaId, OrcamentoStatus, Veiculo } from '../types';

export interface CarAreaDefinition {
  id: AreaId;
  nome: string;
  resumo: string;
  defeitosComuns: string[];
}

export const DEFECT_SUGGESTIONS: Record<string, { peca: string; maoDeObra: string }> = {
  // Motor
  'Vazamento de óleo': {
    peca: 'Junta / retentor de vedação',
    maoDeObra: 'Reparo de vazamento de óleo',
  },
  'Correia dentada gasta / trincada': {
    peca: 'Kit correia dentada e tensor',
    maoDeObra: 'Troca da correia dentada',
  },
  'Velas ou bobina com falha': {
    peca: 'Jogo de velas / bobina de ignição',
    maoDeObra: 'Troca de velas / bobina',
  },
  'Superaquecimento / vazamento de água': {
    peca: 'Mangueira / válvula termostática / aditivo',
    maoDeObra: 'Revisão do sistema de arrefecimento',
  },
  'Coxim do motor estourado': {
    peca: 'Coxim do motor',
    maoDeObra: 'Troca do coxim do motor',
  },
  'Filtro de óleo / ar saturado': {
    peca: 'Filtro de óleo e filtro de ar',
    maoDeObra: 'Troca de óleo e filtros',
  },
  'Junta da tampa de válvulas vazando': {
    peca: 'Junta da tampa de válvulas',
    maoDeObra: 'Troca da junta da tampa de válvulas',
  },

  // Freios
  'Pastilha gasta': {
    peca: 'Jogo de pastilhas de freio',
    maoDeObra: 'Troca das pastilhas de freio',
  },
  'Disco empenado ou abaixo da medida': {
    peca: 'Par de discos de freio',
    maoDeObra: 'Troca dos discos de freio',
  },
  'Fluido de freio baixo ou contaminado': {
    peca: 'Fluido de freio DOT 4',
    maoDeObra: 'Sangria e troca do fluido de freio',
  },
  'Ruído ou assobio ao frear': {
    peca: 'Kit pastilhas / limpeza de freio',
    maoDeObra: 'Revisão e limpeza do sistema de freios',
  },
  'Pinça de freio travando': {
    peca: 'Reparo / pinça de freio',
    maoDeObra: 'Manutenção na pinça de freio',
  },
  'Lona / tambor traseiro gasto': {
    peca: 'Jogo de sapatas / tambor traseiro',
    maoDeObra: 'Troca de lonas / freio traseiro',
  },
  'Flexível de freio ressecado': {
    peca: 'Flexível de freio',
    maoDeObra: 'Troca do flexível e sangria',
  },

  // Suspensão
  'Amortecedor vazando ou sem ação': {
    peca: 'Par de amortecedores + kit batente',
    maoDeObra: 'Troca dos amortecedores',
  },
  'Bucha da bandeja estourada': {
    peca: 'Kit buchas da bandeja',
    maoDeObra: 'Troca das buchas da bandeja',
  },
  'Pivô com folga': {
    peca: 'Pivô de suspensão',
    maoDeObra: 'Troca do pivô de suspensão',
  },
  'Bieleta quebrada ou com folga': {
    peca: 'Par de bieletas',
    maoDeObra: 'Troca das bieletas',
  },
  'Mola cansada ou quebrada': {
    peca: 'Par de molas helicoidais',
    maoDeObra: 'Troca das molas de suspensão',
  },
  'Batente / coifa danificada': {
    peca: 'Kit batente e coifa',
    maoDeObra: 'Troca do kit batente e coifa',
  },
  'Coxim do amortecedor ruidoso': {
    peca: 'Coxim superior do amortecedor',
    maoDeObra: 'Troca do coxim do amortecedor',
  },

  // Direção
  'Folga na caixa de direção': {
    peca: 'Reparo / caixa de direção',
    maoDeObra: 'Revisão / troca da caixa de direção',
  },
  'Terminal de direção gasto': {
    peca: 'Terminal de direção',
    maoDeObra: 'Troca do terminal de direção',
  },
  'Barra axial com folga': {
    peca: 'Barra axial de direção',
    maoDeObra: 'Troca da barra axial',
  },
  'Vazamento de fluido hidráulico': {
    peca: 'Mangueira / fluido de direção hidráulica',
    maoDeObra: 'Reparo de vazamento na direção',
  },
  'Bomba de direção ruidosa': {
    peca: 'Bomba da direção hidráulica',
    maoDeObra: 'Troca da bomba de direção',
  },
  'Necessita alinhamento': {
    peca: 'Ajuste de geometria',
    maoDeObra: 'Alinhamento de direção',
  },

  // Elétrica
  'Bateria fraca / não segura carga': {
    peca: 'Bateria automotiva nova',
    maoDeObra: 'Substituição e teste de bateria',
  },
  'Alternador não carrega': {
    peca: 'Regulador / rolamento / alternador',
    maoDeObra: 'Reparo ou troca do alternador',
  },
  'Motor de partida falhando': {
    peca: 'Reparo / bendix / motor de partida',
    maoDeObra: 'Manutenção no motor de partida',
  },
  'Lâmpada / farol queimado': {
    peca: 'Lâmpada automotiva',
    maoDeObra: 'Troca de lâmpada e regulagem',
  },
  'Curto-circuito ou fusível queimado': {
    peca: 'Fusíveis / chicote elétrico',
    maoDeObra: 'Diagnóstico e reparo elétrico',
  },
  'Falha em sensor / injeção eletrônica': {
    peca: 'Sensor / atuador de injeção',
    maoDeObra: 'Diagnóstico com scanner e troca de sensor',
  },

  // Escapamento
  'Silencioso furado ou podre': {
    peca: 'Silencioso traseiro / intermediário',
    maoDeObra: 'Troca do silencioso de escape',
  },
  'Vazamento na junta / coletor': {
    peca: 'Junta do coletor de escape',
    maoDeObra: 'Troca da junta de escapamento',
  },
  'Catalisador entupido ou danificado': {
    peca: 'Catalisador novo',
    maoDeObra: 'Troca do catalisador',
  },
  'Coxim de escape solto ou rompido': {
    peca: 'Jogo de coxins do escapamento',
    maoDeObra: 'Troca dos coxins e fixação',
  },
  'Ruído excessivo no escapamento': {
    peca: 'Tubo / abafador de escape',
    maoDeObra: 'Reparo no sistema de escapamento',
  },
  'Sonda lambda com falha': {
    peca: 'Sonda lambda',
    maoDeObra: 'Troca da sonda lambda',
  },

  // Pneus
  'Pneu careca / no limite TWI': {
    peca: 'Pneu novo',
    maoDeObra: 'Montagem e balanceamento',
  },
  'Desgaste irregular (ombro ou centro)': {
    peca: 'Pneu / bico novo',
    maoDeObra: 'Alinhamento e rodízio de pneus',
  },
  'Furo ou bolha lateral': {
    peca: 'Pneu / reparo',
    maoDeObra: 'Troca / conserto de pneu',
  },
  'Válvula / bico vazando': {
    peca: 'Válvula / bico novo',
    maoDeObra: 'Troca de válvula do pneu',
  },
  'Necessita balanceamento e rodízio': {
    peca: 'Chumbos de balanceamento',
    maoDeObra: 'Balanceamento e rodízio das rodas',
  },

  // Ar-condicionado
  'Gás baixo / não gela': {
    peca: 'Carga de gás R134a + contraste',
    maoDeObra: 'Recarga de gás e teste de estanqueidade',
  },
  'Compressor com ruído ou travado': {
    peca: 'Compressor de ar-condicionado',
    maoDeObra: 'Troca do compressor e carga de gás',
  },
  'Filtro de cabine muito sujo': {
    peca: 'Filtro de cabine (ar-condicionado)',
    maoDeObra: 'Troca do filtro e higienização',
  },
  'Vazamento em mangueira ou condensador': {
    peca: 'Mangueira / condensador de ar',
    maoDeObra: 'Reparo de vazamento e carga de gás',
  },
  'Eletroventilador não arma': {
    peca: 'Eletroventilador / relé',
    maoDeObra: 'Troca do eletroventilador',
  },

  // Câmbio
  'Embreagem patinando ou pedal duro': {
    peca: 'Kit de embreagem novo (platô, disco e rolamento)',
    maoDeObra: 'Troca do kit de embreagem',
  },
  'Dificuldade para engatar marchas': {
    peca: 'Atuador / trambulador / cabos de marcha',
    maoDeObra: 'Reparo no acionamento das marchas',
  },
  'Vazamento de óleo no câmbio': {
    peca: 'Retentor / óleo de câmbio',
    maoDeObra: 'Troca de retentor e óleo do câmbio',
  },
  'Coifa da homocinética rasgada': {
    peca: 'Kit coifa da homocinética + graxa',
    maoDeObra: 'Troca da coifa da homocinética',
  },
  'Junta homocinética estalando': {
    peca: 'Junta homocinética nova',
    maoDeObra: 'Troca da junta homocinética',
  },
  'Atuador / cilindro de embreagem vazando': {
    peca: 'Cilindro / atuador de embreagem',
    maoDeObra: 'Troca do atuador e sangria',
  },
};

export function getDefectDefaults(defeito: string, veiculo?: Veiculo | null): {
  peca: string;
  maoDeObra: string;
} {
  const carSuffix = veiculo
    ? ` (${[veiculo.marca, veiculo.modelo, veiculo.ano].filter(Boolean).join(' ')})`
    : '';
  const preset = DEFECT_SUGGESTIONS[defeito];
  if (preset) {
    return {
      peca: `${preset.peca}${carSuffix}`,
      maoDeObra: preset.maoDeObra,
    };
  }
  return {
    peca: `Peça para ${defeito.toLowerCase()}${carSuffix}`,
    maoDeObra: `Serviço / reparo: ${defeito.toLowerCase()}`,
  };
}

export const CAR_AREAS: CarAreaDefinition[] = [
  {
    id: 'motor',
    nome: 'Motor',
    resumo: 'Correias, velas, vazamentos e arrefecimento',
    defeitosComuns: [
      'Vazamento de óleo',
      'Correia dentada gasta / trincada',
      'Velas ou bobina com falha',
      'Superaquecimento / vazamento de água',
      'Coxim do motor estourado',
      'Filtro de óleo / ar saturado',
      'Junta da tampa de válvulas vazando',
    ],
  },
  {
    id: 'freios',
    nome: 'Freios',
    resumo: 'Pastilhas, discos, fluido e pinças',
    defeitosComuns: [
      'Pastilha gasta',
      'Disco empenado ou abaixo da medida',
      'Fluido de freio baixo ou contaminado',
      'Ruído ou assobio ao frear',
      'Pinça de freio travando',
      'Lona / tambor traseiro gasto',
      'Flexível de freio ressecado',
    ],
  },
  {
    id: 'suspensao',
    nome: 'Suspensão',
    resumo: 'Amortecedores, molas, buchas e pivôs',
    defeitosComuns: [
      'Amortecedor vazando ou sem ação',
      'Bucha da bandeja estourada',
      'Pivô com folga',
      'Bieleta quebrada ou com folga',
      'Mola cansada ou quebrada',
      'Batente / coifa danificada',
      'Coxim do amortecedor ruidoso',
    ],
  },
  {
    id: 'direcao',
    nome: 'Direção',
    resumo: 'Caixa, terminais, barra axial e bomba',
    defeitosComuns: [
      'Folga na caixa de direção',
      'Terminal de direção gasto',
      'Barra axial com folga',
      'Vazamento de fluido hidráulico',
      'Bomba de direção ruidosa',
      'Necessita alinhamento',
    ],
  },
  {
    id: 'eletrica',
    nome: 'Elétrica',
    resumo: 'Bateria, alternador, partida e sensores',
    defeitosComuns: [
      'Bateria fraca / não segura carga',
      'Alternador não carrega',
      'Motor de partida falhando',
      'Lâmpada / farol queimado',
      'Curto-circuito ou fusível queimado',
      'Falha em sensor / injeção eletrônica',
    ],
  },
  {
    id: 'escapamento',
    nome: 'Escapamento',
    resumo: 'Silencioso, catalisador e juntas',
    defeitosComuns: [
      'Silencioso furado ou podre',
      'Vazamento na junta / coletor',
      'Catalisador entupido ou danificado',
      'Coxim de escape solto ou rompido',
      'Ruído excessivo no escapamento',
      'Sonda lambda com falha',
    ],
  },
  {
    id: 'pneus',
    nome: 'Pneus',
    resumo: 'Banda de rodagem, desgaste e válvulas',
    defeitosComuns: [
      'Pneu careca / no limite TWI',
      'Desgaste irregular (ombro ou centro)',
      'Furo ou bolha lateral',
      'Válvula / bico vazando',
      'Necessita balanceamento e rodízio',
    ],
  },
  {
    id: 'ar_condicionado',
    nome: 'Ar-condicionado',
    resumo: 'Gás, compressor, condensador e filtro',
    defeitosComuns: [
      'Gás baixo / não gela',
      'Compressor com ruído ou travado',
      'Filtro de cabine muito sujo',
      'Vazamento em mangueira ou condensador',
      'Eletroventilador não arma',
    ],
  },
  {
    id: 'cambio',
    nome: 'Câmbio',
    resumo: 'Embreagem, marchas, óleo e homocinética',
    defeitosComuns: [
      'Embreagem patinando ou pedal duro',
      'Dificuldade para engatar marchas',
      'Vazamento de óleo no câmbio',
      'Coifa da homocinética rasgada',
      'Junta homocinética estalando',
      'Atuador / cilindro de embreagem vazando',
    ],
  },
];

export const AREA_MAP: Record<string, CarAreaDefinition> = Object.fromEntries(
  CAR_AREAS.map((area) => [area.id, area])
);

export interface StatusInfo {
  value: OrcamentoStatus;
  label: string;
  colorClass: string;
  dotClass: string;
  badgeClass: string;
}

export const STATUS_OPTIONS: StatusInfo[] = [
  {
    value: 'rascunho',
    label: 'Rascunho',
    colorClass: 'text-slate-300',
    dotClass: 'bg-slate-400',
    badgeClass: 'border-slate-600/60 bg-slate-700/40 text-slate-200',
  },
  {
    value: 'enviado',
    label: 'Orçamento enviado',
    colorClass: 'text-sky-300',
    dotClass: 'bg-sky-400',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  {
    value: 'aprovado',
    label: 'Orçamento aprovado',
    colorClass: 'text-emerald-300',
    dotClass: 'bg-emerald-400',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  {
    value: 'recusado',
    label: 'Orçamento recusado',
    colorClass: 'text-red-300',
    dotClass: 'bg-red-400',
    badgeClass: 'border-red-500/40 bg-red-500/15 text-red-300',
  },
  {
    value: 'aguardando_peca',
    label: 'Aguardando peça',
    colorClass: 'text-amber-300',
    dotClass: 'bg-amber-400',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  {
    value: 'em_manutencao',
    label: 'Em manutenção',
    colorClass: 'text-orange-300',
    dotClass: 'bg-orange-400',
    badgeClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  },
  {
    value: 'pronto_retirada',
    label: 'Pronto para retirar',
    colorClass: 'text-teal-300',
    dotClass: 'bg-teal-400',
    badgeClass: 'border-teal-500/40 bg-teal-500/15 text-teal-300',
  },
  {
    value: 'finalizado',
    label: 'Finalizado (entregue)',
    colorClass: 'text-lime-300',
    dotClass: 'bg-lime-400',
    badgeClass: 'border-lime-500/40 bg-lime-500/15 text-lime-300',
  },
];

export function getStatusInfo(status: OrcamentoStatus | string): StatusInfo {
  return (
    STATUS_OPTIONS.find((s) => s.value === status) || {
      value: status as OrcamentoStatus,
      label: status,
      colorClass: 'text-slate-300',
      dotClass: 'bg-slate-400',
      badgeClass: 'border-slate-600/60 bg-slate-700/40 text-slate-200',
    }
  );
}
