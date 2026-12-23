import { restoreCaptionFonts } from './utils/captionFonts';
import {createRoot} from 'react-dom/client';
import './index.css';
import {AppRecoveryBoundary,AppRecoveryNotice} from './components/AppRecoveryBoundary';

if(new URLSearchParams(location.search).get('kinocraft-render')==='1'){
  void import('./components/OfflineStage').then(({mountOfflineStage})=>mountOfflineStage());
}else{
  const el=document.getElementById('root');if(el){const root=createRoot(el,{onCaughtError:()=>console.error('KinoCraft editor stopped during rendering.')});void Promise.all([import('./App.tsx'),restoreCaptionFonts().catch(()=>console.warn('Custom caption fonts could not be restored.'))]).then(([{default:App}])=>root.render(<AppRecoveryBoundary><App/></AppRecoveryBoundary>)).catch(()=>{console.error('KinoCraft editor failed to start.');root.render(<AppRecoveryNotice startup/>);});}
}
