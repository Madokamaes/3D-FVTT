// One sample spans the board, auxiliary shadows, HDR and post-processing.
// The renderer belongs exclusively to this view. Never block on the GPU.
function percentile(samples, fraction) {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a,b) => a-b);
  return Math.round(sorted[Math.ceil(sorted.length*fraction)-1]*10)/10;
}

export function createFrameMetrics(renderer) {
  const info = renderer.info;
  if (!info?.reset) return;
  const auto = info.autoReset;
  info.autoReset = false;
  const intervals = [], cpu = [], gpu = [];
  let last, started, sampling, gpuAt = -Infinity, active, pending, gl, ext, calls, triangles;
  try {
    gl = renderer.getContext();
    if (gl?.beginQuery) ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  } catch { /* Optional extension. */ }
  const push = (list,value,max = 120) => {
    if (!Number.isFinite(value) || value < 0) return;
    if (list.length >= max) list.shift();
    list.push(value);
  };
  function finishQuery() {
    if (!active) return;
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    pending = active;
    active = null;
  }
  function reset() {
    last = null;
    intervals.length = cpu.length = gpu.length = 0;
    calls = triangles = null;
    if (ext) {
      try {
        finishQuery();
        if (pending) gl.deleteQuery(pending);
      } catch { ext = null; }
      pending = active = null;
    }
  }
  return {
    reset,
    begin(time, live) {
      info.reset();
      sampling = live;
      if (!live) return;
      started = performance.now();
      if (last != null) push(intervals, time-last);
      last = time;
      if (!ext) return;
      try {
        finishQuery();
        if (pending) {
          if (!gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) return;
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.length = 0;
          else push(gpu, gl.getQueryParameter(pending, gl.QUERY_RESULT)/1e6, 24);
          gl.deleteQuery(pending);
          pending = null;
        }
        if (time - gpuAt >= 250 && !gl.isContextLost()) {
          gpuAt = time;
          if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
          active = gl.createQuery();
          if (active) gl.beginQuery(ext.TIME_ELAPSED_EXT,active);
        }
      } catch { ext = null; }
    },
    finish() {
      if (ext) try { finishQuery(); } catch { ext = null; }
      calls = info.render.calls;
      triangles = info.render.triangles;
      if (sampling) push(cpu,performance.now()-started);
    },
    report() {
      const sum = intervals.reduce((a,b) => a+b,0);
      return { samples: intervals.length, fps: sum ? Math.round(1000*intervals.length/sum) : null,
        frameP50Ms:percentile(intervals,.5), frameP95Ms:percentile(intervals,.95),
        cpuP95Ms:percentile(cpu,.95), gpuSamples:gpu.length, gpuP95Ms:percentile(gpu,.95),
        drawCalls:calls, triangles, programs:info.programs?.length ?? null,
        width:renderer.domElement.width, height:renderer.domElement.height };
    },
    dispose() { reset(); info.autoReset = auto; }
  };
}
