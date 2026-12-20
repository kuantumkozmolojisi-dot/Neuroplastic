import {useState} from 'react';
import {BookOpen, CheckCircle2, Plus, Sparkles, XCircle} from 'lucide-react';
import {GrammarRuleEntry, KozaMemoryState, SupportedLang, VocabularyEntry} from '../engine/types';
import {GRAMMAR_CAT_LABELS, POS_LABELS} from '../engine/languageEngine';

interface LanguageViewProps {
  state: KozaMemoryState;
  onAddVocabulary: (entry: {
    word: string;
    lang: SupportedLang;
    partOfSpeech: VocabularyEntry['partOfSpeech'];
    meaning: string;
    root?: string;
    affixes?: string;
    synonyms?: string;
    antonyms?: string;
    exampleSentence?: string;
  }) => void;
  onQuizVocabulary: (vocabId: string, answer: string) => {passed: boolean; expected: string};
  onQuizGrammar: (ruleId: string, answer: string) => {passed: boolean; expected: string};
}

export function LanguageView({
  state,
  onAddVocabulary,
  onQuizVocabulary,
  onQuizGrammar,
}: LanguageViewProps) {
  const [langFilter, setLangFilter] = useState<'all' | SupportedLang>('all');
  const [section, setSection] = useState<'vocab' | 'grammar'>('vocab');
  const [showAdd, setShowAdd] = useState(false);

  // Add vocabulary form
  const [word, setWord] = useState('');
  const [lang, setLang] = useState<SupportedLang>('tr');
  const [pos, setPos] = useState<VocabularyEntry['partOfSpeech']>('isim');
  const [meaning, setMeaning] = useState('');
  const [root, setRoot] = useState('');
  const [affixes, setAffixes] = useState('');
  const [synonyms, setSynonyms] = useState('');
  const [antonyms, setAntonyms] = useState('');
  const [example, setExample] = useState('');

  // Inline quiz states
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [quizInput, setQuizInput] = useState('');
  const [quizFeedback, setQuizFeedback] = useState<Record<string, {passed: boolean; expected: string}>>({});

  const vocabList = (state.vocabularyEntries || []).filter(
    (v) => langFilter === 'all' || v.lang === langFilter,
  );
  const grammarList = (state.grammarRules || []).filter(
    (g) => langFilter === 'all' || g.lang === langFilter,
  );

  const avgMastery =
    vocabList.length > 0
      ? Math.round(vocabList.reduce((acc, v) => acc + v.masteryPercent, 0) / vocabList.length)
      : 0;

  const handleSubmitWord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || !meaning.trim()) return;
    onAddVocabulary({
      word: word.trim(),
      lang,
      partOfSpeech: pos,
      meaning: meaning.trim(),
      root: root.trim() || undefined,
      affixes: affixes.trim() || undefined,
      synonyms: synonyms.trim() || undefined,
      antonyms: antonyms.trim() || undefined,
      exampleSentence: example.trim() || undefined,
    });
    setWord('');
    setMeaning('');
    setRoot('');
    setAffixes('');
    setSynonyms('');
    setAntonyms('');
    setExample('');
    setShowAdd(false);
  };

  const handleVocabQuizSubmit = (id: string) => {
    if (!quizInput.trim()) return;
    const res = onQuizVocabulary(id, quizInput);
    setQuizFeedback((prev) => ({...prev, [id]: res}));
    setQuizInput('');
    setActiveQuizId(null);
  };

  const handleGrammarQuizSubmit = (id: string) => {
    if (!quizInput.trim()) return;
    const res = onQuizGrammar(id, quizInput);
    setQuizFeedback((prev) => ({...prev, [id]: res}));
    setQuizInput('');
    setActiveQuizId(null);
  };

  return (
    <div className="space-y-6">
      {/* Header & stats row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <h2 className="font-serif text-xl text-slate-900 dark:text-white">
            Türkçe &amp; İngilizce Dil Sistemi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Kelime anlamı, kök/ek yapısı, eş/zıt anlamlar ve dil bilgisi kuralları gerçek sınav sonuçlarıyla ölçülür.
          </p>
        </div>
        <div className="flex items-center gap-6 text-right tabular-nums">
          <div>
            <div className="text-lg font-mono font-semibold text-slate-900 dark:text-white">
              {vocabList.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Kelime</div>
          </div>
          <div>
            <div className="text-lg font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              %{avgMastery}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Gerçek Ustalık</div>
          </div>
          <div>
            <div className="text-lg font-mono font-semibold text-slate-900 dark:text-white">
              {grammarList.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Kural</div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-sm">
          <button
            type="button"
            onClick={() => setSection('vocab')}
            className={`pb-1.5 border-b-2 transition-colors ${
              section === 'vocab'
                ? 'border-[#E8A849] text-slate-900 dark:text-white font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Kelime Dağarcığı
          </button>
          <button
            type="button"
            onClick={() => setSection('grammar')}
            className={`pb-1.5 border-b-2 transition-colors ${
              section === 'grammar'
                ? 'border-[#E8A849] text-slate-900 dark:text-white font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Dil Bilgisi Kuralları
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            {(['all', 'tr', 'en', 'de', 'fr', 'es'] as const).map((lf) => (
              <button
                key={lf}
                type="button"
                onClick={() => setLangFilter(lf)}
                className={`px-2 py-1 rounded transition-colors ${
                  langFilter === lf
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                {lf === 'all' ? 'Tümü' : lf.toUpperCase()}
              </button>
            ))}
          </div>
          {section === 'vocab' && (
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#E8A849] text-[#090C11] text-xs font-semibold hover:bg-[#f0b45c] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Yeni Kelime
            </button>
          )}
        </div>
      </div>

      {/* Add Word Form */}
      {section === 'vocab' && showAdd && (
        <form
          onSubmit={handleSubmitWord}
          className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={word}
              onChange={(e) => setWord(e.target.value)}
              placeholder="Kelime (ör. epigenetik)"
              className="sm:col-span-2 px-3 py-2 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as SupportedLang)}
              className="px-3 py-2 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            >
              <option value="tr">Türkçe (TR)</option>
              <option value="en">İngilizce (EN)</option>
              <option value="de">Almanca (DE)</option>
              <option value="fr">Fransızca (FR)</option>
              <option value="es">İspanyolca (ES)</option>
            </select>
            <select
              value={pos}
              onChange={(e) => setPos(e.target.value as VocabularyEntry['partOfSpeech'])}
              className="px-3 py-2 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            >
              {Object.entries(POS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            required
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            placeholder="Anlamı (ör. Gen ifadesinin çevre etkisiyle değişimini inceleyen dal)"
            className="w-full px-3 py-2 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
          />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={root}
              onChange={(e) => setRoot(e.target.value)}
              placeholder="Kök (ör. gen)"
              className="px-3 py-2 text-xs rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={affixes}
              onChange={(e) => setAffixes(e.target.value)}
              placeholder="Ekler (virgülle)"
              className="px-3 py-2 text-xs rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={synonyms}
              onChange={(e) => setSynonyms(e.target.value)}
              placeholder="Eş anlam (virgülle)"
              className="px-3 py-2 text-xs rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={antonyms}
              onChange={(e) => setAntonyms(e.target.value)}
              placeholder="Zıt anlam (virgülle)"
              className="px-3 py-2 text-xs rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
            />
          </div>
          <input
            type="text"
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Örnek cümle"
            className="w-full px-3 py-2 text-xs rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              Hafızaya Ekle
            </button>
          </div>
        </form>
      )}

      {/* Vocabulary List */}
      {section === 'vocab' && (
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {vocabList.map((item) => {
            const fb = quizFeedback[item.id];
            const isTesting = activeQuizId === item.id;
            return (
              <div key={item.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-serif text-lg text-slate-900 dark:text-white">{item.word}</span>
                    <span className="text-[11px] uppercase tracking-wider font-mono text-slate-500 dark:text-slate-400">
                      {item.lang} · {POS_LABELS[item.partOfSpeech]}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <span
                      className={`font-mono ${
                        item.masteryPercent >= 75
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Ustalık %{item.masteryPercent} ({item.correctCount}/{item.correctCount + item.incorrectCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuizId(isTesting ? null : item.id);
                        setQuizInput('');
                      }}
                      className="text-[#B87B1E] dark:text-[#E8A849] hover:underline font-medium"
                    >
                      {isTesting ? 'Kapat' : 'Kendini Sına'}
                    </button>
                  </div>
                </div>

                {!isTesting && (
                  <>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{item.meaning}</p>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        <strong className="text-slate-700 dark:text-slate-300">Kök:</strong> {item.root}
                        {item.affixes.length > 0 ? ` · Ekler: ${item.affixes.join(', ')}` : ''}
                      </span>
                      {item.synonyms.length > 0 && (
                        <span>
                          <strong className="text-slate-700 dark:text-slate-300">Eş:</strong>{' '}
                          {item.synonyms.join(', ')}
                        </span>
                      )}
                      {item.antonyms.length > 0 && (
                        <span>
                          <strong className="text-slate-700 dark:text-slate-300">Zıt:</strong>{' '}
                          {item.antonyms.join(', ')}
                        </span>
                      )}
                    </div>
                    {item.exampleSentence && (
                      <p className="text-xs italic text-slate-500 dark:text-slate-400">
                        “{item.exampleSentence}”
                      </p>
                    )}
                  </>
                )}

                {isTesting && (
                  <div className="pt-1 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={quizInput}
                      onChange={(e) => setQuizInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleVocabQuizSubmit(item.id);
                      }}
                      placeholder={`"${item.word}" kelimesinin anlamını veya eş anlamını yazın...`}
                      className="flex-1 px-3 py-1.5 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => handleVocabQuizSubmit(item.id)}
                      className="px-3.5 py-1.5 rounded bg-[#E8A849] text-[#090C11] text-xs font-semibold"
                    >
                      Değerlendir
                    </button>
                  </div>
                )}

                {fb && (
                  <div
                    className={`flex items-start gap-2 text-xs pt-1 ${
                      fb.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {fb.passed ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>
                      {fb.passed ? 'Doğru! ' : 'Eksik veya yanlış. '}
                      Beklenen anlam: {fb.expected}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Grammar Rules List */}
      {section === 'grammar' && (
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {grammarList.map((rule: GrammarRuleEntry) => {
            const fb = quizFeedback[rule.id];
            const isTesting = activeQuizId === rule.id;
            return (
              <div key={rule.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#B87B1E] dark:text-[#E8A849]" />
                    <span className="font-serif text-base text-slate-900 dark:text-white">{rule.title}</span>
                    <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                      {rule.lang} · {GRAMMAR_CAT_LABELS[rule.category]}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {rule.correctCount}D / {rule.incorrectCount}Y
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuizId(isTesting ? null : rule.id);
                        setQuizInput('');
                      }}
                      className="text-[#B87B1E] dark:text-[#E8A849] hover:underline font-medium"
                    >
                      {isTesting ? 'Kapat' : 'Alıştırma Yap'}
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300">{rule.explanation}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Örnek:</strong> {rule.example}
                </p>
                {rule.exceptionNote && (
                  <p className="text-xs text-amber-700 dark:text-amber-300/90 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>İstisna: {rule.exceptionNote}</span>
                  </p>
                )}

                {isTesting && (
                  <div className="pt-2 space-y-2 bg-slate-50 dark:bg-white/[0.03] p-3 rounded border border-slate-200 dark:border-white/10">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Soru: {rule.quizQuestion}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={quizInput}
                        onChange={(e) => setQuizInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleGrammarQuizSubmit(rule.id);
                        }}
                        placeholder="Yanıtınızı yazın..."
                        className="flex-1 px-3 py-1.5 text-sm rounded bg-white dark:bg-[#0D121A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleGrammarQuizSubmit(rule.id)}
                        className="px-3.5 py-1.5 rounded bg-[#E8A849] text-[#090C11] text-xs font-semibold"
                      >
                        Kontrol Et
                      </button>
                    </div>
                  </div>
                )}

                {fb && (
                  <div
                    className={`flex items-start gap-2 text-xs pt-1 ${
                      fb.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {fb.passed ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>
                      {fb.passed ? 'Doğru cevap! ' : 'Tekrar deneyin. '}
                      Anahtar kavramlar: {fb.expected}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
