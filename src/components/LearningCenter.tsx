import {useEffect, useState} from 'react';
import {
  EvolutionSnapshot,
  KozaMemoryState,
  RelationType,
  SupportedLang,
  VocabularyEntry,
} from '../engine/types';
import {LabView} from './LabView';
import {LanguageView} from './LanguageView';
import {EvolutionView} from './EvolutionView';

export type LearningCenterTab = 'lab' | 'language' | 'evolution';

interface LearningCenterProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  requestedSubTab?: LearningCenterTab;
  onRunBenchmark: () => void;
  onScanContradictions: () => number;
  onResolveContradiction: (edgeId: string, action: 'keep' | 'reject') => void;
  onRecordReview: (edgeId: string, remembered: boolean) => void;
  onAddBenchmark: (
    question: string,
    subjectLabel: string,
    expectedKeywords: string,
    relation?: RelationType,
  ) => void;
  onDeleteBenchmark: (itemId: string) => void;
  onRunSelfTrain: () => void;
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
  onTriggerThought: () => void;
}

const SUB_TABS: Array<{id: LearningCenterTab; label: string}> = [
  {id: 'lab', label: 'Konular & Test'},
  {id: 'language', label: 'Kelime & Dil Bilgisi'},
  {id: 'evolution', label: 'Evrim & Günlük'},
];

export function LearningCenter(props: LearningCenterProps) {
  const [subTab, setSubTab] = useState<LearningCenterTab>(props.requestedSubTab || 'lab');

  useEffect(() => {
    if (props.requestedSubTab) {
      setSubTab(props.requestedSubTab);
    }
  }, [props.requestedSubTab]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-slate-900 dark:text-white tracking-tight">
            Öğrenme Merkezi
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Bağımsız doğrulama testleri, Türkçe/İngilizce dil öğrenme ve evrim günlüğü.
          </p>
        </div>

        <div className="flex items-center gap-5 text-sm shrink-0 overflow-x-auto">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`pb-1.5 border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'border-[#E8A849] text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'lab' && (
        <LabView
          state={props.state}
          onRunBenchmark={props.onRunBenchmark}
          onScanContradictions={props.onScanContradictions}
          onResolveContradiction={props.onResolveContradiction}
          onRecordReview={props.onRecordReview}
          onAddBenchmark={props.onAddBenchmark}
          onDeleteBenchmark={props.onDeleteBenchmark}
          onRunSelfTrain={props.onRunSelfTrain}
        />
      )}

      {subTab === 'language' && (
        <LanguageView
          state={props.state}
          onAddVocabulary={props.onAddVocabulary}
          onQuizVocabulary={props.onQuizVocabulary}
          onQuizGrammar={props.onQuizGrammar}
        />
      )}

      {subTab === 'evolution' && (
        <EvolutionView
          state={props.state}
          evolution={props.evolution}
          onTriggerThought={props.onTriggerThought}
        />
      )}
    </div>
  );
}
