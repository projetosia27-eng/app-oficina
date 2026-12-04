/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  Save,
  Trash2,
  Upload,
  Vibrate,
  Volume2,
} from 'lucide-react';
import {
  loadNotificationPrefs,
  playNotificationChime,
  saveNotificationPrefs,
  triggerNotificationVibration,
} from '../lib/notifications';
import { formatSupabaseError, supabase } from '../lib/supabase';
import type { Oficina } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { PWAInstallButton } from './PWAInstallButton';

const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB (plano gratuito Supabase)

interface WorkshopProfileViewProps {
  userId: string;
  userEmail: string;
  oficina: Oficina | null;
  onUpdated: (oficina: Oficina) => void;
}

function formatPhone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function formatCep(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function formatDocumento(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) {
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  } else {
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
    if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
    if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
}

export const WorkshopProfileView: React.FC<WorkshopProfileViewProps> = ({
  userId,
  userEmail,
  oficina,
  onUpdated,
}) => {
  const [nome, setNome] = useState(oficina?.nome || '');
  const [telefone, setTelefone] = useState(formatPhone(oficina?.telefone || ''));
  const [email, setEmail] = useState(oficina?.email || userEmail || '');
  const [documento, setDocumento] = useState(formatDocumento(oficina?.documento || oficina?.cnpj_cpf || ''));
  
  const [cep, setCep] = useState(formatCep(oficina?.cep || ''));
  const [logradouro, setLogradouro] = useState(oficina?.logradouro || '');
  const [numero, setNumero] = useState(oficina?.numero || '');
  const [complemento, setComplemento] = useState(oficina?.complemento || '');
  const [bairro, setBairro] = useState(oficina?.bairro || '');
  const [cidade, setCidade] = useState(oficina?.cidade || '');
  const [uf, setUf] = useState(oficina?.uf || '');

  const [logoUrl, setLogoUrl] = useState<string | null>(oficina?.logo_url || null);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmRemoveLogo, setConfirmRemoveLogo] = useState(false);

  const [notifSound, setNotifSound] = useState<boolean>(
    () => loadNotificationPrefs().sound
  );
  const [notifVibrate, setNotifVibrate] = useState<boolean>(
    () => loadNotificationPrefs().vibrate
  );

  const numeroInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleToggleSound = () => {
    const next = !notifSound;
    setNotifSound(next);
    saveNotificationPrefs({ sound: next, vibrate: notifVibrate });
    if (next) {
      playNotificationChime();
    }
  };

  const handleToggleVibrate = () => {
    const next = !notifVibrate;
    setNotifVibrate(next);
    saveNotificationPrefs({ sound: notifSound, vibrate: next });
    if (next) {
      triggerNotificationVibration();
    }
  };

  useEffect(() => {
    const loadOficina = async () => {
      if (!supabase) return;
      try {
        const { data, error } = await supabase
          .from('oficinas')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();
        if (error) throw error;
        if (data) {
          setNome(data.nome || '');
          setTelefone(formatPhone(data.telefone || ''));
          setEmail(data.email || userEmail || '');
          setDocumento(formatDocumento(data.documento || data.cnpj_cpf || ''));
          setCep(formatCep(data.cep || ''));
          setLogradouro(data.logradouro || '');
          setNumero(data.numero || '');
          setComplemento(data.complemento || '');
          setBairro(data.bairro || '');
          setCidade(data.cidade || '');
          setUf(data.uf || '');
          setLogoUrl(data.logo_url || null);
        } else if (oficina) {
          setNome(oficina.nome || '');
          setTelefone(formatPhone(oficina.telefone || ''));
          setEmail(oficina.email || userEmail || '');
          setDocumento(formatDocumento(oficina.documento || oficina.cnpj_cpf || ''));
          setCep(formatCep(oficina.cep || ''));
          setLogradouro(oficina.logradouro || '');
          setNumero(oficina.numero || '');
          setComplemento(oficina.complemento || '');
          setBairro(oficina.bairro || '');
          setCidade(oficina.cidade || '');
          setUf(oficina.uf || '');
          setLogoUrl(oficina.logo_url || null);
        } else {
          setEmail(userEmail || '');
        }
      } catch (err) {
        console.error(err);
      }
    };
    loadOficina();
  }, [userId, userEmail, oficina]);

  const handleCepChange = async (val: string) => {
    const formatted = formatCep(val);
    setCep(formatted);
    const clean = formatted.replace(/\D/g, '');

    if (clean.length === 8) {
      setCepLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
        const data = await res.json();
        if (!data.erro) {
          if (data.logradouro) setLogradouro(data.logradouro);
          if (data.bairro) setBairro(data.bairro);
          if (data.localidade) setCidade(data.localidade);
          if (data.uf) setUf(data.uf.toUpperCase());
          setSuccessMsg('Endereço localizado pelo CEP!');
          setTimeout(() => numeroInputRef.current?.focus(), 100);
        } else {
          setErrorMsg('CEP não encontrado na base de dados.');
        }
      } catch {
        setErrorMsg('Erro ao consultar CEP. Preencha manualmente se necessário.');
      } finally {
        setCepLoading(false);
      }
    }
  };

  const buildEnderecoString = () => {
    const street = logradouro.trim();
    const num = numero.trim() ? `, ${numero.trim()}` : '';
    const comp = complemento.trim() ? ` (${complemento.trim()})` : '';
    const bairroStr = bairro.trim() ? ` - ${bairro.trim()}` : '';
    const cidUf = cidade.trim() && uf.trim() ? `, ${cidade.trim()}/${uf.trim().toUpperCase()}` : cidade.trim() ? `, ${cidade.trim()}` : '';
    const cepStr = cep.trim() ? `, CEP ${cep.trim()}` : '';

    const combined = `${street}${num}${comp}${bairroStr}${cidUf}${cepStr}`;
    return combined.replace(/^,\s*/, '').trim();
  };

  const persistOficina = async (nextLogoUrl: string | null) => {
    if (!supabase) return;
    const enderecoFinal = buildEnderecoString();
    const payload = {
      user_id: userId,
      nome: nome.trim() || 'Minha Oficina',
      telefone: telefone.trim(),
      email: email.trim(),
      documento: documento.trim() || null,
      cep: cep.trim() || null,
      logradouro: logradouro.trim() || null,
      numero: numero.trim() || null,
      complemento: complemento.trim() || null,
      bairro: bairro.trim() || null,
      cidade: cidade.trim() || null,
      uf: uf.trim().toUpperCase() || null,
      endereco: enderecoFinal || oficina?.endereco || '',
      logo_url: nextLogoUrl,
    };

    const { data, error } = await supabase
      .from('oficinas')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) throw error;
    onUpdated(data as Oficina);
    return data as Oficina;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!nome.trim()) {
      setErrorMsg('O nome da oficina é obrigatório.');
      return;
    }

    setSaving(true);
    try {
      await persistOficina(logoUrl);
      setSuccessMsg('Dados da oficina salvos com sucesso!');
      // Recarregar dados atualizados do banco
      if (supabase) {
        const { data } = await supabase
          .from('oficinas')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();
        if (data) {
          setNome(data.nome || '');
          setTelefone(formatPhone(data.telefone || ''));
          setEmail(data.email || userEmail || '');
          setDocumento(formatDocumento(data.documento || data.cnpj_cpf || ''));
          setCep(formatCep(data.cep || ''));
          setLogradouro(data.logradouro || '');
          setNumero(data.numero || '');
          setComplemento(data.complemento || '');
          setBairro(data.bairro || '');
          setCidade(data.cidade || '');
          setUf(data.uf || '');
          setLogoUrl(data.logo_url || null);
        }
      }
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Use uma imagem PNG, JPG ou WEBP.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setErrorMsg(
        `A logo tem ${(file.size / (1024 * 1024)).toFixed(2)} MB. O limite no plano gratuito é de 1 MB.`
      );
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const path = `${userId}/logo.png`;

      const { error: uploadError } = await supabase.storage
        .from('logos')
        .upload(path, file, { upsert: true, contentType: file.type });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('logos').getPublicUrl(path);
      const publicUrl = `${urlData.publicUrl}?v=${Date.now()}`;
      setLogoUrl(publicUrl);
      await persistOficina(publicUrl);
      setSuccessMsg('Logo enviada e salva!');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteLogo = async () => {
    if (!supabase) return;
    setConfirmRemoveLogo(false);
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploading(true);
    try {
      setLogoUrl(null);
      await persistOficina(null);
      setSuccessMsg('Logo removida do perfil.');
    } catch (err) {
      setErrorMsg(formatSupabaseError(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Minha Oficina
          </h2>
          <p className="text-sm text-slate-400">
            Esses dados e a logo aparecem no cabeçalho dos seus PDFs e na aprovação online.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <PWAInstallButton compact />
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Card da Logo */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-800 bg-[#181c23] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-100">Logo da Oficina</h3>
            <span className="text-xs text-slate-400">Máx. 1 MB</span>
          </div>

          <div className="flex items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-[#0f1115] p-6 min-h-[160px]">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Logo da oficina"
                referrerPolicy="no-referrer"
                className="max-h-32 max-w-full rounded-xl object-contain"
              />
            ) : (
              <div className="text-center text-slate-500">
                <Building2 className="h-10 w-10 mx-auto mb-2 text-slate-600" />
                <p className="text-xs">Nenhuma logo enviada</p>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleLogoUpload}
            className="hidden"
          />

          <div className="flex gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 border border-slate-700 px-4 text-sm font-semibold text-slate-100 hover:bg-slate-700 active:scale-[0.98] transition disabled:opacity-50"
            >
              <Upload className="h-4 w-4 text-orange-400" />
              <span>{uploading ? 'Enviando...' : logoUrl ? 'Trocar logo' : 'Enviar logo'}</span>
            </button>

            {logoUrl && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => setConfirmRemoveLogo(true)}
                aria-label="Remover logo"
                className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Formatos PNG, JPG ou WEBP até 1 MB (economiza espaço no plano gratuito do Supabase).
          </p>
        </div>

        {/* Formulário de Dados */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-8 rounded-2xl border border-slate-800 bg-[#181c23] p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Nome da oficina *
              </label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Auto Mecânica Silva"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Telefone / WhatsApp
              </label>
              <input
                type="tel"
                value={telefone}
                onChange={(e) => setTelefone(formatPhone(e.target.value))}
                placeholder="(11) 99999-9999"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                E-mail comercial
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contato@oficina.com.br"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                CNPJ ou CPF (opcional)
              </label>
              <input
                type="text"
                value={documento}
                onChange={(e) => setDocumento(formatDocumento(e.target.value))}
                placeholder="00.000.000/0001-00 ou 000.000.000-00"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            {/* Endereço Detalhado */}
            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                CEP
              </label>
              <input
                type="text"
                maxLength={9}
                value={cep}
                onChange={(e) => handleCepChange(e.target.value)}
                placeholder="00000-000"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base font-mono-num text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
              {cepLoading && <p className="text-xs text-orange-400 mt-1">Buscando CEP...</p>}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Rua / Logradouro
              </label>
              <input
                type="text"
                value={logradouro}
                onChange={(e) => setLogradouro(e.target.value)}
                placeholder="Rua das Oficinas"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Número
              </label>
              <input
                ref={numeroInputRef}
                type="text"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                placeholder="120"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Complemento
              </label>
              <input
                type="text"
                value={complemento}
                onChange={(e) => setComplemento(e.target.value)}
                placeholder="Galpão 2, Fundos"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                Bairro
              </label>
              <input
                type="text"
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
                placeholder="Centro"
                className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  Cidade
                </label>
                <input
                  type="text"
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  placeholder="São Paulo"
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-200 mb-1.5">
                  UF
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={uf}
                  onChange={(e) => setUf(e.target.value.toUpperCase())}
                  placeholder="SP"
                  className="w-full min-h-[50px] rounded-xl border border-slate-700 bg-[#0f1115] px-4 text-base uppercase text-slate-100 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-6 text-base font-bold text-slate-950 hover:bg-orange-400 active:scale-[0.98] transition disabled:opacity-50"
            >
              <Save className="h-5 w-5" />
              <span>{saving ? 'Salvando...' : 'Salvar Dados da Oficina'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Preferências de Notificações no aparelho */}
      <div className="rounded-2xl border border-slate-800 bg-[#181c23] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400 shrink-0">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Notificações</h3>
            <p className="text-xs text-slate-400">
              Preferências salvas neste aparelho para avisos em tempo real.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={notifSound}
            onClick={handleToggleSound}
            className="min-h-[56px] rounded-xl border border-slate-800 bg-[#0f1115] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-slate-700 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Volume2 className="h-5 w-5 text-orange-400 shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">Som</p>
                <p className="text-xs text-slate-400">
                  {notifSound ? 'Ligado' : 'Desligado'}
                </p>
              </div>
            </div>
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                notifSound ? 'bg-orange-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  notifSound ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={notifVibrate}
            onClick={handleToggleVibrate}
            className="min-h-[56px] rounded-xl border border-slate-800 bg-[#0f1115] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-slate-700 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Vibrate className="h-5 w-5 text-orange-400 shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">Vibração</p>
                <p className="text-xs text-slate-400">
                  {notifVibrate ? 'Ligada' : 'Desligada'}
                </p>
              </div>
            </div>
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                notifVibrate ? 'bg-orange-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  notifVibrate ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      <ConfirmModal
        open={confirmRemoveLogo}
        title="Remover logo da oficina?"
        description="A logo deixará de aparecer nos novos PDFs gerados. Você pode enviar outra quando quiser."
        confirmLabel="Sim, remover"
        onConfirm={handleDeleteLogo}
        onCancel={() => setConfirmRemoveLogo(false)}
      />
    </div>
  );
};
