// All times use the navigation time origin. Keep one record per phase even
// when the view is reopened or the scene changes during loading.
const phases = ['foundryReady', 'canvasReady', 'open', 'sceneStart', 'boardBytesReady', 'boardMounted', 'charactersStart',
  'charactersReady', 'resourcesReady', 'compileStart', 'compileSubmitted', 'uploadStart', 'uploadsReady',
  'compileReady', 'shadersReady', 'frameSubmitted', 'gpuReady', 'completeFrame'];
const name = phase => 'fvtt3d.' + phase;

export function markEntry(phase) {
  const clock = globalThis.performance;
  if (!clock?.mark || !clock.clearMarks) return;
  const start = phases.indexOf(phase);
  // A scene switch in an already open view has no new panel-open event.
  if (phase === 'sceneStart' && clock.getEntriesByName?.(name('completeFrame'), 'mark')?.length)
    clock.clearMarks(name('open'));
  if (phase === 'open' || phase === 'sceneStart' || phase === 'resourcesReady') {
    for (const later of phases.slice(start + 1)) clock.clearMarks(name(later));
  }
  clock.clearMarks(name(phase));
  clock.mark(name(phase));
}

// Compilation and uploading overlap. These intervals should not be summed.
export function entryDurations(times = entryTimes()) {
  const span = (a,b) => Number.isFinite(times[a]) && Number.isFinite(times[b]) && times[b]>=times[a]
    ? times[b]-times[a] : null;
  return {
    openToFrame:span('open','completeFrame'), sceneToFrame:span('sceneStart','completeFrame'),
    sceneToBoard:span('sceneStart','boardMounted'), boardRead:span('sceneStart','boardBytesReady'),
    boardParseAndSetup:span('boardBytesReady','boardMounted'), characters:span('charactersStart','charactersReady'),
    charactersAfterBoard: Number.isFinite(times.boardMounted) && Number.isFinite(times.charactersReady)
      ? Math.max(0, times.charactersReady - times.boardMounted) : null,
    sceneryAndCharacters:span('boardMounted','resourcesReady'),
    prepareMaterials:span('resourcesReady','shadersReady'), submitCompilation:span('compileStart','compileSubmitted'),
    compilation:span('compileStart','compileReady'), textureUpload:span('uploadStart','uploadsReady'),
    firstRender:span('shadersReady','frameSubmitted'), gpuWait:span('frameSubmitted','gpuReady')
  };
}

export function entryTimes() {
  return Object.fromEntries(phases.map(phase => {
    const at = globalThis.performance?.getEntriesByName?.(name(phase), 'mark')?.[0]?.startTime;
    return [phase, Number.isFinite(at) ? Math.round(at) : null];
  }));
}
