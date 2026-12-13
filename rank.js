// Rank Helper: paste WolfPlay wolf pages, get Alpha and Beta picks and a plan
// for the daily 60 character points. Kept in this browser only.
(function(){
  const page = document.getElementById('rank-page');
  if(!page) return;
  const KEY = 'wolfpack_rank_helper';
  const ATTRS = ['Dominance','Stealth','Perception','Luck','Maternal','Social','Empathy','Morals','Resolve','Composure','Wisdom','Battle','Charisma','Agility','Spirituality'];
  const EXPLORE = ['Perception','Luck','Battle','Agility'];
  const DAILY = 60, MAX = 200, OLD = 15, BREEDS_AT = 2;
  const $ = id => document.getElementById(id);

  let data = { wolves: {}, goal: 'breed', explorer: '' };
  try{ data = Object.assign(data, JSON.parse(localStorage.getItem(KEY)) || {}); }catch(e){}
  const save = () => { try{ localStorage.setItem(KEY, JSON.stringify(data)); }catch(e){} };

  // ---- Reading a pasted wolf page --------------------------------------
  function parsePages(text){
    const clean = String(text).replace(/\r/g, '').replace(/ /g, ' ');
    const marks = [...clean.matchAll(/Wolf Number\s*:\s*(\d+)/g)];
    return marks.map((mark, i) => {
      const before = clean.slice(i ? marks[i - 1].index : 0, mark.index);
      const body = clean.slice(mark.index, i + 1 < marks.length ? marks[i + 1].index : clean.length);
      // The name is the last short line above the number (not "0 Paws Up" etc.)
      const lines = before.split('\n').map(s => s.trim()).filter(s => s && !/Paws ?Up/i.test(s));
      const name = (lines[lines.length - 1] || '').slice(0, 60);
      const field = label => ((body.match(new RegExp(label + '\\s*:[ \\t]*([^\\n]*)')) || [])[1] || '')
        .split(/\s{2,}|(?=Talent Count)|(?=Weight:)|(?=Dam:)|(?=Mood:)/)[0].trim();
      const sheet = body.slice(Math.max(0, body.indexOf('Character Attributes')));
      const attrs = {};
      let found = 0;
      ATTRS.forEach(a => {
        const m = sheet.match(new RegExp(a + '\\s*:\\s*(\\d+)'));
        attrs[a] = m ? Math.min(+m[1], MAX) : 0;
        if(m) found++;
      });
      return {
        id: mark[1], name, attrs, found,
        sex: /female/i.test(field('Gender')) ? 'female' : /male/i.test(field('Gender')) ? 'male' : '',
        age: parseInt(field('Age'), 10) || 0,
        dead: /deceased/i.test(field('Age')),
        rank: field('Rank'),
        talent: field('Talent'),
        sire: field('Sire'),
        dam: field('Dam')
      };
    }).filter(w => w.name && w.sex);
  }

  // ---- Wolves from the family tree --------------------------------------
  const treeWolves = () => (window.wpTreeWolves ? window.wpTreeWolves() : [])
    .filter(w => w.sex && !w.dead && (w.age === null || w.age >= BREEDS_AT));

  function addFromTree(chosen){
    chosen.forEach(w => {
      const old = data.wolves[w.id] || Object.values(data.wolves).find(o => o.name === w.name);
      // Numbers already typed or pasted are kept; the tree refreshes age and family
      data.wolves[old ? old.id : w.id] = Object.assign({ found: 0, attrs: Object.fromEntries(ATTRS.map(a => [a, 0])) }, old, {
        id: old ? old.id : w.id, tree: w.tree, name: w.name, sex: w.sex,
        age: w.age === null ? (old ? old.age : BREEDS_AT) : w.age,
        rank: w.rank || (old && old.rank) || '', talent: w.talent || (old && old.talent) || '',
        sire: w.sire || (old && old.sire) || '', dam: w.dam || (old && old.dam) || '', dead: false
      });
    });
    save();
  }

  const ticked = new Set();
  function drawTree(){
    const box = $('rank-tree');
    const want = plain($('rank-search').value);
    const added = new Set(Object.values(data.wolves).flatMap(w => [w.tree, w.id]));
    const list = treeWolves()
      .filter(w => !added.has(w.tree) && !added.has(w.id) && (!want || plain(w.name).includes(want)))
      .sort((a, b) => a.name.localeCompare(b.name));
    box.replaceChildren(...list.map(w => {
      const label = make('label'), tick = make('input');
      tick.type = 'checkbox'; tick.checked = ticked.has(w.tree);
      tick.addEventListener('change', () => { tick.checked ? ticked.add(w.tree) : ticked.delete(w.tree); });
      label.append(tick, make('span', (w.sex === 'male' ? '♂ ' : '♀ ') + w.name + (w.age === null ? '' : ', age ' + w.age)));
      return label;
    }));
    if(!list.length) box.appendChild(make('span', treeWolves().length ? 'No more wolves to add here.' : 'Your family tree has no wolves yet.', 'rank-note'));
  }

  // ---- Who is related --------------------------------------------------
  const plain = s => String(s || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const known = s => plain(s) && !/^(unknown|none|n a)$/.test(plain(s));
  function related(a, b){
    const parents = w => [w.sire, w.dam].filter(known).map(plain);
    if(parents(a).includes(plain(b.name)) || parents(b).includes(plain(a.name))) return 'parent and pup';
    if(parents(a).some(p => parents(b).includes(p))) return 'share a parent';
    // The family tree knows about grandparents and further back
    const coi = window.wpTreeCOI ? window.wpTreeCOI(a, b) : null;
    if(coi > 0.03125) return (coi * 100).toFixed(1) + '% shared family';
    return '';
  }

  // ---- Picking ranks ---------------------------------------------------
  const mainAttr = w => w.sex === 'male' ? 'Charisma' : 'Maternal';
  const isRank = (w, rank) => new RegExp('^' + rank, 'i').test(w.rank);
  function score(w, rank){
    let s = w.attrs[mainAttr(w)] + w.attrs.Dominance / 10;
    if(new RegExp(mainAttr(w), 'i').test(w.talent)) s += 5;
    if(w.age >= OLD) s -= 40;                  // could pass away any week
    if(isRank(w, rank)) s += rank === 'Alpha' ? 20 : 5; // no swapping for tiny gains
    return s;
  }
  function picks(){
    const all = Object.values(data.wolves).filter(w => !w.dead && w.age >= BREEDS_AT);
    const males = all.filter(w => w.sex === 'male'), females = all.filter(w => w.sex === 'female');
    const best = (list, rank) => list.slice().sort((a, b) => score(b, rank) - score(a, rank))[0] || null;
    let pair = null;
    males.forEach(m => females.forEach(f => {
      if(related(m, f)) return;
      const total = score(m, 'Alpha') + score(f, 'Alpha');
      if(!pair || total > pair.total) pair = { m, f, total };
    }));
    const am = pair ? pair.m : best(males, 'Alpha');
    const af = pair ? pair.f : best(females, 'Alpha');
    // Betas are the backups, so each must be able to breed with the other Alpha
    const bm = best(males.filter(w => w !== am && !(af && related(w, af))), 'Beta');
    let bfList = females.filter(w => w !== af && !(am && related(w, am)));
    if(bm && bfList.some(w => !related(w, bm))) bfList = bfList.filter(w => !related(w, bm));
    const bf = best(bfList, 'Beta');
    return { am, af, bm, bf, unrelated: !!pair };
  }

  // ---- The daily 60 ----------------------------------------------------
  function plan(p){
    const steps = [];
    let left = DAILY;
    if(data.goal === 'explore'){
      const w = data.wolves[data.explorer] || p.am || p.af;
      if(!w) return { steps, left, who: null };
      const room = Object.fromEntries(EXPLORE.map(a => [a, MAX - w.attrs[a]]));
      const give = Object.fromEntries(EXPLORE.map(a => [a, 0]));
      // One point at a time to the lowest, so the four even out
      while(left > 0){
        const next = EXPLORE.filter(a => room[a] > 0)
          .sort((a, b) => (w.attrs[a] + give[a]) - (w.attrs[b] + give[b]))[0];
        if(!next) break;
        give[next]++; room[next]--; left--;
      }
      EXPLORE.forEach(a => { if(give[a]) steps.push({ w, attr: a, points: give[a] }); });
      return { steps, left, who: w };
    }
    const need = w => w ? MAX - w.attrs[mainAttr(w)] : 0;
    // Alphas first (quickest to finish goes first), then the Betas
    const order = [[p.am, p.af], [p.bf, p.bm]].flatMap((two, i) =>
      i === 0 ? two.filter(Boolean).sort((a, b) => need(a) - need(b)) : two.filter(Boolean));
    order.forEach(w => {
      const points = Math.min(left, need(w));
      if(points > 0){ steps.push({ w, attr: mainAttr(w), points }); left -= points; }
    });
    return { steps, left };
  }

  // ---- Drawing ---------------------------------------------------------
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if(text !== undefined) el.textContent = text;
    if(className) el.className = className;
    return el;
  };

  function why(w, slot){
    if(!w) return 'Add more wolves to fill this rank.';
    const bits = [mainAttr(w) + ' ' + w.attrs[mainAttr(w)], 'age ' + w.age];
    if(new RegExp(mainAttr(w), 'i').test(w.talent)) bits.push(mainAttr(w) + ' talent');
    const rank = slot.split(' ')[0];
    let text = bits.join(', ') + '. ' + (isRank(w, slot) ? 'Keep them here.' : 'Now: ' + (w.rank || 'no rank') + '.');
    if(w.age >= OLD) text += ' ⚠ ' + (rank === 'Alpha' ? 'Old: could pass away any week, keep the Beta ready.' : 'Old: could pass away any week.');
    return text;
  }

  // The next best wolves of the same sex, so they can be compared
  function others(w, p){
    const chosen = [p.am, p.af, p.bm, p.bf];
    const attr = mainAttr(w);
    const next = Object.values(data.wolves)
      .filter(o => o.sex === w.sex && !o.dead && !chosen.includes(o) && o.attrs[attr] > 0)
      .sort((a, b) => b.attrs[attr] - a.attrs[attr]).slice(0, 3);
    return next.length ? 'Also compared: ' + next.map(o => o.name + ' (' + o.attrs[attr] + ', age ' + o.age + ')').join(', ') : '';
  }

  function drawPicks(p){
    const box = $('rank-picks');
    box.replaceChildren();
    [['Alpha Male', p.am], ['Alpha Female', p.af], ['Beta Male', p.bm], ['Beta Female', p.bf]].forEach(([slot, w]) => {
      const card = make('div', undefined, 'rank-card');
      card.append(make('small', slot), make('strong', w ? w.name : '—'), make('p', why(w, slot)));
      if(w && !w.attrs[mainAttr(w)]) card.appendChild(make('p', 'Type the ' + mainAttr(w) + ' below to rank properly.', 'rank-others'));
      const rest = w && slot.startsWith('Beta') ? others(w, p) : '';
      if(rest) card.appendChild(make('p', rest, 'rank-others'));
      box.appendChild(card);
    });
    $('rank-warning').textContent = p.am && p.af && !p.unrelated
      ? '⚠ Every male and female you added are related. Add an unrelated wolf before breeding.' : '';
  }

  function drawPlan(p){
    const list = $('rank-plan');
    list.replaceChildren();
    const result = plan(p);
    result.steps.forEach(s => {
      const now = s.w.attrs[s.attr];
      list.appendChild(make('li', '+' + s.points + ' ' + s.attr + ' to ' + s.w.name + '  (' + now + ' → ' + (now + s.points) + ')'));
    });
    if(!result.steps.length) list.appendChild(make('li', Object.keys(data.wolves).length ? 'Everything here is already at ' + MAX + '.' : 'Add your wolves first.'));
    $('rank-apply').disabled = !result.steps.length;
    $('rank-apply').onclick = () => {
      result.steps.forEach(s => { s.w.attrs[s.attr] += s.points; });
      save(); draw();
    };
  }

  function drawExplorer(p){
    const pick = $('rank-explorer');
    pick.style.display = data.goal === 'explore' ? '' : 'none';
    pick.replaceChildren(...Object.values(data.wolves).filter(w => !w.dead).map(w => {
      const o = make('option', w.name); o.value = w.id; return o;
    }));
    // Starts on an Alpha until another wolf is chosen
    const first = data.wolves[data.explorer] || p.am || p.af;
    if(first) pick.value = first.id;
  }

  // Which rank the wolf holds now, so it is not swapped for a tiny gain
  function rankCell(w){
    const cell = make('td'), pick = make('select');
    const sex = w.sex === 'male' ? 'Male' : 'Female';
    const held = /^alpha/i.test(w.rank) ? 'Alpha ' + sex : /^beta/i.test(w.rank) ? 'Beta ' + sex : '';
    ['', 'Alpha ' + sex, 'Beta ' + sex].forEach(value => {
      const o = make('option', value || '—'); o.value = value; pick.appendChild(o);
    });
    pick.value = held;
    pick.setAttribute('aria-label', 'Rank now of ' + w.name);
    pick.addEventListener('change', () => {
      // Only one wolf holds each rank
      if(pick.value) Object.values(data.wolves).forEach(o => { if(o.rank === pick.value) o.rank = ''; });
      w.rank = pick.value; save(); setTimeout(draw, 0);
    });
    cell.appendChild(pick);
    return cell;
  }

  function drawTable(){
    const body = $('rank-wolves');
    const focused = body.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : '';
    body.replaceChildren();
    const wolves = Object.values(data.wolves).sort((a, b) => a.sex === b.sex ? a.name.localeCompare(b.name) : a.sex === 'male' ? -1 : 1);
    $('rank-count').textContent = wolves.length + (wolves.length === 1 ? ' wolf added' : ' wolves added');
    wolves.forEach(w => {
      const row = make('tr');
      const number = (value, label, apply) => {
        const cell = make('td'), input = make('input');
        input.type = 'number'; input.min = 0; input.max = MAX; input.value = value;
        input.setAttribute('aria-label', label + ' of ' + w.name);
        if(label !== 'Age' && !value){ input.value = ''; input.placeholder = 'type'; input.className = 'rank-need'; }
        input.addEventListener('change', () => { apply(Math.max(0, Math.min(MAX, parseInt(input.value, 10) || 0))); save(); setTimeout(draw, 0); });
        cell.appendChild(input);
        return cell;
      };
      const remove = make('button', '✕');
      remove.type = 'button';
      remove.title = 'Remove ' + w.name + ' from this list';
      remove.addEventListener('click', () => { delete data.wolves[w.id]; save(); draw(); });
      const last = make('td'); last.appendChild(remove);
      row.append(
        make('td', (w.sex === 'male' ? '♂ ' : '♀ ') + w.name),
        number(w.age, 'Age', v => { w.age = v; }),
        rankCell(w),
        number(w.attrs[mainAttr(w)], mainAttr(w), v => { w.attrs[mainAttr(w)] = v; }),
        make('td', w.talent || '—'),
        last);
      body.appendChild(row);
    });
    if(focused){
      const again = [...body.querySelectorAll('input, select')].find(i => i.getAttribute('aria-label') === focused);
      if(again) again.focus();
    }
  }

  function draw(){
    $('rank-goal').value = data.goal;
    const p = picks();
    drawExplorer(p);
    drawPicks(p);
    drawPlan(p);
    drawTable();
    drawTree();
  }

  $('rank-search').addEventListener('input', drawTree);
  $('rank-add-ticked').addEventListener('click', () => {
    const chosen = treeWolves().filter(w => ticked.has(w.tree));
    if(!chosen.length){ $('rank-ticked-said').textContent = 'Tick at least one wolf first.'; return; }
    addFromTree(chosen);
    ticked.clear(); $('rank-search').value = '';
    draw();
    $('rank-ticked-said').textContent = 'Added ' + chosen.length + '. Now type their numbers in your list below.';
  });
  // Used by the "Rank Helper" button on the tree's pick bar
  window.wpRankAdd = ids => {
    addFromTree(treeWolves().filter(w => ids.includes(w.tree)));
    document.querySelector('[data-page="rank"]').click();
  };

  $('rank-add').addEventListener('click', () => {
    const wolves = parsePages($('rank-paste').value);
    const say = $('rank-said');
    if(!wolves.length){
      say.textContent = 'No wolf found. Open the wolf\'s page, press Ctrl+A then Ctrl+C, and paste here.';
      return;
    }
    wolves.forEach(w => { data.wolves[w.id] = w; });
    save(); draw();
    $('rank-paste').value = '';
    const empty = wolves.filter(w => !w.found).map(w => w.name);
    say.textContent = 'Added ' + wolves.map(w => w.name).join(', ') + '.'
      + (empty.length ? ' No attribute numbers found for ' + empty.join(', ') + ', so type them in the list below.' : '');
  });
  $('rank-goal').addEventListener('change', e => { data.goal = e.target.value; save(); draw(); });
  $('rank-explorer').addEventListener('change', e => { data.explorer = e.target.value; save(); draw(); });
  $('rank-clear').addEventListener('click', () => {
    if(!confirm('Remove all wolves from the Rank Helper? Your family tree is not touched.')) return;
    data.wolves = {}; data.explorer = ''; save(); draw();
  });
  // Relatedness depends on the tree, so work it out again each time the page opens
  document.querySelector('[data-page="rank"]').addEventListener('click', () => setTimeout(draw, 0));
  draw();
})();
