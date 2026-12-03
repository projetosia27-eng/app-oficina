/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ArrowRight, Building2, CheckCircle2, ClipboardList, Send, ShieldCheck, Wrench, X } from 'lucide-react';

interface TutorialModalProps {
  onComplete: () => Promise<void>;
}

const SLIDES = [
  {
    title: 'Bem-vindo ao OficinaPro',
    subtitle: 'Faça orçamentos profissionais em minutos, direto do celular.',
    desc: 'Sem burocracia, pensado para mecânicos que precisam de agilidade mesmo com as mãos na graxa.',
    icon: Wrench,
    badge: 'Início rápido',
  },
  {
    title: 'Configure sua oficina',
    subtitle: 'Nome, logo e endereço no seu PDF e link.',
    desc: 'Personalize seus dados na aba "Minha oficina" para passar confiança profissional aos seus clientes.',
    icon: Building2,
    badge: 'Profissionalismo',
  },
  {
    title: 'Monte o orçamento',
    subtitle: 'Checklist visual, peças e urgência.',
    desc: 'Toque na parte do carro, marque os defeitos, escolha a cor de urgência e informe peças e mão de obra facilmente.',
    icon: ClipboardList,
    badge: 'Praticidade',
  },
  {
    title: 'Envie e o cliente aprova',
    subtitle: 'Aprovação online por item com 1 clique.',
    desc: 'O cliente abre o link sem senha, escolhe quais itens deseja aprovar e você recebe a resposta na hora.',
    icon: Send,
    badge: 'Transparência',
  },
  {
    title: 'Acompanhe o serviço',
    subtitle: 'Status em tempo real e previsão de entrega.',
    desc: 'Atualize se o carro está em manutenção, aguardando peça ou pronto, com aviso automático e histórico completo.',
    icon: ShieldCheck,
    badge: 'Controle total',
  },
];

export const TutorialModal: React.FC<TutorialModalProps> = ({ onComplete }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [finishing, setFinishing] = useState(false);

  const slide = SLIDES[currentIndex];
  const Icon = slide.icon;
  const isLast = currentIndex === SLIDES.length - 1;

  const handleNext = async () => {
    if (isLast) {
      setFinishing(true);
      await onComplete();
    } else {
      setCurrentIndex((i) => i + 1);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-lg rounded-3xl border border-slate-700 bg-[#181c23] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-500/15 px-3 py-1 text-xs font-bold text-orange-400">
            {slide.badge}
          </span>
          <button
            type="button"
            onClick={onComplete}
            disabled={finishing}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="text-center space-y-4 py-4">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 shadow-lg shadow-orange-500/10">
            <Icon className="h-10 w-10" />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {slide.title}
            </h2>
            <p className="text-base font-semibold text-orange-300">{slide.subtitle}</p>
            <p className="text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
              {slide.desc}
            </p>
          </div>
        </div>

        {/* Pontinhos de progresso */}
        <div className="flex items-center justify-center gap-2">
          {SLIDES.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              aria-label={`Ir para slide ${idx + 1}`}
              className={`h-2.5 rounded-full transition-all ${
                currentIndex === idx ? 'w-8 bg-orange-500' : 'w-2.5 bg-slate-700 hover:bg-slate-600'
              }`}
            />
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            disabled={finishing}
            onClick={onComplete}
            className="min-h-[50px] rounded-2xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-300 hover:bg-slate-700"
          >
            Pular tutorial
          </button>
          <button
            type="button"
            disabled={finishing}
            onClick={handleNext}
            className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition"
          >
            <span>{isLast ? 'Começar a usar' : 'Próximo'}</span>
            {!isLast && <ArrowRight className="h-4 w-4 stroke-[2.5]" />}
            {isLast && <CheckCircle2 className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </div>
  );
};
