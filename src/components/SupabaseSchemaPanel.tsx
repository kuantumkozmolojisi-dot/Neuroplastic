import {Database, Download} from 'lucide-react';
import supabaseSql from '../../supabase/migrations/001_koza_schema.sql?raw';

const PARALLEL_TABLES = [
  {table: 'koza_profiles', collection: 'users/{uid}', role: 'Kullanıcı ayarları ve günlük limit (PII ayrı tutulur)'},
  {table: 'koza_tasks', collection: 'users/{uid}/tasks/{id}', role: 'Araştırma görevleri, öncelik ve özetler'},
  {table: 'koza_claims', collection: 'users/{uid}/tasks/{id}/claims/{cid}', role: 'Yapılandırılmış iddia, örnek ve karşı örnekler'},
  {table: 'koza_automation_rules', collection: 'users/{uid}/automation_rules/{id}', role: 'Tetikleyici ve ajan otomasyon kuralları'},
  {table: 'koza_agent_runs', collection: 'users/{uid}/agent_runs/{id}', role: 'Gerçek ajan yürütme süreleri ve kaynak sayısı'},
  {table: 'koza_memory_snapshots', collection: 'users/{uid}/sync_snapshots/{id}', role: 'Sürümlenebilir hafıza kontrol noktaları'},
];

export function SupabaseSchemaPanel() {
  const handleDownloadSql = () => {
    const blob = new Blob([supabaseSql], {type: 'text/sql;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '001_koza_schema.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10151E] p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-[#38BDF8]" />
          <h3 className="font-serif text-base text-slate-900 dark:text-white">
            Supabase-Paralel Veri Mimarisi
          </h3>
        </div>
        <button
          type="button"
          onClick={handleDownloadSql}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>SQL Şeması (.sql)</span>
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Bulut veritabanı koleksiyonları Supabase/PostgreSQL tabloları ve RLS politikalarıyla birebir eşleşir; aynı depo katmanıyla istenildiğinde doğrudan Postgres&apos;e taşınabilir.
      </p>
      <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
        {PARALLEL_TABLES.map((row) => (
          <div key={row.table} className="py-2 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-3">
            <span className="sm:col-span-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
              {row.table}
            </span>
            <span className="sm:col-span-4 font-mono text-[11px] text-sky-700 dark:text-sky-400 truncate">
              {row.collection}
            </span>
            <span className="sm:col-span-5 text-slate-600 dark:text-slate-400">{row.role}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
