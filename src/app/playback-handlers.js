// Play, loop, selection playback and seeking. `selectionPlayButton` is created in app.js.
function bindTransportControls() {
  $('play-button').addEventListener('click', async () => {
    if ($('play-button').classList.contains('playing')) stopPlayback();
    else {
      try {
        await startPlayback();
      } catch (error) {
        stopPlayback();
        uiAlert(`再生できませんでした: ${userFacingError(error)}`);
      }
    }
  });
  const playButton = $('play-button');
  playButton?.setAttribute('aria-label', 'Play or stop score');
  const loopButton = $('loop-button');
  loopButton?.setAttribute('aria-label', 'Toggle loop playback');
  $('loop-button').addEventListener('click', () => {
    loopEnabled = !loopEnabled;
    $('loop-button').classList.toggle('active', loopEnabled);
    $('loop-button').title = loopEnabled && selectedRange ? `Loop measures ${selectedRange[0] + 1}–${selectedRange[1] + 1}` : 'Loop';
  });
  selectionPlayButton.addEventListener('click', async () => {
    if (!selectedRange) return;
    try {
      await startPlayback(0, selectedRange);
    } catch (error) {
      stopPlayback();
      uiAlert(`選択範囲を再生できませんでした: ${userFacingError(error)}`);
    }
  });
  $('transport-track').addEventListener('click', async (event) => {
    if (!currentScore || !playbackDuration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const offset = playbackDuration * Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    try {
      await startPlayback(offset);
    } catch (error) {
      stopPlayback();
      uiAlert(`シークできませんでした: ${userFacingError(error)}`);
    }
  });
}
