const priorities = ['board', 'character', 'environment', 'audio', 'background'];

export function createAssetScheduler(maxConcurrent = 3) {
  const queues = priorities.map(() => []);
  let active = 0;
  function pump() {
    while (active < maxConcurrent) {
      const job = queues.find(queue => queue.length)?.shift();
      if (!job) return;
      job.signal?.removeEventListener('abort', job.cancel);
      active++;
      // Hold the slot through consumption of the response body, not just headers.
      Promise.resolve().then(() => {
        job.signal?.throwIfAborted();
        return job.run();
      }).then(job.resolve, job.reject).finally(() => { active--; pump(); });
    }
  }
  return function schedule(priority, signal, run) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const queue = queues[priorities.indexOf(priority)];
      if (!queue) throw new RangeError('Unknown asset priority');
      const job = { signal, run, resolve, reject, cancel() {
        queue.splice(queue.indexOf(job), 1);
        reject(signal.reason);
      } };
      queue.push(job);
      signal?.addEventListener('abort', job.cancel, { once: true });
      pump();
    });
  };
}

export const scheduleAsset = createAssetScheduler();
