declare module 'opentype.js' {
  export interface PathCommand {
    type: string;
    x?: number; y?: number;
    x1?: number; y1?: number;
    x2?: number; y2?: number;
  }
  export interface Glyph {
    advanceWidth?: number;
    getPath(x: number, y: number, fontSize: number): { commands: PathCommand[] };
  }
  export interface Font {
    unitsPerEm: number;
    charToGlyph(char: string): Glyph;
  }
  export function parse(buffer: ArrayBuffer): Font;
}
