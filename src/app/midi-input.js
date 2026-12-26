// Note entry from a MIDI keyboard.
function installMidiInputControl() {
  const selector = document.createElement('select');
  selector.id = 'midi-input-select';
  selector.setAttribute('aria-label', 'MIDI input device');
  const status = document.createElement('span');
  status.id = 'midi-input-status';
  status.className = 'muted';
  status.textContent = 'MIDI off';
  insertMetaControl(selector);
  const button = addMetaButton('midi-input-button', 'MIDI input');
  insertMetaControl(status);
  selector.addEventListener('change', () => {
    mixerState.midiInputId = selector.value;
    saveMixer();
    if (!midiAccess || !midiInput) return;
    const next = [...midiAccess.inputs.values()].find((input) => input.id === selector.value);
    if (!next) return;
    midiInput.onmidimessage = null;
    midiInput = next;
    midiInput.onmidimessage = handleMessage;
    button.textContent = 'Disconnect MIDI';
    status.textContent = `MIDI: ${next.name || 'connected'}`;
  });
  let midiAccess = null;
  const refreshInputs = () => {
    if (!midiAccess) return;
    const previous = selector.value;
    const inputs = [...midiAccess.inputs.values()];
    selector.replaceChildren(
      ...inputs.map((input) => {
        const option = document.createElement('option');
        option.value = input.id;
        option.textContent = input.name || `MIDI input ${input.id}`;
        return option;
      }),
    );
    const preferred = mixerState.midiInputId;
    if (inputs.some((input) => input.id === preferred)) selector.value = preferred;
    else if (inputs.some((input) => input.id === previous)) selector.value = previous;
    selector.disabled = inputs.length === 0;
  };
  const handleMessage = async ({ data, timeStamp }) => {
    const [command, midi, velocity] = data || [];
    if ((command & 0xf0) !== 0x90 || !velocity || !currentScore) return;
    // While a graded practice pass runs, the keyboard is played, not typed with.
    if (practiceTake) {
      practiceTake.played.push({ time_secs: ((timeStamp || performance.now()) - practiceTake.startMs) / 1000, pitch_midi: midi });
      return;
    }
    const part = currentScore.parts?.[activePartIndex];
    const staffIndex = Number($('staff-select')?.value || 0);
    const staff = part?.staves?.[staffIndex];
    const measureIndex = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex ? selectedAddress.measure : 0;
    const voiceIndex = selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex ? selectedAddress.voice : activeVoiceIndex;
    const voice = staff?.measures?.[measureIndex]?.voices?.[voiceIndex];
    if (!voice) return;
    const selected =
      selectedAddress?.part === activePartIndex && selectedAddress?.staff === staffIndex && selectedAddress.measure === measureIndex && selectedAddress.voice === voiceIndex
        ? selectedAddress.note
        : undefined;
    try {
      await writeNote(
        {
          part: activePartIndex,
          staff: staffIndex,
          measure: measureIndex,
          voice: voiceIndex,
          index: window.AcordeNoteEntry.insertionIndex(voice, selected),
          pitch: pitchFromMidi(midi),
          ...toolbarValue(),
        },
        'MidiInputNote',
      );
    } catch (error) {
      status.textContent = `MIDI error: ${userFacingError(error)}`;
    }
  };
  const handleStateChange = ({ port }) => {
    refreshInputs();
    if (port === midiInput && port.state === 'disconnected') {
      midiInput = null;
      button.textContent = 'MIDI input';
      status.textContent = 'MIDI disconnected';
    }
  };
  button.addEventListener('click', async () => {
    if (midiInput) {
      midiInput.onmidimessage = null;
      midiInput = null;
      button.textContent = 'MIDI input';
      status.textContent = 'MIDI off';
      return;
    }
    if (!navigator.requestMIDIAccess) {
      status.textContent = 'Web MIDI unavailable';
      return;
    }
    try {
      midiAccess = await navigator.requestMIDIAccess();
      midiAccess.onstatechange = handleStateChange;
      refreshInputs();
      const input = [...midiAccess.inputs.values()].find((candidate) => candidate.id === selector.value) || [...midiAccess.inputs.values()][0];
      if (!input) {
        status.textContent = 'No MIDI input';
        return;
      }
      selector.value = input.id;
      mixerState.midiInputId = input.id;
      saveMixer();
      midiInput = input;
      midiInput.onmidimessage = handleMessage;
      button.textContent = 'Disconnect MIDI';
      status.textContent = `MIDI: ${input.name || 'connected'}`;
    } catch (error) {
      status.textContent = `MIDI denied: ${userFacingError(error)}`;
    }
  });
}
