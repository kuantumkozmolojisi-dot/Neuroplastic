import {useState} from 'react';
import {
  ArrowRight,
  Brain,
  ChevronDown,
  ChevronUp,
  Compass,
  FlaskConical,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import {EvolutionSnapshot, KozaMemoryState} from '../engine/types';
import {ChatView} from './ChatView';

interface HomeDashboardProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  isDark: boolean;
  requestedMode?: 'overview' | 'chat';
  onSendMessage: (text: string) => void;
  onFeedback: (messageId: string, rating: 'good' | 'bad') => void;
  onTriggerThought: () => void;
  onRunQuickTrain: () => void;
  onToggleAutonomous: () => void;
  onToggleVoice: () => void;
  onNavigate: (tab: 'home' | 'learn' | 'research' | 'mind') => void;
  onPlanAutonomous10: () => void;
  onRunQuickTest: () => void;
}

const AUDIT_ITEMS: Array<{feature: string; status: string; tone: 'ok' | 'partial' | 'limit'; note: string}> = [
  {
    feature: 'Ortak 5 Katmanlı Hafıza (IndexedDB)',
    status: 'Gerçekten çalışıyor',
    tone: 'ok',
    note: 'Semantik, Episodik, Kişisel, Çalışma ve Prosedürel katmanlar yedek/snapshot desteğiyle saklanır.',
  },
  {
    feature: 'Gerçek İnternet Araştırması',
    status: 'Gerçekten çalışıyor',
    tone: 'ok',
    note: 'OpenAlex, Crossref ve Vikipedi TR/EN CORS uyumlu açık uçlarından API anahtarsız veri çekilir.',
  },
  {
    feature: '3D Biyolojik Beyin & Nöral Yollar',
    status: 'Gerçekten çalışıyor',
    tone: 'ok',
    note: 'Çift hemisferli korteks, beyincik, beyin sapı, korpus kallozum ve miyelinli aksonlar gerçek ağı yansıtır.',
  },
  {
    feature: 'Doğrulama Testleri & Brier Hatası',
    status: 'Gerçekten çalışıyor',
    tone: 'ok',
    note: '17 deterministik motor testi ve bağımsız soru-cevap sınavı ile gerçek başarı ölçülür.',
  },
  {
    feature: 'Türkçe & İngilizce Dil Öğrenme',
    status: 'Gerçekten çalışıyor',
    tone: 'ok',
    note: 'Kök/ek, eş/zıt anlam ve dil bilgisi kuralları gerçek sınav yanıtlarına göre ustalık puanı üretir.',
  },
  {
    feature: 'Arka Plan 7/24 Görev Yürütme',
    status: 'Statik ortam sınırı',
    tone: 'limit',
    note: 'GitHub Pages yalnızca istemci çalıştırır. Görevler tarayıcı açıkken yürütülür, kapandığında IndexedDB üzerinden devam eder.',
  },
  {
    feature: 'Harici Büyük Dil Modeli Proxy',
    status: 'Kısmen çalışıyor',
    tone: 'partial',
    note: 'Modüler adaptör arayüzü hazır; güvenlik gereği tarayıcıda gizli API anahtarı tutulmaz, isteğe bağlı /api/model sunucusu gerekir.',
  },
];

