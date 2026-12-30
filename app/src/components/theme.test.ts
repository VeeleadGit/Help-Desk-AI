import { buildTheme, contrastWithWhite, themeVariables } from './theme';

const site = { themePrimary: '#03787c', themeDarkAlt: '#026c70', themeDark: '#025c5f', themeDarker: '#014446', themeLighter: '#c2e4e5', themeLighterAlt: '#f2fafa' };

describe('theme', () => {
  it('has the colours of the product until an admin chooses those of the site', () => {
    expect(buildTheme({ palette: site }).palette.themePrimary).toBe('#4f46e5');
    expect(buildTheme({ palette: site }, 'site').palette).toMatchObject({ themePrimary: '#03787c', themeDark: '#025c5f', neutralPrimary: '#0f172a' });
  });

  it('takes a darker colour of the site when white text would not be readable on the main one', () => {
    expect(contrastWithWhite('#ffffff')).toBeCloseTo(1);
    expect(contrastWithWhite('#323f7c')).toBeCloseTo(9.8, 1);
    const pale = { themePrimary: '#ffb900', themeDarkAlt: '#d49a00', themeDark: '#8a6400', themeDarker: '#5c4300' };
    expect(buildTheme({ palette: pale }, 'site').palette).toMatchObject({ themePrimary: '#8a6400', themeDarkAlt: '#8a6400', themeDarker: '#5c4300' });
    expect(buildTheme({ palette: { themePrimary: '#ffb900' } }, 'site').palette.themePrimary).toBe('#4f46e5');
  });

  it('leaves a high-contrast theme of the host as it is', () => {
    const theme = buildTheme({ isInverted: true, palette: { themePrimary: '#ffff01' }, semanticColors: { bodyBackground: '#000000', bodyText: '#ffffff', link: '#ffff01' } });
    expect(themeVariables(theme)).toMatchObject({ '--hd-page': '#000000', '--hd-link': '#ffff01', '--hd-accent': '#ffff01' });
  });
});
