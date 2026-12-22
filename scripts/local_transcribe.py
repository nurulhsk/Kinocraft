"""Offline CPU speech recognition. Model must be downloaded explicitly first."""
import argparse
import json
import sys
from faster_whisper import WhisperModel

parser = argparse.ArgumentParser()
parser.add_argument('audio', nargs='?')
parser.add_argument('--model', default='base')
parser.add_argument('--language', default='auto')
parser.add_argument('--prepare', action='store_true')
args = parser.parse_args()
model = WhisperModel(args.model, device='cpu', compute_type='int8', local_files_only=not args.prepare)
if args.prepare:
    print('Model ready for offline transcription.')
    sys.exit(0)
if not args.audio:
    parser.error('audio required')
# Bengali/Hindi: wider beam, no conditioning on previous text (stops
# hallucination loops), script initial prompt; task stays transcribe
# so the original script is preserved. English path unchanged.
_prompts = {'bn': 'বাংলা ভাষায় সঠিকভাবে লিখুন।', 'hi': 'हिंदी भाषा में सही ढंग से लिखें।', 'ar': 'اكتب باللغة العربية بشكل صحيح.'}
segments, info = model.transcribe(args.audio, language=None if args.language == 'auto' else args.language, beam_size=5 if args.language in ('bn', 'hi', 'ar') else 3, vad_filter=True, word_timestamps=True, task='transcribe', condition_on_previous_text=args.language not in ('bn', 'hi', 'ar'), initial_prompt=_prompts.get(args.language))
cues = []
for segment in segments:
    words = segment.words or []
    if words:
        group = []
        for word in words:
            group.append(word)
            if len(group) >= 8 or word.word.strip().endswith(('.', '!', '?', '।', '॥')) or group[-1].end - group[0].start >= 5:
                cues.append({'startSec': group[0].start, 'endSec': group[-1].end, 'text': ''.join(w.word for w in group).strip(), 'wordTimes': [{'text': w.word, 'startSec': w.start, 'endSec': w.end} for w in group]})
                group = []
        if group:
            cues.append({'startSec': group[0].start, 'endSec': group[-1].end, 'text': ''.join(w.word for w in group).strip(), 'wordTimes': [{'text': w.word, 'startSec': w.start, 'endSec': w.end} for w in group]})
    elif segment.text.strip():
        cues.append({'startSec': segment.start, 'endSec': segment.end, 'text': segment.text.strip()})
# Enforce monotonic timing at millisecond precision; discard only empty/zero-length results.
result = []
for cue in cues:
    start = max(round(cue['startSec'], 3), result[-1]['endSec'] if result else 0)
    end = round(cue['endSec'], 3)
    text = cue['text'].strip()
    if text and end > start:
        result.append({'startSec': start, 'endSec': end, 'text': text, 'wordTimes': cue.get('wordTimes', [])})
print(json.dumps({'cues': result, 'language': info.language}, ensure_ascii=True))
