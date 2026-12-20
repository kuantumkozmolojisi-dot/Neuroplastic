import {createClient} from '@supabase/supabase-js';

// The publishable key is designed for browser use. Authorization is enforced by Auth + RLS.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://mmjthztnpnbilnpumnea.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_PqMHwSQ8Q50vCimyxtb-TA_pgyDUm3K';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true},
  global: {headers: {'X-Client-Info': 'koza-4.6'}},
});
