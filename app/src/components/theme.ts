import { createTheme, type ITheme } from '@fluentui/react';
import type { BrandColors } from '../domain';

/** The part of the host theme that the web part receives. Every value can be missing. */
export interface IHostTheme {
  isInverted?: boolean;
  palette?: object;
  semanticColors?: object;
  fonts?: object;
}

type Palette = Partial<ITheme['palette']>;

/** Design system, "Type, spacing and shape": the font of SharePoint, with no download. */
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

/** Indigo acts; slate for text and surfaces. Every text pair reaches 4.5:1. */
const LIGHT: Palette = {
  themePrimary: '#4f46e5', themeDarkAlt: '#4a41d6', themeDark: '#4338ca', themeDarker: '#312e81', themeSecondary: '#6366f1', themeTertiary: '#a5b4fc',
  themeLight: '#c7d2fe', themeLighter: '#e0e7ff', themeLighterAlt: '#eef2ff',
  black: '#020617', neutralDark: '#0f172a', neutralPrimary: '#0f172a', neutralPrimaryAlt: '#1e293b', neutralSecondary: '#475569', neutralSecondaryAlt: '#64748b',
  neutralTertiary: '#94a3b8', neutralTertiaryAlt: '#cbd5e1', neutralQuaternary: '#d8dee9', neutralQuaternaryAlt: '#e2e8f0', neutralLight: '#e2e8f0',
  neutralLighter: '#f1f5f9', neutralLighterAlt: '#f8fafc', white: '#ffffff'
};
const DARK: Palette = {
  themePrimary: '#a5b4fc', themeDarkAlt: '#b4c0fd', themeDark: '#c7d2fe', themeDarker: '#e0e7ff', themeSecondary: '#818cf8', themeTertiary: '#4f46e5',
  themeLight: '#3730a3', themeLighter: '#312e81', themeLighterAlt: '#23224a',
  black: '#ffffff', neutralDark: '#f8fafc', neutralPrimary: '#f1f5f9', neutralPrimaryAlt: '#e2e8f0', neutralSecondary: '#cbd5e1', neutralSecondaryAlt: '#cbd5e1',
  neutralTertiary: '#94a3b8', neutralTertiaryAlt: '#475569', neutralQuaternary: '#3b475a', neutralQuaternaryAlt: '#334155', neutralLight: '#2b3648',
  neutralLighter: '#1f2937', neutralLighterAlt: '#1a2233', white: '#111827'
};

const isContrast = (host: IHostTheme): boolean => (host.semanticColors as { bodyBackground?: string } | undefined)?.bodyBackground?.toLowerCase() === '#000000';

/**
 * Text and surfaces are the same for every customer. The main colour is navy, or on request the one of the SharePoint site.
 * A high-contrast theme of the host stays as it is: the person needs exactly those colours.
 */
export function buildTheme(host: IHostTheme | undefined, colors: BrandColors = 'app'): ITheme {
  if (host && isContrast(host)) {
    return createTheme({
      isInverted: true, palette: (host.palette ?? {}) as Palette, semanticColors: (host.semanticColors ?? {}) as Partial<ITheme['semanticColors']>
    });
  }
  const isInverted = !!host?.isInverted;
  const site = (host?.palette ?? {}) as Palette;
  const palette = isInverted ? DARK : LIGHT;
  return createTheme({
    isInverted,
    defaultFontStyle: { fontFamily: FONT },
    palette: colors === 'site' && !isInverted ? { ...palette, ...siteColors(site) } : palette,
    semanticColors: isInverted ? {
      bodyBackground: '#111827', bodyText: '#f1f5f9', link: '#a5b4fc', linkHovered: '#c7d2fe', inputBorder: '#64748b', inputBackground: '#111827',
      primaryButtonBackground: '#4f46e5', primaryButtonBackgroundHovered: '#4338ca', primaryButtonBackgroundPressed: '#4338ca',
      primaryButtonText: '#ffffff', primaryButtonTextHovered: '#ffffff', primaryButtonTextPressed: '#ffffff',
      infoBackground: '#172554', successBackground: '#052e26', warningBackground: '#3a2a0a', severeWarningBackground: '#3a2a0a', errorBackground: '#3f1220'
    } : {
      infoBackground: '#eef2ff', successBackground: '#ecfdf5', warningBackground: '#fffbeb', severeWarningBackground: '#fffbeb', errorBackground: '#fff1f2',
      inputBorder: '#7c8aa0', inputBorderHovered: '#0f172a', buttonBorder: '#cbd5e1' }
  });
}

