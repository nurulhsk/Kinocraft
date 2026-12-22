# Song-to-Lyrics
Open Caption Studio > LyricMotion > Song-to-Lyrics. Upload original song, select recognition language, recognize locally or paste lyrics and mark start/end of each line while listening. Import SRT/LRC independently of existing scene boundaries. Exact chronological word matching aligns supplied lyrics to recognized words; unmatched lines are explicitly rejected. Review cues and word times, export SRT, or build lyric scenes (confirmation replaces all scenes and voiceover; previous project can be restored with Undo). Original song is used as narration media, with background music disabled to avoid a second soundtrack. No Gemini.

Existing Faster-Whisper setup is reused, including PyAV 18. Optional vocal separation is heavier and requires a separate Python 3.11 virtual environment if using the existing Python 3.13 installation. Example PowerShell (install Python 3.11 separately if needed):

```powershell
py -3.11 -m venv .lyric-venv
.\.lyric-venv\Scripts\python.exe -m pip install -r scripts/requirements-local-transcription.txt
.\.lyric-venv\Scripts\python.exe -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
.\.lyric-venv\Scripts\python.exe -m pip install demucs==4.0.1
.\.lyric-venv\Scripts\python.exe scripts/local_transcribe.py --prepare --model base
.\.lyric-venv\Scripts\python.exe scripts/song_transcribe.py --prepare-separation
$env:LYRIC_PYTHON = (Resolve-Path .\.lyric-venv\Scripts\python.exe).Path
npm run dev
```

Preparation requires internet; recognition uses cached models. Demucs CPU runtime can be substantial. Separation is optional; no change to PulseCut's Python interpreter. Word times are recognition estimates, manual cue edits invalidate prior word times. Repeated exact lines are counted, not inferred from music; gaps without recognized/imported cues display no text. Plain LRC uses next timestamp as cue end, so adjust instrumental gaps manually. Onset detection is heuristic, not a guaranteed musical beat grid. The original song file remains the playback/export media, not the isolated stem. Standard Caption Studio and existing presets remain available. New flow requires browser and real-model testing on target Windows machine.