export function HomeDashboard({
  state,
  evolution,
  isDark,
  requestedMode,
  onSendMessage,
  onFeedback,
  onTriggerThought,
  onRunQuickTrain,
  onToggleAutonomous,
  onToggleVoice,
  onNavigate,
  onPlanAutonomous10,
  onRunQuickTest,
}: HomeDashboardProps) {
  const [mode, setMode] = useState<'overview' | 'chat'>(requestedMode || 'overview');
  const [quickText, setQuickText] = useState('');
  const [showAudit, setShowAudit] = useState(false);

  const conceptCount = Object.keys(state.concepts).length;
  const latestLab = state.labReports[state.labReports.length - 1];
  const tasks = state.researchTasks || [];
  const activeTasks = tasks.filter((t) => t.status !== 'tamamlandi');
  const doneTasks = tasks.filter((t) => t.status === 'tamamlandi');
  const vocab = state.vocabularyEntries || [];
  const avgVocabMastery =
    vocab.length > 0 ? Math.round(vocab.reduce((s, v) => s + v.masteryPercent, 0) / vocab.length) : 0;

  const handleQuickSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    onSendMessage(quickText.trim());
    setQuickText('');
    setMode('chat');
  };

  return (
    <div className="space-y-6">
      {/* Sub-view switcher: Overview vs full Interactive Chat + Mic */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-slate-900 dark:text-white tracking-tight">
            {mode === 'overview' ? 'Koza Dijital Zihin' : 'Sohbet ve Öğretme'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Evre: <strong className="text-slate-900 dark:text-white">{evolution.stageLabel}</strong> ·{' '}
            {evolution.nextRequirementHint}
          </p>
        </div>

        <div className="flex items-center gap-4 text-sm shrink-0">
          <button
            type="button"
            onClick={() => setMode('overview')}
            className={`pb-1.5 border-b-2 transition-colors cursor-pointer ${
              mode === 'overview'
                ? 'border-[#E8A849] text-slate-900 dark:text-white font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Genel Bakış
          </button>
          <button
            type="button"
            onClick={() => setMode('chat')}
            className={`pb-1.5 border-b-2 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              mode === 'chat'
                ? 'border-[#E8A849] text-slate-900 dark:text-white font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Sohbet ({state.messages.length})
          </button>
        </div>
      </div>

      {mode === 'chat' ? (
        <ChatView
          state={state}
          evolution={evolution}
          isDark={isDark}
          onSendMessage={onSendMessage}
          onFeedback={onFeedback}
          onTriggerThought={onTriggerThought}
          onRunQuickTrain={onRunQuickTrain}
          onToggleAutonomous={onToggleAutonomous}
          onToggleVoice={onToggleVoice}
        />
      ) : (
        <>
          {/* Quick Ask / Teach Bar */}
          <form onSubmit={handleQuickSend} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder='Koza&apos;ya kelime öğret veya sor (ör. "Klorofil nedir?" veya "Epigenetik = çevre etkisi")...'
              className="flex-1 px-4 py-3 rounded-lg bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8A849]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#E8A849] text-[#090C11] text-sm font-semibold hover:bg-[#f0b45c] transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Gönder
            </button>
          </form>

          {/* Real Live Metrics Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 border-b border-slate-200 dark:border-white/10 pb-6 tabular-nums">
            <div>
              <div className="text-2xl sm:text-3xl font-mono font-semibold text-slate-900 dark:text-white">
                {conceptCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Nöron ({evolution.verifiedFactsCount} doğrulandı)
              </div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {latestLab ? `%${latestLab.accuracyPercent}` : '—'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Test Doğruluğu {latestLab ? `(Brier ${latestLab.measuredErrorRate})` : '(Henüz ölçülmedi)'}
              </div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-mono font-semibold text-sky-600 dark:text-sky-400">
                {doneTasks.length}/{tasks.length}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Araştırma Görevi ({state.webSources?.length || 0} kaynak)
              </div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-mono font-semibold text-[#B87B1E] dark:text-[#E8A849]">
                %{avgVocabMastery}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dil Ustalığı ({vocab.length} TR/EN kelime)
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('mind')}
              className="group p-4 rounded-lg border border-slate-200 dark:border-white/10 hover:border-[#E8A849] text-left transition-colors space-y-1.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <Brain className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div className="font-serif text-base text-slate-900 dark:text-white">
                3D Beyni ve Hafızayı Aç
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gerçekçi çift hemisferli korteks içinde canlı nöral yolları inceleyin.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                onPlanAutonomous10();
                onNavigate('research');
              }}
              className="group p-4 rounded-lg border border-slate-200 dark:border-white/10 hover:border-[#E8A849] text-left transition-colors space-y-1.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <Compass className="w-5 h-5 text-[#B87B1E] dark:text-[#E8A849]" />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div className="font-serif text-base text-slate-900 dark:text-white">
                10 Konu Otonom Planla
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bilgi açıklarını ve bilim başlıklarını gerçek web kuyruğuna ekleyin.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                onRunQuickTest();
                onNavigate('learn');
              }}
              className="group p-4 rounded-lg border border-slate-200 dark:border-white/10 hover:border-[#E8A849] text-left transition-colors space-y-1.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <FlaskConical className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div className="font-serif text-base text-slate-900 dark:text-white">
                Doğrulama Testi Çalıştır
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Koza&apos;nın gerçekten bildiği ve yanıldığı bilgileri ölçün.
              </p>
            </button>
          </div>

          {/* Two-column activity digest */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg text-slate-900 dark:text-white">
                  Aktif Araştırma Kuyruğu
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('research')}
                  className="text-xs text-[#B87B1E] dark:text-[#E8A849] hover:underline cursor-pointer"
                >
                  Tümünü gör
                </button>
              </div>
              {activeTasks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  Bekleyen araştırma görevi yok. Yeni bir konu ekleyerek veya otonom plan başlatarak gerçek kaynak toplamaya başlayabilirsiniz.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-white/10">
                  {activeTasks.slice(0, 4).map((t) => (
                    <li key={t.id} className="py-2.5 flex items-baseline justify-between gap-3">
                      <span className="text-sm text-slate-800 dark:text-slate-200 truncate">{t.topic}</span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {t.completedSubtopics.length}/{t.subtopics.length} · Öncelik {t.priority}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg text-slate-900 dark:text-white">
                  Son Hafıza Olayları
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {state.experiences.length} kayıt
                </span>
              </div>
              {state.experiences.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  Henüz yeni olay kaydedilmedi.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-white/10">
                  {state.experiences
                    .slice(-4)
                    .reverse()
                    .map((exp) => (
                      <li key={exp.id} className="py-2.5 text-xs text-slate-700 dark:text-slate-300">
                        {exp.summary}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>

          {/* Honest Collapsible Phase-1 Technical Audit Report */}
          <div className="border-t border-slate-200 dark:border-white/10 pt-4">
            <button
              type="button"
              onClick={() => setShowAudit((v) => !v)}
              className="w-full flex items-center justify-between text-left py-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                <Sparkles className="w-4 h-4 text-[#B87B1E] dark:text-[#E8A849]" />
                Teknik Denetim Raporu (Şeffaf Sistem Durumu)
              </span>
              {showAudit ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showAudit && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-medium">Bileşen</th>
                      <th className="py-2 pr-4 font-medium">Durum</th>
                      <th className="py-2 font-medium">Açıklama</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {AUDIT_ITEMS.map((row) => (
                      <tr key={row.feature}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {row.feature}
                        </td>
                        <td
                          className={`py-2.5 pr-4 font-mono whitespace-nowrap ${
                            row.tone === 'ok'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : row.tone === 'partial'
                                ? 'text-amber-600 dark:text-amber-400'
                                : isDark
                                  ? 'text-slate-400'
                                  : 'text-slate-600'
                          }`}
                        >
                          {row.status}
                        </td>
                        <td className="py-2.5 text-slate-600 dark:text-slate-400">{row.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
