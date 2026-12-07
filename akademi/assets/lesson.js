// Säkerkoll Akademi — delad lektion-bootstrap.
// Hanterar account-strip, mobil-nav, spår-växling, och quiz-rendering.
// Bygger på SakerkollAuth (auth.js måste laddas före).

(function () {
  const TOTAL_LESSONS = 9;

  function initAccountStrip() {
    const Auth = window.SakerkollAuth;
    const strip = document.getElementById('account-strip');
    if (!strip) return;
    const label = document.getElementById('acc-label');
    const progress = document.getElementById('acc-progress');
    const action = document.getElementById('acc-action');
    const data = Auth && Auth.get();
    if (data) {
      const last4 = data.account.slice(-4);
      const done = Object.keys(data.lessons || {}).length;
      strip.classList.add('logged');
      label.innerHTML = 'Inloggad · kontonummer <span class="pill">•••• ' + last4 + '</span>';
      progress.textContent = '· ' + done + ' av ' + TOTAL_LESSONS + ' lektioner klara';
      action.textContent = 'se konto →';
    } else {
      action.textContent = 'skapa kontonummer →';
    }
  }

  function initNavLogin() {
    const Auth = window.SakerkollAuth;
    const navLogin = document.getElementById('nav-login');
    if (!navLogin) return;
    const data = Auth && Auth.get();
    if (data) {
      const last4 = data.account.slice(-4);
      navLogin.classList.add('logged');
      navLogin.innerHTML = '<span class="nl-dot"></span> Kontonummer <span class="nl-pill">•••• ' + last4 + '</span>';
    } else {
      navLogin.classList.remove('logged');
      navLogin.textContent = 'Logga in';
    }
  }

  function initMobileNav() {
    const toggle = document.getElementById('nav-toggle');
    const links = document.getElementById('nav-links');
    if (!toggle || !links) return;
    toggle.addEventListener('click', () => {
      const open = links.classList.toggle('open');
      toggle.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open);
    });
  }

  function initTrackToggle() {
    const btnEasy = document.getElementById('btn-easy');
    const btnDeep = document.getElementById('btn-deep');
    const paneEasy = document.getElementById('pane-easy');
    const paneDeep = document.getElementById('pane-deep');
    if (!btnEasy || !btnDeep) return;

    function set(track) {
      const easy = track === 'easy';
      btnEasy.classList.toggle('on', easy);
      btnDeep.classList.toggle('on', !easy);
      btnEasy.setAttribute('aria-selected', easy);
      btnDeep.setAttribute('aria-selected', !easy);
      if (paneEasy) paneEasy.classList.toggle('on', easy);
      if (paneDeep) paneDeep.classList.toggle('on', !easy);
      try { sessionStorage.setItem('akademi-track', track); } catch (e) {}
    }
    btnEasy.addEventListener('click', () => set('easy'));
    btnDeep.addEventListener('click', () => set('deep'));
    try {
      const saved = sessionStorage.getItem('akademi-track');
      if (saved === 'deep') set('deep');
    } catch (e) {}
  }

  function buildQuiz(opts) {
    const Auth = window.SakerkollAuth;
    const { lessonId, questions, nextHref } = opts;
    const quizDiv = document.getElementById('quiz');
    const nextBtn = document.getElementById('next-btn');
    const nextBlock = document.getElementById('next-block');

    if (Auth && Auth.isLessonComplete(lessonId)) {
      if (nextBlock) nextBlock.classList.add('done');
    }

    let answered = 0;
    const letters = ['A', 'B', 'C', 'D', 'E'];

    questions.forEach((qData, qi) => {
      const wrap = document.createElement('div');
      wrap.className = 'q';

      const qText = document.createElement('p');
      qText.className = 'q-text';
      qText.innerHTML = (qi + 1) + '. ' + qData.q;
      wrap.appendChild(qText);

      const optsEl = document.createElement('div');
      optsEl.className = 'q-opts';

      const explain = document.createElement('div');
      explain.className = 'q-explain';

      qData.opts.forEach((opt, oi) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'q-opt';
        btn.innerHTML = '<span class="letter">' + letters[oi] + '</span><span>' + opt.t + '</span>';
        btn.addEventListener('click', () => {
          if (wrap.dataset.done) return;
          wrap.dataset.done = '1';
          Array.from(optsEl.children).forEach(c => c.classList.add('disabled'));
          btn.classList.add(opt.ok ? 'right' : 'wrong');
          if (!opt.ok) {
            const correctIdx = qData.opts.findIndex(o => o.ok);
            if (correctIdx >= 0) optsEl.children[correctIdx].classList.add('right');
          }
          explain.innerHTML = '<strong>' + (opt.ok ? 'Rätt.' : 'Inte riktigt.') + '</strong> ' + opt.why;
          explain.classList.add('show');
          answered++;
          if (answered === questions.length) {
            if (nextBtn) {
              nextBtn.classList.remove('disabled');
              nextBtn.href = nextHref;
            }
            if (nextBlock) nextBlock.classList.add('done');
            if (Auth && Auth.isLoggedIn()) {
              Auth.markLessonComplete(lessonId);
            }
          }
        });
        optsEl.appendChild(btn);
      });

      wrap.appendChild(optsEl);
      wrap.appendChild(explain);
      quizDiv.appendChild(wrap);
    });

    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        if (nextBtn.classList.contains('disabled')) e.preventDefault();
      });
    }
  }

  window.SakerkollLesson = {
    init(opts) {
      initAccountStrip();
      initNavLogin();
      initMobileNav();
      initTrackToggle();
      if (opts && opts.questions) buildQuiz(opts);
    },
  };
})();
