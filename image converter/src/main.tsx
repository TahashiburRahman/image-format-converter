import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyTheme, readTheme } from './utils/theme';

applyTheme(readTheme());

createRoot(document.getElementById('root')!).render(<App />);
