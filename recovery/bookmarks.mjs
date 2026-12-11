import { rawPosition } from '../browser/viewport.mjs';
import { findSentence } from '../edition/catalog.mjs';

const stateLabels = {
  matched: '对应句已定位',
  review: '版次或引文已变，待复核',
  missing: '本版找不到对应句，待复核',
};

export class Bookmarks {
  #store;
  constructor(store) {
    this.#store = store;
  }

  get saved() {
    return this.#store.readSession('bookmark');
  }

  mark(view, node, setting, sentence) {
    const entry = findSentence(setting.edition, sentence);
    const item = {
      edition: setting.edition,
      measure: setting.measure,
      sentence,
      quote: entry?.text ?? '',
      section: entry?.section ?? null,
      name: entry?.sectionTitle ?? '正文',
      position: rawPosition(view, node),
      recordedAt: Date.now(),
    };
    return this.#store.saveSession('bookmark', item) ? item : null;
  }

  // Resolve the saved mark against the edition currently on screen. The original
  // quote and edition are kept as recorded; the current edition decides whether the
  // same reading identifier still carries the same wording.
  resolve(setting) {
    const mark = this.saved;
    if (!mark) return null;
    const current = findSentence(setting.edition, mark.sentence);
    const sameWording = Boolean(current) && current.text === mark.quote;
    const state = !current ? 'missing' : sameWording ? 'matched' : 'review';
    return {
      sentence: mark.sentence,
      edition: mark.edition,
      measure: mark.measure,
      quote: mark.quote,
      name: mark.name,
      section: mark.section,
      position: mark.position,
      recordedAt: mark.recordedAt,
      currentEdition: setting.edition,
      currentMeasure: setting.measure,
      currentQuote: current?.text ?? '',
      currentName: current?.sectionTitle ?? mark.name,
      currentSection: current?.section ?? null,
      present: Boolean(current),
      state,
      label: stateLabels[state],
      needsReview: state !== 'matched',
    };
  }

  // The paper sample needs both the original booking and this sample's wording.
  forPaper(setting, sentence) {
    const mark = this.resolve(setting);
    if (!mark || mark.sentence !== sentence) return null;
    return {
      sentence: mark.sentence,
      edition: mark.edition,
      measure: mark.measure,
      quote: mark.quote,
      position: mark.position,
      recordedAt: mark.recordedAt,
      currentEdition: mark.currentEdition,
      currentMeasure: mark.currentMeasure,
      currentQuote: mark.currentQuote,
      state: mark.state,
      label: mark.label,
      needsReview: mark.needsReview,
    };
  }
}
