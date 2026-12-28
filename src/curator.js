/** Curator VO slots. Files live at public/audio/curator-<id>.mp3 when generated. */
export const CURATOR_IDS = [
  'title',
  'steal-red',
  'steal-blue',
  'steal-green',
  'steal-ivory',
  'alarm',
  'win',
];

/** On-screen captions — always shown; VO is optional. */
export const CURATOR_LINES = {
  title: 'Steal a color. The world forgets it.',
  'steal-red': 'Vermillion leaves. Heat forgets its name.',
  'steal-blue': 'Ultramarine drains. The tide still answers.',
  'steal-green': 'Viridian withers. Grow what it dropped.',
  'steal-ivory': 'Lights die. Carry the last pale thing.',
  alarm: 'It knows. Run while a color remains.',
  win: 'You leave with the last color. Frames remember nothing.',
};

export const CAPTION_DURATION = {
  title: 3.6,
  'steal-red': 3.2,
  'steal-blue': 3.2,
  'steal-green': 3.2,
  'steal-ivory': 3.2,
  alarm: 3.0,
  win: 4.2,
};

/** @param {string} id */
export function curatorLine(id) {
  return CURATOR_LINES[id] || '';
}

/**
 * @param {'title'|'steal'|'alarm'|'win'} event
 * @param {string} [color]
 */
export function captionIdFor(event, color) {
  if (event === 'steal') return `steal-${color}`;
  return event;
}

/** @param {unknown} json */
export function parseCuratorManifest(json) {
  const available = new Set();
  if (!json || typeof json !== 'object' || Array.isArray(json)) return available;
  const list = /** @type {{available?: unknown}} */ (json).available;
  if (!Array.isArray(list)) return available;
  for (const id of list) {
    if (typeof id === 'string' && CURATOR_IDS.includes(id)) available.add(id);
  }
  return available;
}

/** @param {string} id */
export function curatorSrc(id) {
  return `audio/curator-${id}.mp3`;
}
