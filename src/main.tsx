import { restoreCaptionFonts } from './utils/captionFonts';
import {createRoot} from 'react-dom/client';
import './index.css';

if(new URLSearchParams(location.search).get('kinocraft-render')==='1'){
  void import('./components/OfflineStage').then(({mountOfflineStage})=>mountOfflineStage());
}else{
  void Promise.all([import('./App.tsx'),restoreCaptionFonts().catch(error=>console.warn('Custom caption fonts could not be restored:',error))]).then(([{default:App}])=>createRoot(document.getElementById('root')!).render(<App />));
}
