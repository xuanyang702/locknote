/**
 * Note images default to 300px tall (keeping aspect ratio, never wider than the editor).
 * MDXEditor renders images without an explicit size with height="inherit"; once the user
 * drags a resize handle the image gets numeric width/height attributes which are saved
 * into the note as <img width height>.
 */
export const DEFAULT_NOTE_IMAGE_HEIGHT = 300;

const EDITOR_IMAGE_SELECTOR = '[data-editor-block-type="image"] img';

function isUnsizedEditorImage(img: HTMLImageElement): boolean {
  const h = img.getAttribute('height');
  const w = img.getAttribute('width');
  const unsizedH = h === null || h === '' || h === 'inherit';
  const unsizedW = w === null || w === '' || w === 'inherit';
  return unsizedH && unsizedW;
}

/**
 * Wide images (e.g. panoramas) would be wider than the editor at 300px tall; CSS max-width
 * then shrinks the width but not the fixed height, which distorts them. Switch those to
 * width: 100% + height: auto so the aspect ratio is kept.
 */
export function fitDefaultEditorImage(img: HTMLImageElement): void {
  if (!isUnsizedEditorImage(img)) {
    if (img.dataset.lnDefaultFit) {
      img.style.removeProperty('width');
      img.style.removeProperty('height');
      delete img.dataset.lnDefaultFit;
    }
    return;
  }
  if (!img.complete || !img.naturalWidth || !img.naturalHeight) return;
  // The image's parent paragraph is not a reliable measure; use the editor content box.
  const container =
    img.closest<HTMLElement>('.ln-wysiwyg-content') ??
    img.closest<HTMLElement>('[contenteditable="true"]') ??
    img.parentElement;
  let available = 0;
  if (container) {
    const style = getComputedStyle(container);
    available =
      container.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  }
  if (!available) return;
  const widthAtDefaultHeight = (img.naturalWidth / img.naturalHeight) * DEFAULT_NOTE_IMAGE_HEIGHT;
  if (widthAtDefaultHeight > available) {
    img.style.setProperty('width', '100%');
    img.style.setProperty('height', 'auto');
    img.dataset.lnDefaultFit = 'wide';
  } else if (img.dataset.lnDefaultFit) {
    img.style.removeProperty('width');
    img.style.removeProperty('height');
    delete img.dataset.lnDefaultFit;
  }
}

/** Keep default-sized editor images proportional when the editor is narrow or resized. */
export function installEditorDefaultImageFit(root: HTMLElement): () => void {
  const fitAll = () => {
    root.querySelectorAll<HTMLImageElement>(EDITOR_IMAGE_SELECTOR).forEach(fitDefaultEditorImage);
  };
  const onLoad = (event: Event) => {
    const target = event.target;
    if (target instanceof HTMLImageElement && target.matches(EDITOR_IMAGE_SELECTOR)) {
      fitDefaultEditorImage(target);
    }
  };
  const observer = new MutationObserver(fitAll);
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['width', 'height', 'src'],
  });
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitAll) : null;
  resizeObserver?.observe(root);
  root.addEventListener('load', onLoad, true);
  fitAll();
  return () => {
    observer.disconnect();
    resizeObserver?.disconnect();
    root.removeEventListener('load', onLoad, true);
  };
}
