/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, List, Plus, Search, X } from 'lucide-react';
import {
  getModelsForBrand,
  normalizeCatalogText,
  resolveCanonicalBrand,
  searchModelsAcrossBrands,
  VEHICLE_BRANDS,
} from '../lib/vehicleCatalog';

interface VehicleBrandModelFieldsProps {
  marca: string;
  onChangeMarca: (marca: string) => void;
  modelo: string;
  onChangeModelo: (modelo: string) => void;
  variant?: 'modal' | 'inline';
  requiredModelo?: boolean;
}

export const VehicleBrandModelFields: React.FC<VehicleBrandModelFieldsProps> = ({
  marca,
  onChangeMarca,
  modelo,
  onChangeModelo,
  variant = 'modal',
  requiredModelo = true,
}) => {
  const [brandSheetOpen, setBrandSheetOpen] = useState(false);
  const [brandSearch, setBrandSearch] = useState('');
  const [customBrandMode, setCustomBrandMode] = useState(false);

  const [modelListOpen, setModelListOpen] = useState(false);
  const modelBoxRef = useRef<HTMLDivElement | null>(null);
  const brandSearchInputRef = useRef<HTMLInputElement | null>(null);

  const isInline = variant === 'inline';
  const fieldBg = isInline ? 'bg-[#181c23]' : 'bg-[#0f1115]';
  const fieldHeight = isInline ? 'min-h-[48px]' : 'min-h-[50px]';

  const canonicalBrand = useMemo(() => resolveCanonicalBrand(marca), [marca]);

  const brandModels = useMemo(() => getModelsForBrand(marca), [marca]);

  // Se já existe uma marca digitada que não está na lista padrão, mantém visível no botão normalmente
  useEffect(() => {
    if (!brandSheetOpen) {
      setBrandSearch('');
    } else {
      const t = window.setTimeout(() => {
        brandSearchInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [brandSheetOpen]);

  // Fecha sugestões do modelo ao clicar/tocar fora
  useEffect(() => {
    if (!modelListOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (modelBoxRef.current && !modelBoxRef.current.contains(e.target as Node)) {
        setModelListOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [modelListOpen]);

  const filteredBrands = useMemo(() => {
    const q = normalizeCatalogText(brandSearch);
    const list = VEHICLE_BRANDS.filter((b) => {
      if (!q) return true;
      if (normalizeCatalogText(b.name).includes(q)) return true;
      return Boolean(b.aliases?.some((a) => normalizeCatalogText(a).includes(q)));
    });
    return list;
  }, [brandSearch]);

  const popularBrands = useMemo(
    () => VEHICLE_BRANDS.filter((b) => b.popular),
    []
  );

  const alphabeticalBrands = useMemo(
    () => [...filteredBrands].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [filteredBrands]
  );

  const modelSuggestions = useMemo(() => {
    const q = normalizeCatalogText(modelo);

    if (brandModels.length > 0) {
      // Se o campo está vazio ou exatamente igual a um modelo da lista, mostra todos para facilitar troca
      const isExactBrandModel = brandModels.some(
        (m) => normalizeCatalogText(m) === q
      );
      const filtered =
        !q || isExactBrandModel
          ? brandModels
          : brandModels.filter((m) => normalizeCatalogText(m).includes(q));

      return {
        mode: 'by-brand' as const,
        brandLabel: canonicalBrand || marca.trim(),
        items: filtered.map((m) => ({ model: m, brand: canonicalBrand || marca.trim() })),
      };
    }

    // Sem marca selecionada (ou marca customizada sem lista): busca global por modelo
    const globalMatches = searchModelsAcrossBrands(modelo, 24);
    return {
      mode: 'global' as const,
      brandLabel: '',
      items: globalMatches,
    };
  }, [brandModels, canonicalBrand, marca, modelo]);

  const handleSelectBrand = (nextBrand: string) => {
    onChangeMarca(nextBrand);
    setCustomBrandMode(false);
    setBrandSheetOpen(false);
    setModelListOpen(true);
  };

  const handleSelectModelSuggestion = (item: { brand: string; model: string }) => {
    onChangeModelo(item.model);
    if (!marca.trim() && item.brand) {
      onChangeMarca(item.brand);
    }
    setModelListOpen(false);
  };

  return (
    <div className="space-y-3">
      {/* CAMPO MARCA */}
      <div>
        {!isInline && (
          <label className="block text-sm font-semibold text-slate-200 mb-1.5">
            Marca
          </label>
        )}

        {customBrandMode ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={marca}
              onChange={(e) => onChangeMarca(e.target.value)}
              placeholder="Digite a marca do veículo"
              className={`flex-1 min-w-0 ${fieldHeight} rounded-xl border border-slate-700 ${fieldBg} px-3.5 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none`}
            />
            <button
              type="button"
              onClick={() => {
                setCustomBrandMode(false);
                setBrandSheetOpen(true);
              }}
              className={`${fieldHeight} shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-xs font-bold text-orange-300 hover:bg-slate-800`}
            >
              <List className="h-4 w-4" />
              <span>Lista</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setBrandSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={brandSheetOpen}
            className={`w-full ${fieldHeight} rounded-xl border border-slate-700 ${fieldBg} px-3.5 text-left flex items-center justify-between gap-2 hover:border-slate-600 focus:border-orange-500 focus:outline-none transition`}
          >
            <span
              className={`text-base truncate ${
                marca.trim() ? 'text-slate-100 font-medium' : 'text-slate-500'
              }`}
            >
              {marca.trim() ? marca : isInline ? 'Marca (selecionar)' : 'Selecione a marca...'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {marca.trim() && (
                <span
                  role="button"
                  tabIndex={0}
                  aria-label="Limpar marca"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeMarca('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onChangeMarca('');
                    }
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </span>
              )}
              <ChevronDown className="h-5 w-5 text-orange-400" />
            </div>
          </button>
        )}
      </div>

      {/* CAMPO MODELO (DIGITAR + BUSCA FILTRADA PELA MARCA) */}
      <div ref={modelBoxRef} className="relative">
        {!isInline && (
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="block text-sm font-semibold text-slate-200">
              Modelo {requiredModelo ? '*' : ''}
            </label>
            {brandModels.length > 0 && (
              <span className="text-[11px] font-semibold text-orange-400">
                {brandModels.length} modelos de {canonicalBrand || marca}
              </span>
            )}
          </div>
        )}

        <div className="relative flex items-center">
          <input
            type="text"
            required={requiredModelo}
            autoComplete="off"
            value={modelo}
            onFocus={() => setModelListOpen(true)}
            onChange={(e) => {
              onChangeModelo(e.target.value);
              setModelListOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setModelListOpen(false);
              }
            }}
            placeholder={
              brandModels.length > 0
                ? `Digite ou busque modelo ${canonicalBrand || marca}...`
                : isInline
                ? 'Modelo (digite ou busque) *'
                : 'Digite ou busque o modelo (ex.: Gol 1.6)'
            }
            className={`w-full ${fieldHeight} rounded-xl border ${
              modelListOpen ? 'border-orange-500' : 'border-slate-700'
            } ${fieldBg} pl-3.5 pr-20 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none`}
          />

          <div className="absolute right-1.5 flex items-center gap-0.5">
            {modelo.trim() && (
              <button
                type="button"
                aria-label="Limpar modelo"
                onClick={() => {
                  onChangeModelo('');
                  setModelListOpen(true);
                }}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={modelListOpen ? 'Fechar lista de modelos' : 'Buscar modelos'}
              onClick={() => setModelListOpen((prev) => !prev)}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition ${
                modelListOpen
                  ? 'bg-orange-500/20 text-orange-400'
                  : 'text-slate-400 hover:text-orange-400 hover:bg-slate-800'
              }`}
            >
              {modelListOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <Search className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Lista de busca/sugestão de modelos conforme marca selecionada */}
        {modelListOpen && (
          <div className="mt-1.5 rounded-xl border border-slate-700 bg-[#0f1115] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 bg-[#141820]">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400 truncate">
                {modelSuggestions.mode === 'by-brand'
                  ? `Modelos de ${modelSuggestions.brandLabel}`
                  : modelo.trim()
                  ? 'Resultados em todas as marcas'
                  : 'Sugestões de modelos (ou selecione a marca)'}
              </span>
              <button
                type="button"
                onClick={() => setModelListOpen(false)}
                className="text-[11px] font-bold text-orange-400 hover:text-orange-300 px-1.5 py-0.5"
              >
                Fechar
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/70">
              {modelSuggestions.items.length > 0 ? (
                modelSuggestions.items.map((item) => {
                  const active =
                    normalizeCatalogText(item.model) === normalizeCatalogText(modelo);
                  return (
                    <button
                      key={`${item.brand}-${item.model}`}
                      type="button"
                      onClick={() => handleSelectModelSuggestion(item)}
                      className={`w-full min-h-[46px] px-3.5 py-2 text-left flex items-center justify-between gap-2 transition ${
                        active
                          ? 'bg-orange-500/15 text-orange-300'
                          : 'text-slate-100 hover:bg-slate-800/70 active:bg-slate-800'
                      }`}
                    >
                      <span className="text-sm font-semibold truncate">{item.model}</span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {modelSuggestions.mode === 'global' && (
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                            {item.brand}
                          </span>
                        )}
                        {active && <Check className="h-4 w-4 text-orange-400" />}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="p-3 text-xs text-slate-400 flex items-center justify-between gap-2">
                  <span>
                    Nenhum modelo padrão encontrado — você pode manter{' '}
                    <strong className="text-white">"{modelo}"</strong> digitado.
                  </span>
                </div>
              )}
            </div>

            {modelo.trim() && (
              <div className="border-t border-slate-800 bg-[#141820] px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 truncate">
                  Você pode completar a versão/motor direto no campo acima.
                </span>
                <button
                  type="button"
                  onClick={() => setModelListOpen(false)}
                  className="shrink-0 rounded-lg bg-orange-500/20 px-2.5 py-1 text-[11px] font-bold text-orange-300"
                >
                  Usar digitado
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM-SHEET / MODAL DE MARCAS (MOBILE-FIRST) */}
      {brandSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar marca do veículo"
          onClick={() => setBrandSheetOpen(false)}
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-700 bg-[#181c23] shadow-2xl overflow-hidden pb-safe"
          >
            {/* Cabeçalho */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5">
              <div>
                <h4 className="text-base font-bold text-white">Selecionar Marca</h4>
                <p className="text-xs text-slate-400">
                  Escolha uma marca para filtrar os modelos
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBrandSheetOpen(false)}
                aria-label="Fechar seleção de marca"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Busca de marca */}
            <div className="p-3 border-b border-slate-800 bg-[#141820]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  ref={brandSearchInputRef}
                  type="search"
                  value={brandSearch}
                  onChange={(e) => setBrandSearch(e.target.value)}
                  placeholder="Buscar marca (ex.: Fiat, VW, Chevrolet, BYD)..."
                  className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#0f1115] pl-10 pr-9 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
                {brandSearch && (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => setBrandSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Lista rolável de marcas */}
            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {!brandSearch.trim() && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 px-1 mb-2">
                    Principais marcas
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {popularBrands.slice(0, 12).map((b) => {
                      const isSelected =
                        normalizeCatalogText(marca) === normalizeCatalogText(b.name) ||
                        canonicalBrand === b.name;
                      return (
                        <button
                          key={`pop-${b.name}`}
                          type="button"
                          onClick={() => handleSelectBrand(b.name)}
                          className={`min-h-[44px] rounded-xl border px-3 text-sm font-bold text-left flex items-center justify-between gap-1.5 transition ${
                            isSelected
                              ? 'border-orange-500 bg-orange-500/20 text-orange-300'
                              : 'border-slate-700/80 bg-[#0f1115] text-slate-100 hover:border-slate-600'
                          }`}
                        >
                          <span className="truncate">{b.name}</span>
                          {isSelected && <Check className="h-4 w-4 shrink-0 text-orange-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 px-1 mb-1.5">
                  {brandSearch.trim()
                    ? `Resultados (${alphabeticalBrands.length})`
                    : `Todas as marcas (${alphabeticalBrands.length})`}
                </p>

                <div className="rounded-xl border border-slate-800 bg-[#0f1115] divide-y divide-slate-800/80 overflow-hidden">
                  {alphabeticalBrands.map((b) => {
                    const isSelected =
                      normalizeCatalogText(marca) === normalizeCatalogText(b.name) ||
                      canonicalBrand === b.name;
                    const modelCount = getModelsForBrand(b.name).length;
                    return (
                      <button
                        key={b.name}
                        type="button"
                        onClick={() => handleSelectBrand(b.name)}
                        className={`w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-2 text-left transition ${
                          isSelected
                            ? 'bg-orange-500/15 text-orange-300'
                            : 'text-slate-100 hover:bg-slate-800/60 active:bg-slate-800'
                        }`}
                      >
                        <span className="text-sm font-semibold">{b.name}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          {modelCount > 0 && (
                            <span className="text-[11px] text-slate-500 font-mono-num">
                              {modelCount} mod.
                            </span>
                          )}
                          {isSelected && <Check className="h-4 w-4 text-orange-400" />}
                        </span>
                      </button>
                    );
                  })}

                  {alphabeticalBrands.length === 0 && brandSearch.trim() && (
                    <button
                      type="button"
                      onClick={() => handleSelectBrand(brandSearch.trim())}
                      className="w-full min-h-[52px] px-4 py-3 flex items-center gap-2.5 text-left text-sm font-bold text-orange-300 hover:bg-orange-500/10"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>Usar "{brandSearch.trim()}" como marca</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Rodapé: Digitar outra marca */}
            <div className="border-t border-slate-800 bg-[#141820] px-4 py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setBrandSheetOpen(false);
                  setCustomBrandMode(true);
                }}
                className="min-h-[42px] text-xs font-bold text-slate-300 hover:text-orange-400 underline underline-offset-2"
              >
                Outra marca (digitar manualmente)
              </button>
              <button
                type="button"
                onClick={() => setBrandSheetOpen(false)}
                className="min-h-[42px] rounded-xl border border-slate-700 px-4 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
