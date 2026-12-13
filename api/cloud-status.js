export default function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const path = new URL(req.url || '/', 'https://kinocraft.invalid').pathname;
  if (req.method === 'GET' && path === '/api/health') {
    return res.status(200).json({ok:true,mode:'browser-only',rendering:false,transcription:false,productionTools:false});
  }
  return res.status(503).json({error:'This feature requires a connected Kinocraft rendering or transcription server. Browser editing and WebM export remain available.',code:'CLOUD_BACKEND_REQUIRED'});
}
