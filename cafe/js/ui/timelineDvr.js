/**
 * Bottom Bar — Time Machine Replay (DVR) & Event Timeline
 */

import { formatSimTime } from '../core/stateStore.js';
import { drawDvrSparkline } from './charts.js';

export class TimelineDvrUI {
  constructor(stateStore) {
    this.stateStore = stateStore;
    this.elModeBadge = document.getElementById('dvr-mode-badge');
    this.elLiveBtn = document.getElementById('btn-dvr-live');
    this.elScrubber = document.getElementById('dvr-scrubber');
    this.elTimeLabel = document.getElementById('dvr-time-label');
    this.elSparkline = document.getElementById('dvr-sparkline');
    this.elEventsStrip = document.getElementById('dvr-events-strip');

    this.bindEvents();
  }

  bindEvents() {
    this.elScrubber.addEventListener('input', () => {
      const snaps = this.stateStore.dvr.snapshots;
      if (snaps.length === 0) return;
      const idx = Number(this.elScrubber.value);
      if (idx >= snaps.length - 1) {
        this.stateStore.dvr.mode = 'live';
        this.stateStore.dvr.replayIndex = snaps.length - 1;
      } else {
        this.stateStore.dvr.mode = 'replay';
        this.stateStore.dvr.replayIndex = idx;
      }
      this.stateStore.notify('dvr');
    });

    this.elLiveBtn.addEventListener('click', () => {
      this.stateStore.dvr.mode = 'live';
      this.stateStore.dvr.replayIndex = Math.max(0, this.stateStore.dvr.snapshots.length - 1);
      this.stateStore.notify('dvr');
    });
  }

  render() {
    const snaps = this.stateStore.dvr.snapshots;
    const maxIdx = Math.max(0, snaps.length - 1);
    this.elScrubber.max = String(maxIdx);

    const isReplay = this.stateStore.dvr.mode === 'replay';
    const activeIdx = isReplay
      ? Math.max(0, Math.min(this.stateStore.dvr.replayIndex, maxIdx))
      : maxIdx;

    if (!isReplay) {
      this.elScrubber.value = String(maxIdx);
    }

    this.elModeBadge.textContent = isReplay ? 'REPLAY' : 'LIVE';
    this.elModeBadge.className = `badge ${isReplay ? 'badge-amber' : 'badge-green'}`;
    this.elLiveBtn.disabled = !isReplay;

    const snap = snaps[activeIdx];
    this.elTimeLabel.textContent = snap ? formatSimTime(snap.simTimeSec) : '--:--';

    drawDvrSparkline(this.elSparkline, snaps, activeIdx);

    // Render recent operational event chips
    const recentEvents = this.stateStore.dvr.events.slice(-4).reverse();
    this.elEventsStrip.innerHTML = recentEvents
      .map(
        (ev) => `
        <span class="event-chip event-${ev.severity}" title="${ev.label}">
          <span class="event-time">${formatSimTime(ev.simTimeSec)}</span>
          <span class="event-text">${ev.label}</span>
        </span>`
      )
      .join('');
  }
}
