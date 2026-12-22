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
segments, info = model.transcribe(args.audio, language=None if args.language == 'auto' else args.language, beam_size=3, vad_filter=True, word_timestamps=True)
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
