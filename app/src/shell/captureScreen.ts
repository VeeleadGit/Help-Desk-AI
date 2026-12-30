const WIDEST = 1400;
const TIME_LIMIT = 6000;
const PSEUDO = /::?(before|after|hover|focus|focus-visible|focus-within|active|placeholder|selection|marker|-[a-z-]+)\b(\([^)]*\))?/g;

/** Style rules that apply to the element, as text. Style sheets of other servers cannot be read and are left out. */
function stylesFor(root: Element): string {
  const isUsed = (selector: string): boolean => {
    try {
      const plain = selector.replace(PSEUDO, '') || '*';
      return root.matches(plain) || !!root.querySelector(plain) || /(^|,)\s*(html|body|:root)\b/.test(plain);
    } catch {
      return true;
    }
  };
  const rules: string[] = [];
  Array.from(document.styleSheets).forEach(sheet => {
    try {
      Array.from(sheet.cssRules).forEach(rule => {
        if (rule instanceof CSSStyleRule ? isUsed(rule.selectorText) : !(rule instanceof CSSFontFaceRule || rule instanceof CSSKeyframesRule || rule instanceof CSSImportRule)) {
          rules.push(rule.cssText);
        }
      });
    } catch {
      // Not readable.
    }
  });
  return rules.join('\n');
}

/** A copy that looks the same: scrolled areas are moved, pictures of other files and typed text are left out. */
function copyOf(source: HTMLElement): HTMLElement {
  const copy = source.cloneNode(true) as HTMLElement;
  const originals = [source, ...Array.from(source.querySelectorAll<HTMLElement>('*'))];
  const copies = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))];
  originals.forEach((element, index) => {
    const target = copies[index];
    if (element.scrollTop > 0) {
      Array.from(target.children).forEach(child => {
        if (child instanceof HTMLElement) {
          child.style.transform = `translateY(${-element.scrollTop}px)`;
        }
      });
    }
    if (target.isContentEditable || element.getAttribute('contenteditable') === 'true') {
      target.textContent = '';
    }
  });
  copy.querySelectorAll('img, iframe, script, link').forEach(element => element.remove());
  copy.querySelectorAll('input').forEach(element => element.removeAttribute('value'));
  copy.querySelectorAll('textarea').forEach(element => { element.textContent = ''; });
  return copy;
}

/**
 * A picture of the app as it is on the screen, made by the browser itself: no question to the person, no other server and
 * nothing outside the app. Undefined where the browser does not allow it, for example Safari.
 */
export async function captureScreen(root: HTMLElement): Promise<Blob | undefined> {
  const { width, height } = root.getBoundingClientRect();
  const high = Math.min(height, window.innerHeight || height);
  if (!(width > 0) || !(high > 0)) {
    return undefined;
  }
  const page = document.createElement('div');
  page.setAttribute('style', `width:${width}px;height:${high}px;overflow:hidden;background:#fff;font-family:'Segoe UI',sans-serif`);
  const style = document.createElement('style');
  style.textContent = stylesFor(root);
  page.append(style, copyOf(root));
  const content = new XMLSerializer().serializeToString(page);
  const image = new Image();
  const isLoaded = new Promise<boolean>(resolve => {
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    setTimeout(() => resolve(false), TIME_LIMIT);
  });
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${high}"><foreignObject width="100%" height="100%">${content}</foreignObject></svg>`
  )}`;
  if (!(await isLoaded)) {
    return undefined;
  }
  const scale = Math.min(1, WIDEST / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(high * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    return undefined;
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob ?? undefined), 'image/jpeg', 0.85);
    } catch {
      resolve(undefined);
    }
  });
}
