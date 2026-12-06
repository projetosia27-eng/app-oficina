export type OrcamentoStatus =
  | 'rascunho'
  | 'enviado'
  | 'aprovado'
  | 'recusado'
  | 'aguardando_peca'
  | 'em_manutencao'
  | 'pronto_retirada'
  | 'finalizado';

export interface OrcamentoStatusHist {
  id?: string;
  orcamento_id?: string;
  status: OrcamentoStatus;
  mensagem?: string | null;
  criado_em: string;
}

export type ItemTipo = 'peca' | 'mao_de_obra';

export type AreaId =
  | 'motor'
  | 'freios'
  | 'suspensao'
  | 'direcao'
  | 'eletrica'
  | 'escapamento'
  | 'pneus'
  | 'ar_condicionado'
  | 'cambio';

export interface Oficina {
  id: string;
  user_id: string;
  nome: string;
  logo_url: string | null;
  telefone: string;
  email: string;
  documento: string | null;
  endereco: string;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cnpj_cpf?: string | null;
  tutorial_visto?: boolean;
}

export interface Cliente {
  id: string;
  user_id: string;
  nome: string;
  telefone: string;
  email: string;
}

export interface Veiculo {
  id: string;
  user_id: string;
  cliente_id: string;
  placa: string;
  marca: string;
  modelo: string;
  ano: number;
  km: number;
  data_entrada?: string | null;
  mecanico_responsavel?: string | null;
}

export interface Peca {
  id: string;
  user_id: string;
  nome: string;
  codigo?: string | null;
}

export interface HistoricoPreco {
  id: string;
  peca_id: string;
  peca: string;
  fornecedor_id?: string | null;
  fornecedor?: string | null;
  custo_unitario: number;
  valor_unitario: number;
  quantidade: number;
  criado_em: string;
}

export interface HistoricoVeiculo {
  id: string;
  veiculo_id: string;
  orcamento_id: string;
  km: number;
  data_servico: string;
  tipo: ItemTipo;
  item: string;
  area_do_carro: string;
  defeito: string;
  quantidade: number;
  valor_unitario: number;
}

export type KmEvento = 'entrada' | 'saida' | 'retorno' | 'manual';

export interface VeiculoKmHist {
  id: string;
  veiculo_id: string;
  orcamento_id?: string | null;
  km: number;
  evento: KmEvento;
  foto_path?: string | null;
  observacao?: string | null;
  criado_em: string;
}

export type PagamentoForma =
  | 'pix'
  | 'dinheiro'
  | 'cartao_debito'
  | 'cartao_credito'
  | 'transferencia'
  | 'outro';

export interface Pagamento {
  id: string;
  orcamento_id: string;
  valor: number;
  forma: PagamentoForma;
  pago_em: string;
  observacao?: string | null;
}

export interface OrcamentoResumoView {
  orcamento_id: string;
  status: OrcamentoStatus;
  cliente: string;
  placa: string;
  marca: string;
  modelo: string;
  criado_em: string;
  aprovado_em: string | null;
  previsao_entrega: string | null;
  km: number | null;
  km_saida: number | null;
  garantia_dias: number | null;
  garantia_km: number | null;
  subtotal: number;
  total_orcado: number;
  subtotal_aprovado: number;
  total_aprovado: number;
  custo_aprovado: number;
  pecas_sem_custo: number;
  recebido: number;
  entrega_em: string | null;
}

export interface OrcamentoKmPublico {
  km_entrada: number | null;
  km_saida: number | null;
  garantia_dias: number | null;
  garantia_km: number | null;
  relato_cliente?: string | null;
}

export interface Orcamento {
  id: string;
  user_id: string;
  cliente_id: string;
  veiculo_id: string;
  status: OrcamentoStatus;
  desconto: number;
  validade_dias: number;
  observacoes: string;
  criado_em: string;
  token?: string | null;
  aprovado_em?: string | null;
  previsao_entrega?: string | null;
  km?: number | null;
  km_saida?: number | null;
  garantia_dias?: number | null;
  garantia_km?: number | null;
  relato_cliente?: string | null;
  // Joins opcionais no front
  clientes?: Cliente | null;
  veiculos?: Veiculo | null;
  orcamento_itens?: OrcamentoItem[];
}

export type PecaPedidoStatus = 'nao_pedida' | 'pedida' | 'chegou' | 'entregue';

export interface OrcamentoItem {
  id: string;
  orcamento_id: string;
  area_do_carro: string;
  defeito: string;
  descricao: string;
  tipo: ItemTipo;
  quantidade: number;
  valor_unitario: number;
  peca_id?: string | null;
  custo_unitario?: number | null;
  fornecedor_id?: string | null;
  urgencia?: 'vermelho' | 'amarelo' | 'verde';
  decisao?: 'pendente' | 'aprovado' | 'recusado';
  peca_status?: PecaPedidoStatus | null;
  peca_pedida_em?: string | null;
  peca_chegou_em?: string | null;
}

export interface Fornecedor {
  id: string;
  user_id: string;
  nome: string;
  telefone: string;
  especialidade: string;
}

export interface ServicoPadrao {
  id: string;
  user_id: string;
  nome: string;
  valor: number;
}

export interface DefeitoPersonalizado {
  id: string;
  user_id: string;
  area: AreaId | string;
  nome: string;
}

export type NotificacaoTipo = 'visualizado' | 'aprovado' | 'recusado';

export interface Notificacao {
  id: string;
  user_id?: string;
  tipo: NotificacaoTipo;
  titulo: string;
  mensagem: string;
  detalhe?: string | null;
  valor?: number | null;
  orcamento_id: string | null;
  lida: boolean;
  criado_em: string;
}

export type AppTab =
  | 'inicio'
  | 'clientes'
  | 'catalogo'
  | 'oficina'
  | 'notificacoes';
