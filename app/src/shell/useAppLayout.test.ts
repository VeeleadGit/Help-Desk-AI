import { appLayout } from './useAppLayout';

const view = { width: 1440, height: 900 };

describe('appLayout', () => {
  it('fills the room under the bar of Microsoft 365 when the app is the whole page', () => {
    expect(appLayout({ top: 48, width: 1440 }, view)).toEqual({ size: 'wide', height: 850, isFilled: true });
    // SharePoint's app bar beside it, and the header of the site above it.
    expect(appLayout({ top: 148, width: 1392 }, view)).toEqual({ size: 'wide', height: 750, isFilled: true });
    expect(appLayout({ top: 0, width: 1024 }, { width: 1024, height: 768 })).toEqual({ size: 'medium', height: 766, isFilled: true });
  });

  it('stays a part of the page between other web parts', () => {
    expect(appLayout({ top: 420, width: 1204 }, view)).toEqual({ size: 'wide', isFilled: false });
    expect(appLayout({ top: 48, width: 560 }, view)).toEqual({ size: 'narrow', isFilled: false });
  });

  it('scrolls as a whole on a phone and at a high zoom, but reaches the end of the window', () => {
    expect(appLayout({ top: 48, width: 390 }, { width: 390, height: 844 })).toEqual({ size: 'narrow', height: 794, isFilled: false });
    expect(appLayout({ top: 48, width: 1000 }, { width: 1000, height: 420 })).toEqual({ size: 'medium', height: 370, isFilled: false });
  });

  it('has the whole window when it lies over the page', () => {
    expect(appLayout({ top: 0, width: 1440 }, view, true)).toEqual({ size: 'wide', height: 900, isFilled: true });
    expect(appLayout({ top: 0, width: 390 }, { width: 390, height: 844 }, true)).toEqual({ size: 'narrow', height: 844, isFilled: false });
  });
});
