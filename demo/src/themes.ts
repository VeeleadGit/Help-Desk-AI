import { createTheme } from '@fluentui/react';
import type { IHostTheme } from '../../app/src/components';
import type { ThemeName } from './options';

/** Close to the dark and high-contrast themes of Microsoft Teams. Not read from a real client. */
const dark = createTheme({
  isInverted: true,
  palette: {
    themePrimary: '#7f85f5', themeLighterAlt: '#05050a', themeLighter: '#141527', themeLight: '#262849', themeTertiary: '#4c5093', themeSecondary: '#7075d7',
    themeDarkAlt: '#8c91f6', themeDark: '#9da2f7', themeDarker: '#b7baf9', neutralLighterAlt: '#292929', neutralLighter: '#333333', neutralLight: '#3d3d3d', neutralQuaternaryAlt: '#454545',
    neutralQuaternary: '#4d4d4d', neutralTertiaryAlt: '#666666', neutralTertiary: '#c8c8c8', neutralSecondary: '#d0d0d0', neutralPrimaryAlt: '#dadada', neutralPrimary: '#ffffff',
    neutralDark: '#f4f4f4', black: '#f8f8f8', white: '#1f1f1f'
  }
});
const contrast = createTheme({
  isInverted: true,
  palette: {
    themePrimary: '#1aebff', themeLighterAlt: '#010a0a', themeLighter: '#042529', themeLight: '#08464d', themeTertiary: '#0f8d99', themeSecondary: '#17cfe0', themeDarkAlt: '#31edff',
    themeDark: '#4df0ff', themeDarker: '#78f3ff', neutralLighterAlt: '#000000', neutralLighter: '#000000', neutralLight: '#000000', neutralQuaternaryAlt: '#000000', neutralQuaternary: '#000000',
    neutralTertiaryAlt: '#000000', neutralTertiary: '#c8c8c8', neutralSecondary: '#d0d0d0', neutralPrimaryAlt: '#dadada', neutralPrimary: '#ffffff', neutralDark: '#f4f4f4', black: '#f8f8f8', white: '#000000'
  }
});

const pick = ({ isInverted, palette, semanticColors, fonts }: typeof dark): IHostTheme => ({ isInverted, palette, semanticColors, fonts });
export const hostThemes: Record<ThemeName, IHostTheme | undefined> = { light: undefined, dark: pick(dark), contrast: pick(contrast) };
