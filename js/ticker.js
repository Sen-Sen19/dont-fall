// Keeps the HOST's game running while its tab is hidden.
// Browsers stop requestAnimationFrame and slow down page timers in a background tab, but timers
// inside a Web Worker keep going. Phones may still suspend the whole page (screen off, app switch).

const WORKER_SOURCE = `
  let timer = 0;
  onmessage = (e) => {
    clearInterval(timer);
    if (e.data > 0) timer = setInterval(() => postMessage(0), e.data);
  };
`;

// Calls onTick about every `ms` milliseconds. Returns { stop() }.
export function startTicker(onTick, ms) {
  let worker = null;
  try {
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = onTick;
    worker.postMessage(ms);
  } catch { /* workers blocked: the game pauses in a hidden tab, as before */ }
  return {
    stop() {
      if (worker) worker.terminate();
      worker = null;
    },
  };
}
