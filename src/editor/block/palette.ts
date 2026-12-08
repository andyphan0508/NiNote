import { tk } from '../../lib/tk';

/** Fixed colour palette. Only these values are ever written to / read from Markdown. */
export const PALETTE = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export type PaletteColor = (typeof PALETTE)[number];
export const isColor = (v: unknown): v is PaletteColor => typeof v === 'string' && (PALETTE as readonly string[]).includes(v);
export const COLOR_LABEL: Record<PaletteColor, string> = {
  gray: tk('Xám'), brown: tk('Nâu'), orange: tk('Cam'), yellow: tk('Vàng'), green: tk('Xanh lá'), blue: tk('Xanh dương'), purple: tk('Tím'), pink: tk('Hồng'), red: tk('Đỏ'),
};
export const colorRe = PALETTE.join('|');

/** Font family / size whitelists (stored as data-font / data-size on the colour span). Default = no attribute. */
export const FONTS = ['serif', 'mono', 'rounded'] as const;
export const SIZES = ['sm', 'lg', 'xl'] as const;
export const FONT_LABEL: Record<(typeof FONTS)[number], string> = { serif: 'Serif', mono: 'Mono', rounded: tk('Bo tròn') };
export const SIZE_LABEL: Record<(typeof SIZES)[number], string> = { sm: tk('Nhỏ'), lg: tk('Lớn'), xl: tk('Rất lớn') };
export const ALIGNS = ['center', 'right', 'justify'] as const;
export const isIn = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
export const fontRe = FONTS.join('|');
export const sizeRe = SIZES.join('|');
export const alignRe = ALIGNS.join('|');
