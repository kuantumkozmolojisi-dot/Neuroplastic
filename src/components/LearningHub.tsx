import {useEffect, useState} from 'react';
import {
  EvolutionSnapshot,
  KozaMemoryState,
  MemorySnapshotMeta,
  RelationType,
} from '../engine/types';
import {LabView} from './LabView';
import {MemoryView} from './MemoryView';
import {EvolutionView} from './EvolutionView';

export type LearningSubTab = 'lab' | 'hafiza' | 'evrim';

interface LearningHubProps {
  state: KozaMemoryState;
  evolution: EvolutionSnapshot;
  snapshots: MemorySnapshotMeta[];
  requestedSubTab?: LearningSubTab;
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
  onBulkTeach: (text: string) => {
    addedConcepts: number;
    addedEdges: number;
    sentences: number;
  };
  onAddRelation: (source: string, relation: RelationType, target: string, note?: string) => void;
  onInstallPack: (packId: string) => {addedConcepts: number; addedEdges: number};
  onAddRule: (trigger: string, response: string) => void;
  onDeleteRule: (ruleId: string) => void;
  onDeleteConcept: (id: string) => void;
  onMergeDuplicates: () => number;
  onRunResearch: (topic: string, text: string) => void;
  onImportState: (json: string) => boolean;
  onResetState: () => void;
  onStartBlank: () => void;
  onCreateSnapshot: (label?: string) => Promise<void>;
  onRestoreSnapshot: (id: string) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
  onTriggerThought: () => void;
}

const SUB_TABS: Array<{id: LearningSubTab; label: string}> = [
  {id: 'lab', label: 'Laboratuvar'},
  {id: 'hafiza', label: 'Hafıza ve Araştırma'},
  {id: 'evrim', label: 'Evrim ve Günlük'},
];

export function LearningHub(props: LearningHubProps) {
  const [subTab, setSubTab] = useState<LearningSubTab>(props.requestedSubTab || 'lab');

  useEffect(() => {
    if (props.requestedSubTab) {
      setSubTab(props.requestedSubTab);
    }
  }, [props.requestedSubTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Öğrenme Merkezi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Bağımsız doğrulama testleri, dört katmanlı hafıza, araştırma ve gelişim günlüğü tek çatı altında.
          </p>
        </div>

        <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-[#0D121A] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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

      {subTab === 'hafiza' && (
        <MemoryView
          state={props.state}
          snapshots={props.snapshots}
          onBulkTeach={props.onBulkTeach}
          onAddRelation={props.onAddRelation}
          onInstallPack={props.onInstallPack}
          onAddRule={props.onAddRule}
          onDeleteRule={props.onDeleteRule}
          onDeleteConcept={props.onDeleteConcept}
          onMergeDuplicates={props.onMergeDuplicates}
          onRunResearch={props.onRunResearch}
          onImportState={props.onImportState}
          onResetState={props.onResetState}
          onStartBlank={props.onStartBlank}
          onCreateSnapshot={props.onCreateSnapshot}
          onRestoreSnapshot={props.onRestoreSnapshot}
          onDeleteSnapshot={props.onDeleteSnapshot}
        />
      )}

      {subTab === 'evrim' && (
        <EvolutionView
          state={props.state}
          evolution={props.evolution}
          onTriggerThought={props.onTriggerThought}
        />
      )}
    </div>
  );
}
