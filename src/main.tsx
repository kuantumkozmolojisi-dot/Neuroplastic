import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {SupabaseAuthGate} from './components/SupabaseAuthGate';
import './index.css';

registerSW({immediate: true});

createRoot(document.getElementById('root')!).render(
  <SupabaseAuthGate><App /></SupabaseAuthGate>,
);
