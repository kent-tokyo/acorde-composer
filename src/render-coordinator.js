(function initRenderCoordinator(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AcordeRenderCoordinator = api;
})(typeof globalThis === 'object' ? globalThis : this, function renderCoordinatorFactory() {
  'use strict';

  // Renders one at a time. Requests made while one is running share the next
  // one, so holding a key does not queue a drawing for every note, and every
  // drawing builds on the one on screen.
  class RenderCoordinator {
    constructor() {
      this.revision = 0;
      this.running = null;
      this.queued = null;
      this.latest = null;
    }

    render(render, apply) {
      this.latest = { render, apply };
      if (!this.queued) {
        if (!this.running) return this.start();
        const next = () => this.start();
        this.queued = this.running.then(next, next);
      }
      return this.queued;
    }

    start() {
      this.queued = null;
      const { render, apply } = this.latest;
      const revision = this.revision;
      const running = (async () => {
        const value = await render();
        // A score loaded meanwhile is already on screen.
        if (revision !== this.revision) return { applied: false, value: null };
        apply(value);
        return { applied: true, value };
      })();
      this.running = running;
      const done = () => {
        if (this.running === running) this.running = null;
      };
      running.then(done, done);
      return running;
    }

    commit(value, apply) {
      ++this.revision;
      apply(value);
      return value;
    }

    invalidate() {
      return ++this.revision;
    }
  }

  return { RenderCoordinator };
});
