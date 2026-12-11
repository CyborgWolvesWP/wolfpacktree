/*
 * WolfPackTree guided tour
 * Highlights the real buttons one at a time. On an empty tree the user tries
 * each action themselves; on a tree that already has wolves it only points
 * things out, so nobody's real tree gets practice wolves added to it.
 * To change the tour, edit STEPS below.
 */
(function () {
  const $ = (sel) => document.querySelector(sel);
  const cardCount = () => document.querySelectorAll('#canvas .person').length;

  // target: what to highlight (none = card in the middle of the screen)
  // task:   shown only on a practice run; `done` says when it has been completed
  const STEPS = [
    {
      title: 'Welcome to WolfPackTree 🐺',
      text: 'This short tour shows you how to build your pack’s family tree. You can leave at any time and replay it from the ⚙ menu.'
    },
    {
      title: 'Start your tree',
      target: '#add-wolf',
      text: 'Add Wolf creates a pair of parents to build from.',
      task: 'Click Add Wolf.',
      done: (start) => cardCount() > start
    },
    {
      title: 'Name your wolf',
      target: '#inp-name',
      tab: 'personal',
      text: 'Click any wolf to edit it here. The Picture, Bio and Stats tabs hold the rest.',
      task: 'Try typing a name, then press Next.',
      missing: 'Click a wolf on the tree to open its panel.'
    },
    {
      title: 'Grow the family',
      target: '#btn-add-child',
      tab: 'ins-family',
      text: 'With a wolf selected, these buttons add parents, partners, pups and siblings, already connected.',
      task: 'Click 👶 Pup.',
      done: (start) => cardCount() > start,
      missing: 'Click a wolf on the tree first, then use the Pup button.'
    },
    {
      title: 'Fix mistakes',
      target: '#undo-btn',
      text: 'Undo (Ctrl+Z) takes back your last change, and Redo (Ctrl+Y) puts it back.',
      task: 'Click Undo.',
      done: (start) => cardCount() < start
    },
    {
      title: 'Move around',
      target: '#btn-fit-screen',
      text: 'Drag the empty background to pan, and scroll to zoom. Fit to Screen brings the whole tree back into view.'
    },
    {
      title: 'Check a pairing',
      target: '#btn-compare-mode',
      text: 'Compare shows how wolves are related. Match Making picks pairs and estimates their inbreeding risk.'
    },
    {
      title: 'Keep separate trees',
      target: '#btn-open-slots',
      text: 'You have 5 save slots, one for each pack or idea.'
    },
    {
      title: 'Back up your work',
      target: '[data-menu="export-menu"]',
      text: 'Your tree is saved only in this browser. Use Export → Export JSON now and then to keep a copy.'
    },
    {
      title: 'Bring in WolfPlay wolves',
      target: '[data-menu="file-menu"]',
      text: 'If you use the capture bookmarklet, load its file with File → Merge JSON. Merge keeps the edits you already made.'
    }
  ];

  let layer = null;   // the tour's elements while it is open
  let index = 0;
  let practice = false;
  let startCount = 0;
  let completed = false;
  let advanceTimer = null;
  let follow = null;  // timer that keeps the highlight on its button

  function isVisible(el) {
    return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  }

  function build() {
    const root = document.createElement('div');
    root.id = 'tour';
    root.innerHTML =
      '<div class="tour-spot"></div>' +
      '<div class="tour-card" role="dialog" aria-labelledby="tour-title">' +
        '<button class="tour-close" aria-label="Close tour">×</button>' +
        '<div class="tour-count"></div>' +
        '<h2 id="tour-title"></h2>' +
        '<p class="tour-text"></p>' +
        '<p class="tour-task" aria-live="polite"></p>' +
        '<div class="tour-bar"><span></span></div>' +
        '<div class="tour-controls">' +
          '<button class="tour-back">Back</button>' +
          '<button class="tour-next">Next</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
    root.querySelector('.tour-close').addEventListener('click', close);
    root.querySelector('.tour-back').addEventListener('click', () => show(index - 1));
    root.querySelector('.tour-next').addEventListener('click', next);
    return root;
  }

  function open() {
    if (layer) close();
    const treeTab = $('.nav-link[data-page="tree"]');
    if (treeTab) treeTab.click();
    const banner = $('#welcome-banner');
    if (banner) banner.style.display = 'none';
    // Practice only on an empty tree that can be edited
    practice = cardCount() === 0 && isVisible($('#add-wolf'));
    layer = build();
    show(0);
    follow = setInterval(refresh, 150);
  }

  function close() {
    if (!layer) return;
    clearTimeout(advanceTimer);
    clearInterval(follow);
    layer.remove();
    layer = null;
  }

  function next() {
    if (index >= STEPS.length - 1) close();
    else show(index + 1);
  }

  function show(i) {
    clearTimeout(advanceTimer);
    index = Math.max(0, Math.min(i, STEPS.length - 1));
    const step = STEPS[index];
    if (step.tab) $('.tab[data-tab="' + step.tab + '"]')?.click();
    startCount = cardCount();
    completed = false;

    layer.querySelector('.tour-count').textContent = 'Step ' + (index + 1) + ' of ' + STEPS.length;
    layer.querySelector('#tour-title').textContent = step.title;
    layer.querySelector('.tour-text').textContent = step.text;
    layer.querySelector('.tour-bar span').style.width = ((index + 1) / STEPS.length * 100) + '%';
    layer.querySelector('.tour-back').style.visibility = index === 0 ? 'hidden' : 'visible';

    const target = step.target && $(step.target);
    if (isVisible(target)) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    refresh();
  }

  // Keeps the task line, button label and highlight matching what's on screen
  function refresh() {
    const step = STEPS[index];
    const target = step.target ? $(step.target) : null;
    const visible = isVisible(target);

    if (practice && step.done && !completed && step.done(startCount)) {
      completed = true;
      advanceTimer = setTimeout(next, 900);
    }

    let task = '';
    if (completed) task = '✓ Nice!';
    else if (practice && step.missing && !visible) task = step.missing;
    else if (practice && step.task) task = '👉 ' + step.task;
    setText('.tour-task', task);

    let label = 'Next';
    if (index === STEPS.length - 1) label = 'Finish';
    else if (practice && step.done && !completed) label = 'Skip step';
    setText('.tour-next', label);

    place(visible ? target : null);
  }

  function setText(sel, text) {
    const el = layer.querySelector(sel);
    if (el.textContent !== text) el.textContent = text;
  }

  // The highlight dims everything else but never blocks clicks. The card goes
  // wherever it fits beside the highlighted button without covering it.
  function place(target) {
    const spot = layer.querySelector('.tour-spot');
    const card = layer.querySelector('.tour-card');
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const w = card.offsetWidth, h = card.offsetHeight, gap = 14, pad = 6;
    const clampX = (x) => Math.max(8, Math.min(x, vw - w - 8));
    const clampY = (y) => Math.max(8, Math.min(y, vh - h - 8));
    let x = (vw - w) / 2, y = (vh - h) / 2;

    if (target) {
      const r = target.getBoundingClientRect();
      Object.assign(spot.style, {
        left: (r.left - pad) + 'px', top: (r.top - pad) + 'px',
        width: (r.width + pad * 2) + 'px', height: (r.height + pad * 2) + 'px'
      });
      if (r.bottom + gap + h <= vh) { x = clampX(r.left); y = r.bottom + gap; }
      else if (r.left - gap - w >= 0) { x = r.left - gap - w; y = clampY(r.top); }
      else if (r.right + gap + w <= vw) { x = r.right + gap; y = clampY(r.top); }
      else { x = clampX(r.left); y = clampY(r.top - gap - h); }
    } else {
      Object.assign(spot.style, { left: '50%', top: '50%', width: '0px', height: '0px' });
    }
    card.style.left = x + 'px';
    card.style.top = y + 'px';
  }

  document.addEventListener('keydown', (e) => {
    if (!layer || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') show(index - 1);
  });

  ['#btn-show-tutorial', '#btn-reset-tutorial'].forEach((sel) => {
    const el = $(sel);
    if (el) el.addEventListener('click', (e) => { e.preventDefault(); open(); });
  });
})();
