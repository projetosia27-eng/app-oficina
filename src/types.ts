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
  // Joins opcionais no front
  clientes?: Cliente | null;
  veiculos?: Veiculo | null;
  orcamento_itens?: OrcamentoItem[];
}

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

export type AppTab =
  | 'inicio'
  | 'clientes'
  | 'catalogo'
  | 'oficina';
