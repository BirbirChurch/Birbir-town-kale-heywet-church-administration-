import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { LanguageProvider } from './context/LanguageContext';
import { TextWeightProvider } from './context/TextWeightContext';

createRoot(document.getElementById('root')!).render(
  <TextWeightProvider>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </TextWeightProvider>
);
