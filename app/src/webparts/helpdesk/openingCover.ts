import { LOGO_SHAPE } from '../../components/logoShape';
import { isFullWindowWanted } from '../../shell/fullWindowChoice';

/** Never longer than this, whatever goes wrong: SharePoint then shows its page or its error. */
const LONGEST_MS = 20000;

/**
 * The outline of the app over the whole window while its files are loading, so that nobody watches SharePoint build its page.
 * Plain elements, because React and the styles are not there yet. Same place, height and colours as the header in
 * `Shell.module.scss`. Returns the function that takes it away.
 */
export function showOpeningCover(name: string): () => void {
  if (!isFullWindowWanted()) {
    return () => undefined;
  }
  const cover = document.createElement('div');
  cover.setAttribute('role', 'status');
  cover.setAttribute('aria-label', name);
  cover.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#f3f6fb';
  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:10px;box-sizing:border-box;height:64px;padding:0 20px;border-bottom:1px solid #e2e8f0;'
    + "background:#ffffff;color:#0f172a;font:700 16px/22px 'Segoe UI',sans-serif";
  const image = document.createElement('img');
  image.alt = '';
  image.width = image.height = 34;
  image.src = `data:image/svg+xml,${encodeURIComponent(LOGO_SHAPE)}`;
  const title = document.createElement('span');
  title.textContent = name;
  header.append(image, title);
  cover.append(header);
  document.body.append(cover);
  const timer = window.setTimeout(() => cover.remove(), LONGEST_MS);
  return () => {
    window.clearTimeout(timer);
    cover.remove();
  };
}
