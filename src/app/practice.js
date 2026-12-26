// Practice passes and their history.
async function practicePass(range, pass) {
  const base = Number($('bpm-select').value) || currentScore?.settings?.tempo_bpm || 120;
  const options = practiceDialog.settings();
  try {
    // The count-in leads into the first pass only.
    await startPlayback(0, range, window.AcordePractice.tempo(base, pass, options), { ...options, countIn: pass ? 0 : options.countIn });
    if (!$('play-button').classList.contains('playing')) return;
    $('practice-button').classList.add('active');
    $('practice-button').textContent = `練習 ${window.AcordePractice.percent(pass, options)}%`;
    if (practiceRun) practiceRun.pass = pass;
    onPlaybackEnd = (take) => {
      const result = take ? window.AcordePractice.grade(take.expected, take.played) : null;
      if (practiceRun) {
        practiceRun.passes += 1;
        practiceRun.reached = window.AcordePractice.percent(pass, options);
        if (result) practiceRun.accuracy = Math.round(result.accuracy * 100);
      }
      if (result) $('practice-result').textContent = window.AcordePractice.gradeText(result);
      // A graded pass that falls short is played again at the same speed.
      practicePass(range, result && !result.passed ? pass : pass + 1);
    };
  } catch (error) {
    stopPlayback();
    uiAlert(`練習を開始できませんでした: ${userFacingError(error)}`);
  }
}
function recordPractice() {
  const run = practiceRun;
  practiceRun = null;
  if (run?.passes) practiceDialog.record({ date: new Date().toISOString(), name: run.name, measures: run.measures, passes: run.passes, reached: run.reached, accuracy: run.accuracy });
}
