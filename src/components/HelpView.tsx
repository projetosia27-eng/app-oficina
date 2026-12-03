/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, HelpCircle, MessageCircle, PlayCircle, Wrench } from 'lucide-react';

interface HelpViewProps {
  onRestartTutorial: () => void;
}

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Como enviar um orçamento para o cliente?',
    answer:
      'Abra o orçamento e vá para o passo final ("Status/PDF"). Lá você pode tocar em "Enviar link pelo WhatsApp" ou "Copiar link de aprovação". O status muda automaticamente para Orçamento enviado.',
  },
  {
    question: 'Como o cliente aprova o orçamento?',
    answer:
      'O cliente abre o link recebido no celular sem precisar baixar nada ou fazer login. Ele marca caixas de seleção em cada peça ou mão de obra que deseja aprovar e toca em "Aprovar selecionados".',
  },
  {
    question: 'O que significa cada cor de urgência?',
    answer:
      '🔴 Vermelho: Urgente (risco de segurança, prioridade para resolver).\n🟡 Amarelo: Resolver em breve.\n🟢 Verde: Pode esperar.',
  },
  {
    question: 'Como mudar o status do serviço e avisar o cliente?',
    answer:
      'No editor do orçamento (passo "Status/PDF"), use o card "Acompanhamento". Escolha o próximo passo (ex.: Em manutenção, Aguardando peça, Pronto para retirar), defina a previsão de entrega e toque em "Salvar e avisar o cliente" para abrir o WhatsApp.',
  },
  {
    question: 'Como cadastrar uma peça nova e ver o histórico?',
    answer:
      'Ao digitar o nome de uma peça no orçamento, o sistema busca no catálogo. Se for nova, ela é salva automaticamente. Você também pode gerenciar o catálogo de peças na aba "Catálogo" > "Peças" para ver histórico de preços.',
  },
  {
    question: 'Como ver o histórico de um veículo?',
    answer:
      'Na aba "Clientes", selecione a aba "Veículos" e toque em qualquer placa para abrir o histórico completo de serviços e orçamentos anteriores.',
  },
];

export const HelpView: React.FC<HelpViewProps> = ({ onRestartTutorial }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="space-y-6 max-w-3xl mx-auto py-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-orange-500/30 bg-[#181c23] p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">Central de Ajuda</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Tire dúvidas rápidas e relembre como usar todas as funções do OficinaPro.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRestartTutorial}
          className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 text-sm font-bold text-slate-950 hover:bg-orange-400 transition shrink-0"
        >
          <PlayCircle className="h-4 w-4" />
          <span>Ver tutorial de novo</span>
        </button>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-400 px-1">
          Perguntas frequentes
        </h3>

        <div className="space-y-2.5">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={idx}
                className="rounded-2xl border border-slate-800 bg-[#181c23] overflow-hidden transition"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition"
                >
                  <span className="text-sm sm:text-base font-bold text-slate-100 flex items-center gap-2.5">
                    <HelpCircle className="h-4 w-4 text-orange-400 shrink-0" />
                    <span>{item.question}</span>
                  </span>
                  {isOpen ? (
                    <ChevronUp className="h-5 w-5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="h-5 w-5 text-slate-400 shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-slate-800 p-4 text-sm text-slate-300 leading-relaxed whitespace-pre-line bg-[#0f1115]/50">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-5 text-center space-y-2">
        <Wrench className="h-8 w-8 text-orange-400 mx-auto" />
        <h3 className="text-base font-bold text-white">Precisa de suporte técnico?</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Entre em contato com nossa equipe para dúvidas sobre sua assinatura ou melhorias.
        </p>
        <a
          href="https://wa.me/5511999999999?text=Olá,%20preciso%20de%20suporte%20no%20OficinaPro"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 transition"
        >
          <MessageCircle className="h-4 w-4" />
          <span>Falar com o suporte (WhatsApp)</span>
        </a>
      </div>
    </div>
  );
};
