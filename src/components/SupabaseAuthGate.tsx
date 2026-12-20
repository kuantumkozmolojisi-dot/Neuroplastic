import {useEffect, useState} from 'react';
import type {FormEvent, ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {LogOut, LockKeyhole, Mail, ShieldCheck} from 'lucide-react';
import {supabase} from '../lib/supabase';

export function SupabaseAuthGate({children}: {children: ReactNode}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'signin'|'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({data}) => {
      if (active) { setSession(data.session); setLoading(false); }
    });
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      const result = mode === 'signin'
        ? await supabase.auth.signInWithPassword({email: email.trim(), password})
        : await supabase.auth.signUp({email: email.trim(), password});
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) {
        setMessage('Kayıt oluşturuldu. E-posta adresinize gelen doğrulama bağlantısını açın, ardından giriş yapın.');
      } else {
        setMessage('Oturum açıldı.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Oturum işlemi başarısız.');
    } finally { setBusy(false); }
  }

  if (loading) return <div className="min-h-screen grid place-items-center bg-[#090C11] text-slate-200">Güvenli oturum kontrol ediliyor…</div>;

  if (!session) return (
    <main className="min-h-screen grid place-items-center bg-[#090C11] px-4 py-10 text-slate-100">
      <form onSubmit={submit} className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-amber-400/15 p-3 text-amber-300"><ShieldCheck/></div><div><h1 className="text-2xl font-semibold">Koza 4.6</h1><p className="text-sm text-slate-400">Supabase güvenli oturumu</p></div></div>
        <label className="mb-2 block text-sm text-slate-300">E-posta</label>
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-slate-700 px-3"><Mail className="h-4 w-4 text-slate-400"/><input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="w-full bg-transparent py-3 outline-none" placeholder="ornek@eposta.com"/></div>
        <label className="mb-2 block text-sm text-slate-300">Şifre</label>
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-slate-700 px-3"><LockKeyhole className="h-4 w-4 text-slate-400"/><input required minLength={8} type="password" autoComplete={mode==='signin'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} className="w-full bg-transparent py-3 outline-none" placeholder="En az 8 karakter"/></div>
        {message && <p role="status" className="mb-4 rounded-lg bg-slate-800 p-3 text-sm text-amber-200">{message}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-amber-400 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy?'İşleniyor…':mode==='signin'?'Giriş yap':'Hesap oluştur'}</button>
        <button type="button" onClick={()=>{setMode(mode==='signin'?'signup':'signin');setMessage('');}} className="mt-4 w-full text-sm text-slate-300 underline">{mode==='signin'?'Yeni hesap oluştur':'Zaten hesabım var'}</button>
      </form>
    </main>
  );

  return <><div className="fixed right-3 top-3 z-[60]"><button type="button" onClick={()=>void supabase.auth.signOut()} className="flex items-center gap-2 rounded-full border border-slate-600 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 shadow-lg"><LogOut className="h-3.5 w-3.5"/> Güvenli çıkış</button></div>{children}</>;
}
