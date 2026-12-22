"""Local song recognition; original mix is never altered. Optional Demucs uses cached weights."""
import argparse, json, os, sys
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio

def main():
    p=argparse.ArgumentParser(); p.add_argument('audio', nargs='?'); p.add_argument('--model',default='base'); p.add_argument('--language',default='auto'); p.add_argument('--separate',action='store_true'); p.add_argument('--prepare-separation',action='store_true'); a=p.parse_args()
    if a.prepare_separation or a.separate:
        import torch
        from demucs.pretrained import get_model
        from demucs.apply import apply_model
        # Explicit preparation downloads weights. In normal use require the cached checkpoint.
        if not a.prepare_separation:
            from pathlib import Path
            cache=Path(torch.hub.get_dir())/'checkpoints'
            if not list(cache.glob('955717e8-*.th')): raise RuntimeError('Demucs weights missing. Run song_transcribe.py --prepare-separation first.')
        model=get_model('htdemucs'); model.cpu().eval()
        if a.prepare_separation:
            print('Vocal separation model ready.');return
    if not a.audio:p.error('audio required')
    audio=a.audio
    if a.separate:
        import numpy as np
        from demucs.audio import convert_audio
        stereo=decode_audio(audio,sampling_rate=model.samplerate,split_stereo=True)
        wav=torch.from_numpy(np.stack(stereo)).float()
        with torch.inference_mode():
            sources=apply_model(model,wav[None],device='cpu',shifts=0,split=True,overlap=.25,progress=False)[0]
        vocal=sources[model.sources.index('vocals')]
        audio=convert_audio(vocal,model.samplerate,16000,1).squeeze(0).cpu().numpy()
    whisper=WhisperModel(a.model,device='cpu',compute_type='int8',local_files_only=True)
    segments,info=whisper.transcribe(audio,language=None if a.language=='auto' else a.language,beam_size=5,vad_filter=False,word_timestamps=True,condition_on_previous_text=False,no_speech_threshold=0.8,task="transcribe")
    cues, words = collect_cues(segments, info.duration)
    print(json.dumps({'cues':cues,'words':words,'language':info.language,'durationSec':info.duration,'coveredSec':sum(c['endSec']-c['startSec'] for c in cues)},ensure_ascii=True))

def collect_cues(segments, duration):
    """Retain segment text if word alignment is incomplete; never invent missing lyrics."""
    cues=[]; words=[]
    for seg in segments:
        lower=cues[-1]['endSec'] if cues else 0
        start=max(lower,round(seg.start,3),0); end=min(round(duration,3),round(seg.end,3))
        text=' '.join(seg.text.split())
        if not text or end<=start: continue
        group=[]; aligned=[]; cursor=start
        for w in seg.words or []:
            ws=max(cursor,round(w.start,3)); we=min(end,round(w.end,3)); wt=w.word.strip()
            if not wt or we<=ws: continue
            aligned.append({'text':wt,'startSec':ws,'endSec':we}); cursor=we
        if ' '.join(w['text'] for w in aligned)!=text:
            # Keep the model's full text, but do not label estimated word timing as recognized.
            tokens=text.split(); count=(len(tokens)+5)//6
            for j in range(count):
                cs=round(start+(end-start)*j/count,3); ce=round(start+(end-start)*(j+1)/count,3)
                if ce>cs: cues.append({'text':' '.join(tokens[j*6:(j+1)*6]),'startSec':cs,'endSec':ce})
            continue
        for item in aligned:
            if group and (len(group)>=6 or item['startSec']-group[-1]['endSec']>.8 or item['endSec']-group[0]['startSec']>5):
                cues.append({'text':' '.join(x['text'] for x in group),'startSec':group[0]['startSec'],'endSec':group[-1]['endSec'],'words':group});group=[]
            group.append(item);words.append(item)
        if group:cues.append({'text':' '.join(x['text'] for x in group),'startSec':group[0]['startSec'],'endSec':group[-1]['endSec'],'words':group})
    return cues,words

if __name__=='__main__':main()
