// The analysis panel: what Acorde found in the score on screen.
export function createAnalysis({ acorde, acordeAnalysis, $, language, setStatus }) {
  let analysisScoreJson = '';
  let analysisData = null;
  let quartetData = [];
  let verticalData = null;
  let localKeysData = [];

  function clear() {
    analysisScoreJson = '';
    analysisData = null;
    quartetData = [];
    verticalData = null;
    localKeysData = [];
    $('analysis-results').replaceChildren();
  }

  // Results stay only as long as the score they describe is on screen.
  function clearIfStale(visibleJson) {
    if (analysisScoreJson && analysisScoreJson !== visibleJson) clear();
  }

  // Redraws existing results, for a change of interface language.
  function refresh() {
    if (analysisData) render();
  }

  function render() {
    const list = $('analysis-results');
    list.replaceChildren();
    if (!analysisData) return;
    const category = $('analysis-category').value;
    const findings =
      category === 'chords'
        ? analysisData.chords
        : category === 'keys'
          ? analysisData.key_estimates
          : category === 'cadences'
            ? analysisData.cadence_candidates
            : category === 'voice-leading'
              ? quartetData
              : category === 'sonorities'
                ? verticalData?.sonorities?.sonorities
                : category === 'arpeggiated'
                  ? verticalData?.arpeggiated?.sonorities
                  : category === 'vertical-cadences'
                    ? verticalData?.cadences?.cadence_candidates
                    : localKeysData;
    const issues =
      category === 'sonorities'
        ? verticalData?.sonorities?.timeline_issues
        : category === 'arpeggiated'
          ? verticalData?.arpeggiated?.timeline_issues
          : category === 'vertical-cadences'
            ? verticalData?.cadences?.timeline_issues
            : [];
    for (const issue of issues || []) {
      const message = document.createElement('p');
      message.className = 'analysis-issue';
      message.textContent = `${issue.kind} · ${issue.measure + 1} · part ${issue.part + 1}`;
      list.append(message);
    }
    if (!findings?.length && !issues?.length) {
      const message = document.createElement('p');
      message.textContent = {
        en: 'No result in this category. Check the score and voice selection.',
        ja: 'この項目の結果はありません。譜面と声部の選択を確認してください。',
        zh: '此类别暂无结果。请检查乐谱和声部选择。',
      }[language()];
      list.append(message);
      return;
    }
    (findings || []).slice(0, 40).forEach((item, index) => {
      const finding = item.label || item;
      const button = document.createElement('button');
      button.type = 'button';
      const measure = item.measure ?? finding.address?.measure ?? finding.evidence?.[0]?.measure ?? finding.from?.measure;
      const location = Number.isInteger(measure) ? `${measure + 1}. ` : '';
      const label =
        finding.name ||
        finding.kind ||
        (finding.key ? `${finding.key.mode} · ${finding.key.fifths} fifths` : null) ||
        (finding.parallel_fifth ? 'Parallel fifth' : finding.parallel_octave ? 'Parallel octave' : finding.rule_id || 'Finding');
      button.textContent = `${index + 1}. ${location}${label}`;
      button.title = finding.rule_id || '';
      button.addEventListener('click', () => {
        $('score-view')
          .querySelectorAll('.analysis-evidence,.analysis-measure')
          .forEach((note) => note.classList.remove('analysis-evidence', 'analysis-measure'));
        const evidence = finding.evidence || [];
        for (const address of evidence) {
          const key = `${address.part}:${address.staff}:${address.measure}:${address.voice}:${address.note}`;
          $('score-view')
            .querySelectorAll('[data-acorde-kind="note"]')
            .forEach((note) => {
              if (note.dataset.noteAddr === key) note.classList.add('analysis-evidence');
            });
        }
        if (!evidence.length && Number.isInteger(measure)) $('score-view').querySelector(`[data-acorde-kind="measure"][data-measure="${measure}"]`)?.classList.add('analysis-measure');
        $('score-view').querySelector('.analysis-evidence,.analysis-measure')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        setStatus(`${button.textContent} · ${finding.rule_id || ''}`);
      });
      list.append(button);
    });
  }

  function analyze(visible) {
    try {
      if (!visible) return;
      analysisData = JSON.parse(acorde.analyze_score(visible));
      quartetData = JSON.parse(acorde.analyze_voice_leading_quartets(visible)).quartets;
      verticalData = JSON.parse(acordeAnalysis.analyze_vertical(visible));
      localKeysData = JSON.parse(acordeAnalysis.analyze_local_keys(visible, 2));
      analysisScoreJson = visible;
      render();
    } catch (error) {
      setStatus(`Could not analyze score: ${error}`, true);
    }
  }

  return { clear, clearIfStale, refresh, render, analyze };
}