/** The colours of the site, when white text on them is readable (4.5:1). Otherwise the next darker one is the main colour. */
function siteColors(site: Palette): Palette {
  const main = [site.themePrimary, site.themeDarkAlt, site.themeDark, site.themeDarker].find(color => !!color && contrastWithWhite(color) >= 4.5);
  if (!main) {
    return {};
  }
  const result: Palette = { themePrimary: main };
  (['themeSecondary', 'themeTertiary', 'themeLight', 'themeLighter', 'themeLighterAlt'] as const).forEach(name => {
    if (site[name]) {
      result[name] = site[name];
    }
  });
  (['themeDarkAlt', 'themeDark', 'themeDarker'] as const).forEach(name => {
    const color = site[name];
    result[name] = color && contrastWithWhite(color) >= contrastWithWhite(main) ? color : main;
  });
  return result;
}

/** WCAG contrast of "#rrggbb" with white. Any other notation counts as unreadable. */
export function contrastWithWhite(color: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) {
    return 1;
  }
  const [red, green, blue] = match.slice(1).map(part => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05);
}

/**
 * CSS variables for all style files. State colours are fixed pairs for light and dark, each with a contrast of at least 4.5:1.
 */
export function themeVariables(theme: ITheme): Record<string, string> {
  const { palette, semanticColors } = theme;
  const hasContrast = semanticColors.bodyBackground === '#000000';
  const states = theme.isInverted
    ? {
        danger: '#f3a79c', dangerBg: '#3a1d1a', warning: '#fcd34d', warningBg: '#3a2a0a', success: '#6ee7b7', successBg: '#052e26',
        info: '#93c5fd', infoBg: '#172554', neutral: '#cbd5e1', neutralBg: '#1f2937', markerText: '#c7d2fe', markerBg: '#23224a', markerBorder: '#3730a3'
      }
    : {
        danger: '#b9443a', dangerBg: '#fdf3f1', warning: '#b45309', warningBg: '#fffbeb', success: '#047857', successBg: '#ecfdf5',
        info: '#1d4ed8', infoBg: '#eff6ff', neutral: '#475569', neutralBg: '#f1f5f9', markerText: '#4338ca', markerBg: '#eef2ff', markerBorder: '#c7d2fe'
      };
  return {
    // SharePoint sets a font for the whole page, a Teams tab may not. Dialogs stand outside our element and need it too.
    fontFamily: theme.fonts.medium.fontFamily ?? 'sans-serif',
    // Date fields, scroll bars and checkboxes of the browser follow it.
    colorScheme: theme.isInverted ? 'dark' : 'light',
    // The page behind the white cards.
    '--hd-page': hasContrast ? semanticColors.bodyBackground : theme.isInverted ? '#0b1220' : '#f3f6fb',
    // Head and every second row of a list, a little darker than the card.
    '--hd-list-head': hasContrast ? semanticColors.bodyBackground : theme.isInverted ? '#1e2540' : '#e9eefb',
    '--hd-list-even': hasContrast ? semanticColors.bodyBackground : theme.isInverted ? '#151d30' : '#f6f8fe',
    '--hd-list-late': hasContrast ? semanticColors.bodyBackground : theme.isInverted ? '#1d1c2b' : '#fffaf8',
    '--hd-bg': semanticColors.bodyBackground,
    '--hd-bg-subtle': palette.neutralLighterAlt,
    '--hd-bg-hover': palette.neutralLighter,
    '--hd-bg-selected': palette.themeLighterAlt,
    '--hd-text': semanticColors.bodyText,
    '--hd-text-subtle': palette.neutralSecondary,
    // Cards and page have the same black in a high-contrast theme: there the line is what separates them.
    '--hd-border': hasContrast ? semanticColors.inputBorder || semanticColors.bodyText : palette.neutralLight,
    '--hd-border-strong': palette.neutralSecondaryAlt,
    '--hd-accent': palette.themePrimary,
    '--hd-accent-hover': palette.themeDark,
    '--hd-accent-soft': palette.themeLighter,
    '--hd-accent-text': palette.white,
    // It must also be readable on selected and unread rows.
    '--hd-link': hasContrast ? semanticColors.link : palette.themePrimary,
    // Marks a place or a count.
    '--hd-marker': hasContrast ? semanticColors.bodyText : theme.isInverted ? '#818cf8' : '#4f46e5',
    '--hd-marker-text': states.markerText,
    '--hd-marker-bg': hasContrast ? semanticColors.bodyBackground : states.markerBg,
    '--hd-marker-border': hasContrast ? semanticColors.bodyText : states.markerBorder,
    '--hd-danger': states.danger,
    '--hd-danger-bg': states.dangerBg,
    '--hd-warning': states.warning,
    '--hd-warning-bg': states.warningBg,
    '--hd-success': states.success,
    '--hd-success-bg': states.successBg,
    '--hd-info': states.info,
    '--hd-info-bg': states.infoBg,
    '--hd-neutral': states.neutral,
    '--hd-neutral-bg': states.neutralBg,
    // Marks of charts, checked for colour blindness and contrast on the card of each theme. Text never has these colours.
    '--hd-chart-new': theme.isInverted ? '#7376f1' : '#4f46e5',
    '--hd-chart-done': theme.isInverted ? '#149c8c' : '#0d9488',
    '--hd-chart-late': '#d9604c',
    // Parts of a whole, always in this order. The first two are the ones above.
    '--hd-part-1': theme.isInverted ? '#7376f1' : '#4f46e5',
    '--hd-part-2': theme.isInverted ? '#149c8c' : '#0d9488',
    '--hd-part-3': theme.isInverted ? '#c27c10' : '#d97706',
    '--hd-part-4': theme.isInverted ? '#2f8fc9' : '#2f8ac4',
    '--hd-part-5': theme.isInverted ? '#c4528f' : '#c2418f',
    // Outline of a page that is still being read.
    '--hd-bone': theme.isInverted ? '#1f2937' : '#e9edf3',
    '--hd-bone-light': theme.isInverted ? '#334155' : '#f8fafc',
    '--hd-space-xs': '4px',
    '--hd-space-s': '8px',
    '--hd-space-m': '16px',
    '--hd-space-l': '24px',
    '--hd-space-xl': '32px',
    '--hd-radius': '12px',
    '--hd-radius-s': '8px',
    '--hd-shadow': theme.isInverted ? 'none' : '0 1px 2px rgb(15 23 42 / 4%)'
  };
}

