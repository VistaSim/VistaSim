// Append the next copy on the same playback clock, before the decoder drains.
// The loops use fragmented H.264 at High Profile level 4.2 or 3.2 (small).
function playContinuous(video, src) {
  // The native poster disappears on play(), even before the first frame is painted.
  if (video.classList.contains('loop') && video.poster) {
    video.style.background = `#0c0c0c url("${video.poster}") center / cover no-repeat`;
  }
  const period = Number(video.dataset.loopSeconds);
  const codec = src === video.dataset.smallSrc ? '640020' : '64002A';
  const mime = 'video/mp4; codecs="avc1.' + codec + '"';
  if (location.protocol === 'file:' || !window.MediaSource?.isTypeSupported(mime)) return false;
  const source = new MediaSource();
  const url = URL.createObjectURL(source);
  video.src = url;
  let busy = false;
  const update = (buffer, operation) => new Promise((resolve, reject) => {
    const done = event => {
      buffer.removeEventListener('updateend', done);
      buffer.removeEventListener('error', done);
      if (event.type === 'error') reject(new Error('SourceBuffer'));
      else resolve();
    };
    buffer.addEventListener('updateend', done);
    buffer.addEventListener('error', done);
    operation();
  });
  const fallback = () => {
    if (video.src !== url) return;
    const resume = !video.paused;
    video.src = src;
    URL.revokeObjectURL(url);
    if (resume) video.play().catch(() => {
      if (video === hero) motionState();
    });
  };
  // Rotation can replace this stream while the old request is still pending.
  const request = new AbortController();
  source.addEventListener('sourceclose', () => {
    request.abort();
    video.removeEventListener('error', fallback);
  }, {once:true});
  video.addEventListener('error', fallback, {once:true});
  source.addEventListener('sourceopen', async () => {
    try {
      // Some embedded browsers advance the MSE clock without presenting frames.
      // Sample on timeupdate rather than running JS for every 60 fps frame.
      if (video.requestVideoFrameCallback && video.classList.contains('loop')) {
        let pending = null, since = 0;
        function reset() {
          if (pending !== null) video.cancelVideoFrameCallback(pending);
          pending = null;
        }
        const options = {signal: request.signal};
        request.signal.addEventListener('abort', reset, {once:true});
        video.addEventListener('pause', reset, options);
        video.addEventListener('seeking', reset, options);
        video.addEventListener('timeupdate', () => {
          if (video.paused || video.seeking || document.hidden || video.src !== url) return reset();
          if (pending === null) {
            since = video.currentTime;
            pending = video.requestVideoFrameCallback(() => { pending = null; });
          } else if (video.currentTime - since >= 1.5) {
            reset();
            fallback();
          }
        }, options);
      }
      const buffer = source.addSourceBuffer(mime);
      const res = await fetch(src, {signal: request.signal, priority: 'low'});
      if (!res.ok) throw new Error('Video unavailable');
      const pieces = [];
      const reader = res.body.getReader();
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        pieces.push(value);
        await update(buffer, () => buffer.appendBuffer(value));
      }
      const bytes = await new Blob(pieces).arrayBuffer();
      pieces.length = 0;
      let next = period;
      async function queue() {
        if (busy || video.currentTime < next-5 || source.readyState !== 'open') return;
        busy = true;
        try {
          if (next >= 3*period) await update(buffer, () => buffer.remove(0,next-2*period));
          buffer.timestampOffset = next;
          await update(buffer, () => buffer.appendBuffer(bytes));
          next += period;
        } catch { fallback(); }
        finally { busy = false; }
      }
      video.addEventListener('timeupdate', queue);
      source.addEventListener('sourceclose', () => video.removeEventListener('timeupdate', queue), {once:true});
      queue();
    } catch { fallback(); }
  }, {once:true});
  return true;
}
