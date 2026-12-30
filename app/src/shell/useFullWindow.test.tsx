import { act, renderHook } from '@testing-library/react';
import { useFullWindow } from './useFullWindow';

describe('useFullWindow', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('starts with the full window and gives the SharePoint menus back until the next visit', () => {
    const { result, unmount } = renderHook(() => useFullWindow(true));
    expect(result.current.isFull).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.isFull).toBe(false);
    unmount();
    expect(renderHook(() => useFullWindow(true)).result.current.isFull).toBe(false);
  });

  it('never covers the page where the host does not allow it', () => {
    expect(renderHook(() => useFullWindow(false)).result.current).toMatchObject({ isAvailable: false, isFull: false });
  });
});
