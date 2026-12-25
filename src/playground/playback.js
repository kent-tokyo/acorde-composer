// Playing the original, the arrangement or only the accompaniment.
import { ARRANGE_COPY } from './copy.js';
import { withReedVoice } from './reed-voice.js';

export function accompanimentNotes(candidate) {
  return candidate.generated.filter((address) => address.part === 0 && address.staff > 0);
}

export function createPlayback({ acorde, $, language, setStatus, current, arrange }) {
  let audioBackend = null;
  let playbackTimer = null;
  let playbackFrame = null;
  let playbackGeneration = 0;
  let activePlayback = null;

  function stopPlayback() {
    playbackGeneration += 1;
    if (playbackTimer) clearTimeout(playbackTimer);
    playbackTimer = null;
    if (playbackFrame !== null) cancelAnimationFrame(playbackFrame);
    playbackFrame = null;
    activePlayback = null;
    $('playback-progress').value = 0;
    $('playback-time').textContent = '0:00';
    $('playback-position-label').textContent = { en: 'Ready to play', ja: '再生待ち', zh: '等待播放' }[language()];
    audioBackend?.stopAll();
    $('stop-button').disabled = true;
    ['play-source-button', 'play-arranged-button', 'play-accompaniment-button'].forEach((id) => $(id).removeAttribute('aria-current'));
  }

  async function playScore(which, requestedOffset = 0) {
    try {
      stopPlayback();
      const generation = playbackGeneration;
      const { source, candidate } = current();
      if (which !== 'source' && !candidate) return;
      const target = which === 'source' ? source : candidate.scoreJson;
      let events = JSON.parse(acorde.to_playback_events_ex(target, '{}'));
      if (which === 'accompaniment') {
        const generated = new Set(accompanimentNotes(candidate).map((addr) => `${addr.part}:${addr.staff}:${addr.measure}:${addr.voice}:${addr.note}`));
        events = events.filter((event) => generated.has(event.address));
      }
      if (!events.length) throw new Error('No playable notes in this selection.');
      const duration = Math.max(...events.map((event) => event.time_secs + event.duration_secs)) + 0.15;
      const offset = Math.min(Math.max(0, requestedOffset), Math.max(0, duration - 0.15));
      events = events
        .filter((event) => event.time_secs + event.duration_secs > offset)
        .map((event) => ({
          ...event,
          time_secs: Math.max(0, event.time_secs - offset),
          duration_secs: event.duration_secs - Math.max(0, offset - event.time_secs),
        }));
      audioBackend ||= new window.AcordeAudioBackend();
      const context = await audioBackend.resume();
      if (generation !== playbackGeneration) return;
      let simplifiedAudio = false;
      const scheduleParts = (prepared, timbre) => {
        const groups = [prepared.filter((event) => event.address?.split(':')[1] === '0'), prepared.filter((event) => event.address?.split(':')[1] !== '0')];
        groups.forEach((group, index) => {
          if (group.length)
            audioBackend.schedule(
              group,
              context.currentTime + 0.05,
              { timbre, volume: Number($(index === 0 ? 'melody-volume' : 'accompaniment-volume').value) / 100 },
              index === 0 ? 'melody' : 'accompaniment',
            );
        });
      };
      try {
        scheduleParts(withReedVoice(events));
      } catch {
        audioBackend.stopAll();
        scheduleParts(events, 'triangle');
        simplifiedAudio = true;
      }
      $('stop-button').disabled = false;
      $(`play-${which === 'source' ? 'source' : which === 'arranged' ? 'arranged' : 'accompaniment'}-button`).setAttribute('aria-current', 'true');
      const startedAt = performance.now() - offset * 1000;
      activePlayback = { which, startedAt, duration };
      const label = {
        en: { source: 'Original', arranged: 'Arrangement', accompaniment: 'Accompaniment' },
        ja: { source: '原曲', arranged: '編曲', accompaniment: '伴奏' },
        zh: { source: '原曲', arranged: '编曲', accompaniment: '伴奏' },
      }[language()][which];
      $('playback-position-label').textContent = label;
      const updatePosition = () => {
        if (generation !== playbackGeneration) return;
        const elapsed = Math.min(duration, (performance.now() - startedAt) / 1000);
        $('playback-progress').value = Math.round((100 * elapsed) / duration);
        $('playback-time').textContent = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`;
        if (elapsed < duration) playbackFrame = requestAnimationFrame(updatePosition);
      };
      playbackFrame = requestAnimationFrame(updatePosition);
      const playingCopy = ARRANGE_COPY[language()].playing.replace(
        '{which}',
        which === 'source' ? ARRANGE_COPY[language()].original : which === 'arranged' ? ARRANGE_COPY[language()].arranged : ARRANGE_COPY[language()].accompaniment,
      );
      setStatus(simplifiedAudio ? `${playingCopy} ${{ en: 'Using the simple sound.', ja: '簡易音源で再生しています。', zh: '正在使用简易音源。' }[language()]}` : playingCopy);
      playbackTimer = setTimeout(
        () => {
          if (generation !== playbackGeneration) return;
          if ($('loop-toggle').checked) playScore(which);
          else stopPlayback();
        },
        (duration - offset) * 1000,
      );
      return duration - offset;
    } catch (error) {
      stopPlayback();
      setStatus(String(error), true);
    }
  }

  function switchPlayback(which) {
    const offset = activePlayback && activePlayback.which !== which ? Math.max(0, (performance.now() - activePlayback.startedAt) / 1000) : 0;
    playScore(which, offset);
  }

  function updatePlaybackVolume(channel) {
    audioBackend?.setChannelControls(channel, { volume: Number($(channel === 'melody' ? 'melody-volume' : 'accompaniment-volume').value) / 100 });
  }

  async function compareScore() {
    if (!current().candidateScoreJson) arrange();
    if (!current().candidateScoreJson) return;
    const duration = await playScore('source');
    if (!duration) return;
    const generation = playbackGeneration;
    clearTimeout(playbackTimer);
    playbackTimer = setTimeout(() => {
      if (generation === playbackGeneration) playScore('arranged');
    }, duration * 1000);
  }

  function dispose() {
    stopPlayback();
    audioBackend?.dispose();
  }

  return { stopPlayback, switchPlayback, updatePlaybackVolume, compareScore, dispose };
}
