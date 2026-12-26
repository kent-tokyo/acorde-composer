// Open, save and MIDI export.
function bindFileControls() {
  $('open-button').addEventListener('click', async () => {
    if (dirty && !(await uiConfirm('Discard unsaved changes and open another score?'))) return;
    await attempt('楽譜を読み込めませんでした', async () => {
      const result = await window.acorde.openScore();
      if (result) applyOpenedScoreResult(result);
    });
  });
  $('recent-files-button').addEventListener('click', async () => {
    if (dirty && !(await uiConfirm('Discard unsaved changes and open a recent score?'))) return;
    try {
      const items = await window.acorde.recentFiles();
      if (!items.length) return uiAlert('最近使ったファイルはありません。');
      const choice = await uiPrompt(items.map((item, index) => `${index + 1}. ${item.name}`).join('\n'), '1');
      const index = Number(choice) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= items.length) return;
      await openRecentScoreAt(index, false);
    } catch (error) {
      uiAlert(`最近使った楽譜を開けませんでした: ${userFacingError(error)}`);
    }
  });
  $('save-button').addEventListener('click', () => saveCurrentDocument(false));
  $('midi-save-button').addEventListener('click', async () => {
    if (!currentScore) return uiAlert('先に楽譜を開いてください。');
    await attempt('MIDIを書き出せませんでした', async () => {
      const report = await window.acorde.serializeMidiReport(currentScore);
      showDiagnostics(report);
      const saved = await window.acorde.saveMidi({ suggestedName: 'morning-sketch.mid', data: report.output });
      if (saved) $('file-name').textContent = saved.split('/').pop();
    });
  });
}
// Draft recovery.
function bindRecoveryControls() {
  $('recover-button').addEventListener('click', async () => {
    await attempt('下書きを復旧できませんでした', async () => {
      openedLosses = [];
      openedLossCheck = null;
      const draft = recoverableDrafts[Number($('recovery-version').value) || 0];
      if (!draft?.score) throw new Error('Saved draft is unavailable');
      currentScore = await window.acorde.loadScore(draft.score);
      resetArrangement();
      currentDocumentId = window.acorde.detachDocument();
      selectedAddress = null;
      selectedRange = null;
      updateScoreHeader();
      $('file-name').textContent = 'Recovered draft';
      resetHistory();
      $('recovery').classList.add('hidden');
      revealQuickStartAfterRecovery();
      markDirty();
      // The old draft goes only once the new one is stored.
      persistAutosave().then((stored) => stored && draftStore.discard([draft.session]).catch(() => {}));
      removeStoredValue(LEGACY_AUTOSAVE_KEY);
      // Pages of the score shown before must not land on the recovered one.
      renderCoordinator.invalidate();
      await renderAndUpdateCurrentScore();
    });
  });
  $('discard-recovery').addEventListener('click', () => {
    removeStoredValue(LEGACY_AUTOSAVE_KEY);
    draftStore.discard(recoverableDrafts.map((draft) => draft.session)).catch(() => {});
    $('recovery').classList.add('hidden');
    revealQuickStartAfterRecovery();
  });
}
// OMR input and review.
function bindOmrControls() {
  $('omr-button').addEventListener('click', async () => {
    try {
      const input = await window.acorde.chooseOmrInput();
      if (!input) return;
      $('drop-zone').classList.add('processing');
      $('drop-zone').querySelector('strong').textContent = input.usable ? `${input.inputFormat.toUpperCase()} ready for review` : `OMR input unavailable (${input.reason})`;
      $('drop-zone').querySelector('span').textContent = input.usable ? `${input.path} · connect an approved OMR provider to create a draft` : 'Choose a bounded PNG, JPG, or PDF file';
      renderOmrReviewQueue();
    } catch (error) {
      $('drop-zone').querySelector('strong').textContent = `OMR input unavailable (${userFacingError(error)})`;
    }
  });
  $('omr-review-filter')?.addEventListener('change', renderOmrReviewQueue);
  window.addEventListener('omr-proposal-ready', async (event) => {
    if (!event.detail) return;
    try {
      const result = await loadOmrReviewProposal(event.detail);
      if (!result.usable) $('omr-review-summary').textContent = `Proposal unavailable: ${result.diagnostics.join(', ')}`;
    } catch (error) {
      $('omr-review-summary').textContent = `Review queue unavailable: ${userFacingError(error)}`;
    }
  });
}
function bindNewScoreButton() {
  $('new-button').addEventListener('click', async () => {
    if (dirty && !(await uiConfirm('Discard unsaved changes and create a new score?'))) return;
    await attempt('新規譜面を作成できませんでした', async () => {
      const result = await window.acorde.newScore();
      openedLosses = [];
      openedLossCheck = null;
      resetArrangement();
      currentDocumentId = result.documentId;
      currentScore = result.score;
      selectedAddress = null;
      selectedRange = null;
      resetHistory();
      updateScoreHeader();
      showDiagnostics(result.report);
      commitRenderedScore(result.svg);
      $('file-name').textContent = 'Untitled score';
      clearDirty();
    });
  });
}
// New score from a template.
function bindTemplateForm() {
  $('template-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (event.submitter?.value === 'cancel') {
      $('template-dialog').close();
      return;
    }
    if (dirty && !(await uiConfirm('Discard unsaved changes and create a new score?'))) return;
    await attempt('テンプレートから新規譜面を作成できませんでした', async () => {
      const result = await window.acorde.newScore($('template-select').value, newScoreTemplateOptions());
      openedLosses = [];
      openedLossCheck = null;
      resetArrangement();
      currentDocumentId = result.documentId;
      currentScore = result.score;
      selectedAddress = null;
      selectedRange = null;
      activePartIndex = 0;
      activeVoiceIndex = 0;
      resetHistory();
      updateScoreHeader();
      showDiagnostics(result.report);
      commitRenderedScore(result.svg);
      $('file-name').textContent = 'Untitled score';
      $('template-dialog').close();
      clearDirty();
      await applyNewScoreSetup();
    });
  });
}
