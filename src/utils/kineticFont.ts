import * as opentype from 'opentype.js';
import { fallbackLetters, seedKineticKeyframes, type KineticLetter, type KineticTextData } from './kineticType';

function lettersFromFont(font: opentype.Font, text: string): KineticLetter[] {
  const size = 100;
  let penX = 0;
  const out: KineticLetter[] = [];
  for (const char of text) {
    const glyph = font.charToGlyph(char);
    const path = glyph.getPath(penX, 0, size);
    out.push({ char, base: path.commands.map(cmd => ({
      type: cmd.type as KineticLetter['base'][number]['type'],
      x: cmd.x ?? penX, y: cmd.y ?? 0,
      x1: 'x1' in cmd ? cmd.x1 : undefined,
      y1: 'y1' in cmd ? cmd.y1 : undefined,
      x2: 'x2' in cmd ? cmd.x2 : undefined,
      y2: 'y2' in cmd ? cmd.y2 : undefined,
    })) });
    penX += (glyph.advanceWidth ?? size * 0.6) * (size / font.unitsPerEm);
  }
  return out;
}

/** Build kinetic layer data from the bundled OFL font; honest
 *  geometric fallback if the font cannot load. */
export async function buildKineticData(text: string, fill: string, duration: number): Promise<KineticTextData> {
  const clean = (text || 'HUNGRY').slice(0, 24);
  try {
    const res = await fetch('/fonts/ArchivoBlack-Regular.ttf');
    if (!res.ok) throw new Error(String(res.status));
    const font = opentype.parse(await res.arrayBuffer());
    const letters = lettersFromFont(font, clean);
    return { letters, keyframes: seedKineticKeyframes(letters, fill, duration), fill, fontName: 'Archivo Black (built-in)' };
  } catch {
    const letters = fallbackLetters(clean);
    return { letters, keyframes: seedKineticKeyframes(letters, fill, duration), fill, fontName: 'geometric fallback (font failed to load)' };
  }
}
