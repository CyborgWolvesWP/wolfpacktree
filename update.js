// Notices when a newer version of the site is published, warns the visitor,
// counts down and restarts the page. The tree is saved in the browser already.
(function(){
  const meta = document.querySelector('meta[name="app-version"]');
  if(!meta || !/^https?:$/.test(location.protocol)) return;
  const current = meta.content;
  const COUNTDOWN = 60, SNOOZE = 5 * 60 * 1000;
  let latest = null, banner = null, timer = null, left = 0, snoozedUntil = 0;

  // Don't restart in the middle of typing or while a window is open
  const busy = () => {
    const el = document.activeElement;
    return !!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))
      || !!document.querySelector('[role="dialog"]:not(.hidden)');
  };

  function restart(){
    clearInterval(timer);
    if(document.activeElement) document.activeElement.blur(); // keeps a half-typed edit
    try{ sessionStorage.setItem('wpt_restarted_for', latest); }catch(e){}
    // A new address makes the browser fetch the new page instead of its old copy
    setTimeout(() => location.replace(location.pathname + '?u=' + encodeURIComponent(latest)), 300);
  }

  function close(){
    clearInterval(timer);
    if(banner) banner.remove();
    banner = null;
  }

  function show(){
    if(banner) return;
    banner = document.createElement('div');
    banner.id = 'update-banner';
    banner.setAttribute('role', 'status');
    const text = document.createElement('span');
    const button = (label, run, className) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.className = className || '';
      b.addEventListener('click', e => { e.stopPropagation(); run(); });
      return b;
    };
    banner.append(text,
      button('Restart now', restart, 'primary'),
      button('Wait 5 minutes', () => { snoozedUntil = Date.now() + SNOOZE; close(); setTimeout(check, SNOOZE + 1000); }));
    document.body.appendChild(banner);
    left = COUNTDOWN;
    const tick = () => {
      if(busy()){ text.textContent = '🐺 New update ready. Restarting when you finish.'; left = Math.max(left, 10); return; }
      text.textContent = '🐺 New update! Restarting in ' + left + ' seconds. Your tree is saved.';
      if(left-- <= 0) restart();
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  async function check(){
    if(banner || Date.now() < snoozedUntil) return;
    try{
      const reply = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      if(!reply.ok) return;
      latest = String((await reply.json()).version || '');
    }catch(e){ return; }
    let tried = null;
    try{ tried = sessionStorage.getItem('wpt_restarted_for'); }catch(e){}
    // "tried" stops it from restarting over and over if the new page is not out yet
    if(latest && latest !== current && latest !== tried) show();
  }

  check();
  setInterval(check, 60 * 1000);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) check(); });
})();