/** Shape and size of the controls of Fluent UI, so that every screen has the same ones. */
export const controlStyles = {
  DefaultButton: { styles: { root: { minHeight: 38, height: 'auto', padding: '0 14px', borderRadius: 8, fontSize: 13 }, label: { margin: '0 2px', lineHeight: 18 } } },
  IconButton: { styles: { root: { width: 36, height: 36, borderRadius: 8 }, rootHovered: { borderRadius: 8 } } },
  TextField: { styles: { root: { marginBottom: 12 }, fieldGroup: { minHeight: 36, borderRadius: 8, selectors: { ':after': { borderRadius: 8 } } }, field: { borderRadius: 8 } } },
  Dropdown: {
    styles: {
      root: { marginBottom: 12 },
      title: { height: 36, lineHeight: 34, borderRadius: 8 }, caretDownWrapper: { height: 36, lineHeight: 36 },
      dropdown: { selectors: { ':focus:after': { borderRadius: 8 } } }
    }
  },
  SearchBox: { styles: { root: { height: 38, borderRadius: 8, selectors: { ':after': { borderRadius: 8 } } } } },
  Modal: { styles: { main: { borderRadius: 12 } } },
  MessageBar: { styles: { root: { borderRadius: 8 } } },
  Pivot: { styles: { root: { display: 'flex', flexWrap: 'wrap', whiteSpace: 'normal' }, link: { fontSize: 14 } } }
} as const;
