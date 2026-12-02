// The original paper and one-question practice keep their own answer histories.
const quizKey = 'g9_guided_practice_v1';
let quizHistory = {};
try { quizHistory = JSON.parse(localStorage.getItem(quizKey) || '{}'); } catch {}
const quizAudio = new Audio();
panelText.quiz = ['逐題練習', '一次專心做一題', '作答後立即看得分、正解與解析。'];

function escapeQuiz(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

// Accept exact expressions, reordered sums, and equivalent fractions.
function mathValue(input) {
  const clean = input.normalize('NFKC').toLowerCase().replace(/\s/g, '')
    .replace(/sqrt\((\d+)\)/g, '√$1').replaceAll('pi', 'π').replaceAll('−', '-')
    .replace(/(公尺|公分|平方公分|度|°)$/g, '');
  if (!/^[+-]?(?:\d+(?:\.\d+)?(?:\/\d+)?|\d*√\d+)(?:π)?(?:[+-](?:\d+(?:\.\d+)?(?:\/\d+)?|\d*√\d+)(?:π)?)*$/.test(clean)) {
    return NaN;
  }
  return clean.match(/[+-]?[^+-]+/g).reduce((total, term) => {
    const factor = term.endsWith('π') ? Math.PI : 1;
    const magnitude = term.replace('π', '');
    if (magnitude.includes('√')) {
      const [coefficient, square] = magnitude.split('√');
      return total + (coefficient === '-' ? -1 : Number(coefficient || 1)) * Math.sqrt(Number(square)) * factor;
    }
    const [numerator, denominator = '1'] = magnitude.split('/');
    return total + Number(numerator) / Number(denominator) * factor;
  }, 0);
}

function quizImage(src, alt) {
  return `<button type="button" class="quiz-image" data-quiz-image="${src}" aria-label="放大${alt}"><img src="${src}" alt="${alt}"></button>`;
}

function reinforcementMarkup(item, result, questionNumber) {
  const [topic, prompt, correctChoice, distractors, hint, explanation] = item;
  const attempts = result?.attempts || 0;
  const passed = result?.correct === true;
  const seed = Array.from(prompt).reduce((value, char) =>
    Math.imul(value ^ char.codePointAt(0), 16777619), questionNumber);
  const position = (Math.imul(seed ^ attempts, -1640531527) >>> 29) % 4;
  const options = [...distractors];
  options.splice(position, 0, correctChoice);
  return `<section class="quiz-reinforcement" aria-labelledby="quiz-reinforcement-title">
    <h4 id="quiz-reinforcement-title">相似題補強 · ${escapeQuiz(topic)}</h4>
    <p>${escapeQuiz(prompt)}</p>
    <p class="quiz-reinforcement-status" role="status" tabindex="-1">
      ${passed ? '✓ 補強通過 · 第 ' + attempts + ' 次答對' :
        attempts ? '再試一次。提示：' + escapeQuiz(hint) : '用剛才的觀念試一題，答對就能繼續。'}
    </p>
    ${passed ? `<p><strong>正解</strong> ${escapeQuiz(correctChoice)}</p>
      <p><strong>解析</strong> ${escapeQuiz(explanation)}</p>` :
      `<div class="quiz-choices quiz-reinforcement-options">${options.map(option =>
        `<button type="button" class="btn" data-quiz-reinforce="${escapeQuiz(option)}">${escapeQuiz(option)}</button>`).join('')}</div>`}
  </section>`;
}

function renderQuiz() {
  const rows = QUIZ_BANK[current];
  const progress = quizHistory[current] ??= { index: 0, answers: {} };
  const index = progress.index;
  const row = rows[index];
  const stored = progress.answers[index];
  const extra = QUIZ_REINFORCEMENT[current]?.[row.n];
  const needsReinforcement = extra && stored?.correct === false;
  const pending = needsReinforcement && !stored.reinforcement?.correct;
  const pendingCount = rows.filter((item, i) =>
    QUIZ_REINFORCEMENT[current]?.[item.n] && progress.answers[i]?.correct === false &&
    !progress.answers[i].reinforcement?.correct).length;
  const completed = Object.keys(progress.answers).length;
  const score = Object.values(progress.answers).filter(entry => entry.correct).length;
  const listening = row.listening !== undefined;
  const freeResponse = !!row.label;
  const listen = listening ? VOICE_QUESTS[row.listening] : null;
  const title = freeResponse ? row.label : listening ? `聽力第 ${row.n} 題｜${listen[0]}` : `原卷第 ${row.n} 題`;
  const answer = listening ? 'ABCD'[listen[4]] : row.answer;
  const context = `<details class="quiz-context"><summary>${listening ? '查看原卷聽力題與答案' : '查看原卷、文章或完整圖表'}</summary>
    ${listening ? `<p>原卷沒有附錄音。原卷答案為 ${EXAMS.英語.keys[row.listening]}，本關自編聽力獨立計分。</p>` : ''}
    ${row.pages.map((src, i) => quizImage(src, '原卷參考頁 ' + (i + 1))).join('')}</details>`;
  const choiceMarkup = 'ABCD'.split('').map((c, i) => {
    const status = stored && c === answer ? ' quiz-right' : stored?.value === c ? ' quiz-wrong' : '';
    return `<button type="button" class="btn${status}" data-quiz-choice="${c}" ${stored ? 'disabled' : ''}>${c}${listening ? '. ' + escapeQuiz(listen[3][i]) : ''}</button>`;
  }).join('');
  const feedback = stored ? `<div class="quiz-feedback ${stored.correct ? 'quiz-right' : 'quiz-wrong'}" role="status" tabindex="-1">
    <strong>${stored.correct ? '答對了！1 / 1 分' : '這題得 0 / 1 分'}</strong>
    <div>你的答案 ${escapeQuiz(stored.value)}　正解 ${escapeQuiz(answer)}</div>
    <p>${escapeQuiz(listening ? listen[5] : row.explain)}</p>
    ${listening && !stored.correct ? '<button type="button" class="btn" id="quiz-bonus">開啟相似聽力題</button><div id="quiz-bonus-body"></div>' : ''}
  </div>` : '';
  $('quiz-body').innerHTML = `<div class="quiz-subject"><div><strong>${current} · 題目 ${index + 1} / ${rows.length}</strong><p>已作答 ${completed} 題 · 已得 ${score} / ${rows.length} 分</p></div>
      <label>跳到題目 <select id="quiz-jump">${rows.map((item, i) => {
        const entry = progress.answers[i];
        const mark = !entry ? '' : entry.correct ? ' ✓' :
          !QUIZ_REINFORCEMENT[current]?.[item.n] ? ' · 已作答' :
          entry.reinforcement?.correct ? ' · 已補強' : ' · 待補強';
        return `<option value="${i}" ${i === index ? 'selected' : ''}>${item.label || (item.listening !== undefined ? '聽力第 ' : '第 ') + item.n + ' 題'}${mark}</option>`;
      }).join('')}</select></label></div>
    <progress value="${completed}" max="${rows.length}" aria-label="已完成題數"></progress>
    ${completed === rows.length ? `<p class="quiz-complete">${pendingCount ?
      '原題已全部作答，還有 ' + pendingCount + ' 題待補強。可從「跳到題目」回去練習。' :
      '🏆 這科全部答完了！可以回看任何一題的解析。'}</p>` : ''}
    <h3 tabindex="-1" id="quiz-title">${title}</h3>
    ${listening ? `<button type="button" class="btn primary" id="quiz-play">🔊 播放英文</button><p><b>${escapeQuiz(listen[2])}</b></p>` : quizImage(row.img, title)}
    ${context}
    ${freeResponse ? `<form id="quiz-submit"><label for="quiz-answer">輸入答案</label><input id="quiz-answer" type="text" maxlength="60" required ${stored ? 'disabled value="' + escapeQuiz(stored.value) + '"' : ''} placeholder="例如 16/3 或 30π"><button class="btn primary" ${stored ? 'disabled' : ''}>送出答案</button><small>可用 π 或 pi、√ 或 sqrt( )。計算題請先在紙上寫過程，本輪比對最終值。</small><p id="quiz-input-error" role="status"></p></form>` : `<div class="quiz-choices">${choiceMarkup}</div>`}
    ${feedback}
    ${needsReinforcement ? reinforcementMarkup(extra, stored.reinforcement, row.n) : ''}
    <div class="quiz-nav"><button type="button" class="btn" id="quiz-prev" ${index === 0 ? 'disabled' : ''}>上一題</button>
    <button type="button" class="btn primary" id="quiz-next" ${pending || index === rows.length - 1 ? 'disabled' : ''}>${pending ? '答對補強後繼續' : '下一題'}</button>
    <button type="button" class="btn" id="quiz-restart">重做這一科</button></div>`;

  function persist() {
    try { localStorage.setItem(quizKey, JSON.stringify(quizHistory)); } catch {}
  }

  function jump(n) {
    quizAudio.pause();
    progress.index = n;
    persist();
    renderQuiz();
    $('quiz-title').focus();
  }

  function submit(value) {
    if (progress.answers[index]) return;
    const wanted = freeResponse ? mathValue(answer) : null;
    const given = freeResponse ? mathValue(value) : null;
    if (freeResponse && !Number.isFinite(given)) {
      $('quiz-input-error').textContent = '請輸入整數、小數、分數，或題目所需的根號、π 表示式。';
      return;
    }
    const correct = freeResponse ? Math.abs(given - wanted) < 1e-8 : value === answer;
    progress.answers[index] = { value, correct };
    persist();
    play(correct);
    renderQuiz();
    $('quiz-body').querySelector('.quiz-feedback').focus();
  }

  function playClip(phase) {
    quizAudio.src = 'audio/' + row.listening + '-' + phase + '.mp3';
    quizAudio.play().catch(() => alert('音檔播放失敗，請再按一次播放。'));
  }

  $('quiz-jump').onchange = e => jump(Number(e.target.value));
  $('quiz-prev').onclick = () => jump(index - 1);
  $('quiz-next').onclick = () => jump(index + 1);
  $('quiz-restart').onclick = () => {
    if (!confirm('確定清除「' + current + '」的逐題練習紀錄？')) return;
    progress.answers = {};
    jump(0);
  };
  $('quiz-body').querySelectorAll('[data-quiz-image]').forEach(button => {
    button.onclick = () => {
      $('lightimg').src = button.dataset.quizImage;
      $('lightbox').showModal();
    };
  });
  $('quiz-body').querySelectorAll('[data-quiz-choice]').forEach(button => {
    button.onclick = () => submit(button.dataset.quizChoice);
  });
  $('quiz-body').querySelectorAll('[data-quiz-reinforce]').forEach(button => {
    button.onclick = () => {
      if (stored.reinforcement?.correct) return;
      const correct = button.dataset.quizReinforce === extra[2];
      const attempts = (stored.reinforcement?.attempts || 0) + 1;
      stored.reinforcement = { correct, attempts };
      persist();
      play(correct);
      renderQuiz();
      $('quiz-body').querySelector('.quiz-reinforcement-status').focus();
    };
  });
  if (listening) $('quiz-play').onclick = () => playClip(0);
  if (freeResponse) $('quiz-submit').onsubmit = e => {
    e.preventDefault();
    submit($('quiz-answer').value.trim());
  };
  if ($('quiz-bonus')) $('quiz-bonus').onclick = () => {
    $('quiz-bonus').hidden = true;
    $('quiz-bonus-body').innerHTML = `<p>${escapeQuiz(listen[7])}</p><button class="btn" id="quiz-bonus-play">🔊 播放相似題</button>
      <div class="quiz-choices">${listen[8].map((option, i) => `<button class="btn" data-quiz-bonus-answer="${i}">${escapeQuiz(option)}</button>`).join('')}</div><p id="quiz-bonus-result" role="status"></p>`;
    $('quiz-bonus-play').onclick = () => playClip(1);
    $('quiz-bonus-body').querySelectorAll('[data-quiz-bonus-answer]').forEach(button => {
      button.onclick = () => {
        const correct = Number(button.dataset.quizBonusAnswer) === listen[9];
        play(correct);
        $('quiz-bonus-result').textContent = correct ? '✓ 補強成功！' + listen[5] : '再播放一次，聽聽關鍵字後再選。';
      };
    });
  };
}

const switchWithoutQuiz = switchPanel;
switchPanel = function (panel) {
  quizAudio.pause();
  switchWithoutQuiz(panel);
  if (panel === 'quiz') renderQuiz();
};

const renderWithoutQuiz = render;
render = function () {
  quizAudio.pause();
  renderWithoutQuiz();
  if (activePanel === 'quiz') {
    $('hero-caption').textContent = 'GRADE 9 · ' + current + ' · 逐題練習';
    renderQuiz();
  }
};
switchPanel('quiz');

const renderOriginalRecords = renderRecords;
renderRecords = function () {
  renderOriginalRecords();
  $('record-grid').querySelectorAll('.record-box').forEach((box, index) => {
    const subject = subjects[index];
    const entries = Object.values(quizHistory[subject]?.answers || {});
    const score = entries.filter(entry => entry.correct).length;
    const note = document.createElement('p');
    note.textContent = `逐題練習：完成 ${entries.length} / ${QUIZ_BANK[subject].length} 題，得 ${score} 分`;
    box.append(note);
    if (QUIZ_REINFORCEMENT[subject]) {
      const wrong = entries.filter(entry => entry.correct === false);
      const passed = wrong.filter(entry => entry.reinforcement?.correct).length;
      const status = document.createElement('p');
      status.textContent = `錯題補強：已通過 ${passed} 題 · 待完成 ${wrong.length - passed} 題`;
      box.append(status);
    }
  });
};
