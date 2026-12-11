const rounded = value => Math.round(value * 100) / 100;

function rect({ left, top, width, height }) {
  return {
    left: rounded(left),
    top: rounded(top),
    width: rounded(width),
    height: rounded(height),
  };
}

function areaInside(inner, outer) {
  const left = Math.max(inner.left, outer.left);
  const right = Math.min(inner.left + inner.width, outer.left + outer.width);
  const top = Math.max(inner.top, outer.top);
  const bottom = Math.min(inner.top + inner.height, outer.top + outer.height);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}

export function observeBox(target, container) {
  const viewport = rect(container.getBoundingClientRect());
  const box = target ? rect(target.getBoundingClientRect()) : null;
  const area = box?.width && box.height ? areaInside(box, viewport) / (box.width * box.height) : 0;
  return { viewport, target: box, area, innerTop: container.scrollTop };
}

export function rawPosition(view, target) {
  const before = observeBox(target, view);
  return {
    x: Math.round(view.scrollLeft),
    y: Math.round(view.scrollTop),
    offset: before.target ? rounded(before.target.top - before.viewport.top) : null,
    window: [before.viewport.width, before.viewport.height],
  };
}

export function jumpToSection(view, sheet, section) {
  const match = Array.from(sheet.querySelectorAll('[data-section]')).find(node => node.dataset.section === section);
  if (!match) return false;
  const pad = match.getBoundingClientRect().top - view.getBoundingClientRect().top;
  view.scrollTo({ top: view.scrollTop + pad, behavior: 'instant' });
  return true;
}

// The sticky view banner overlaps the top of the scrollport; keep the target clear of it.
const bannerHeight = 35;

export function revealNode(view, target, margin = 12) {
  if (!view || !target) return false;
  const viewport = view.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  const minTop = viewport.top + bannerHeight + margin;
  const maxBottom = viewport.bottom - margin;
  let delta = 0;
  if (box.top < minTop) delta = box.top - minTop;
  else if (box.bottom > maxBottom) delta = box.bottom - maxBottom;
  const limit = Math.max(0, (view.scrollHeight ?? 0) - (view.clientHeight ?? 0));
  const next = Math.min(Math.max(0, view.scrollTop + delta), limit);
  if (typeof view.scrollTo === 'function') {
    view.scrollTo({ left: view.scrollLeft ?? 0, top: next, behavior: 'instant' });
  } else {
    view.scrollTop = next;
  }
  const settled = target.getBoundingClientRect();
  return settled.top >= viewport.top + bannerHeight - 1 && settled.bottom <= viewport.bottom + 1;
}

export function sectionCoverage(view, sheet) {
  return Array.from(sheet.querySelectorAll('[data-section]')).map(el => {
    const sample = observeBox(el, view);
    return {
      section: el.dataset.section,
      visible: sample.area,
      top: sample.target.top - sample.viewport.top,
    };
  });
}
