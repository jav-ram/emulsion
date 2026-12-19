// Web Worker. Runs the core off the page's main thread so the UI stays
// responsive. Later several of these run at once, one image tile each.
self.postMessage("worker ready");
