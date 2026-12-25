const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const chips = (arr, cls = '') => `<div class="chips">${arr.map((x) => `<span class="chip ${cls}">${esc(x)}</span>`).join('')}</div>`;

function socials(p) {
  const s = p.socials;
  const items = [
    s.github && ['GitHub', s.github],
    s.linkedin && ['LinkedIn', s.linkedin],
    s.instagram && ['Instagram', s.instagram],
  ].filter(Boolean);
  return `<div class="socials">
    ${items.map(([n, u]) => `<a class="btn white" href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}
    ${s.email ? `<a class="btn" href="mailto:${esc(s.email)}">Email me</a>` : ''}
  </div>`;
}

function render(st, p) {
  const d = st.def;
  switch (d.kind) {
    case 'about':
      return `
        <div class="who">${p.photo ? `<img src="${esc(p.photo)}" alt="Photo of ${esc(p.name)}" width="828" height="748" />` : ''}
        <div><p class="eyebrow">Hello, I'm</p>
        <h2>${esc(p.name)}</h2><span class="tag">${esc(p.role)}</span></div></div>
        <p class="lead">${esc(p.intro)}</p>
        <p>${esc(p.about)}</p>
        <div class="stats">${p.stats.map((s) => `<div class="stat"><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join('')}</div>
        <h3>Education</h3>
        ${p.education
          .map(
            (e) => `<div class="card">
              <div class="card-top"><strong>${esc(e.degree)}</strong><span class="tag">${esc(e.period)}</span></div>
              <p class="muted">${esc(e.school)}</p><p>${esc(e.description)}</p></div>`,
          )
          .join('')}`;
    case 'skills':
      return `
        <p class="eyebrow">Every fruit on this tree is a skill</p>
        <h2>Skills &amp; stack</h2>
        <h3>Core skills</h3>${chips(p.coreSkills)}
        <h3>Tech stack</h3>${chips(p.techStack, 'lime')}
        <h3>Currently exploring</h3>${chips(p.exploring, 'outline')}`;
    case 'experience':
      return `
        <p class="eyebrow">Where I've been working</p>
        <h2>Experience</h2>
        <div class="timeline">${p.experience
          .map(
            (x) => `<div class="card">
              <div class="card-top"><strong>${esc(x.title)}</strong><span class="tag">${esc(x.period)}</span></div>
              <p class="muted">${esc(x.company)}</p>
              <ul>${x.points.map((pt) => `<li>${esc(pt)}</li>`).join('')}</ul></div>`,
          )
          .join('')}</div>`;
    case 'project': {
      const pr = p.projects[d.projectIndex];
      return `
        ${pr.image ? `<img class="shot" src="${esc(pr.image)}" alt="Screenshot of ${esc(pr.name)}" />` : ''}
        <span class="tag big">${esc(pr.category)}</span>
        <h2>${esc(pr.name)}</h2>
        <p class="lead">${esc(pr.description)}</p>
        <h3>Built with</h3>${chips(pr.stack, 'lime')}
        <div class="actions">${
          pr.url
            ? `<a class="btn" href="${esc(pr.url)}" target="_blank" rel="noopener">View project ↗</a>`
            : `<span class="btn ghost" aria-disabled="true">Link coming soon</span>`
        }</div>`;
    }
    case 'certificates':
      return `
        <p class="eyebrow">Hall of fame</p>
        <h2>Certificates</h2>
        ${p.certificates.map((c) => `<div class="card cert"><strong>${esc(c.name)}</strong><p class="muted">${esc(c.issuer)}</p></div>`).join('')}`;
    case 'contact':
      return `
        <p class="eyebrow">Signal received 📡</p>
        <h2>Let's build something together</h2>
        <p class="lead">Open for freelance work, internships and collaboration. Pick a channel:</p>
        ${socials(p)}
        ${p.socials.email ? `<button class="copy" data-copy="${esc(p.socials.email)}">Copy email: ${esc(p.socials.email)}</button>` : ''}`;
    case 'secret':
      return `
        <p class="eyebrow">✨ Secret found</p>
        <h2>You really explore, huh?</h2>
        <p class="lead">Not many visitors walk all the way to the south pole. That curiosity is exactly what I bring to every project.</p>
        <p>If you made it here, we should probably talk.</p>
        ${socials(p)}`;
  }
  return '';
}

export function createUI({ profile, stations, isTouch, visited: seen = [], onStart, onTravel, onOpen, onVisited, onComplete, onGlobe, onTime, onJump }) {
  const $ = (id) => document.getElementById(id);
  const body = document.body;
  body.classList.add(isTouch ? 'touch' : 'desktop', 'intro');

  const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
  const countable = stations.filter((s) => !s.def.secret);
  const visited = new Set(seen.filter((id) => stations.some((s) => s.id === id)));
  let panelId = null;
  let mapOpen = false;
  let introOpen = true;
  let globe = false;
  let travelling = false;
  let promptStation = null;
  let toastTimer = null;

  const school = profile.education[0]?.school;
  $('intro-sub').textContent = `${profile.name} — ${profile.role}${school ? `, IT student at ${school}` : ''}. Walk around this tiny planet to discover my work.`;

  // ----- Intro -----
  const start = $('start-btn');
  function ready() {
    start.disabled = false;
    start.textContent = 'Start exploring →';
    start.focus({ preventScroll: true });
  }
  start.addEventListener('click', () => {
    introOpen = false;
    start.disabled = true; // a second click must not start twice
    $('intro').classList.add('leaving');
    setTimeout(() => $('intro').classList.add('hidden'), 450);
    body.classList.remove('intro');
    $('scene').focus();
    onStart();
    if (isTouch) $('joystick').classList.remove('hidden');
    setTimeout(() => toast(isTouch ? 'Use the joystick, or tap any building' : 'WASD to walk, or just click any building', 4500), 900);
    setTimeout(() => !globe && !panelId && !mapOpen && toast(isTouch ? 'Pinch out to see the whole planet' : 'Scroll out to see the whole planet', 4500), 9000);
  });

  // ----- Progress -----
  function updateProgress() {
    const n = countable.filter((s) => visited.has(s.id)).length;
    $('progress-text').textContent = `EXPLORED ${n}/${countable.length}`;
    $('progress-bar').style.width = `${(n / countable.length) * 100}%`;
    return n;
  }
  updateProgress();

  // ----- Panel -----
  const panel = $('panel');
  function openPanel(id) {
    const st = byId[id];
    if (!st) return;
    closeMap();
    panelId = id;
    $('panel-title').textContent = `${st.def.icon}  ${st.def.label}`;
    $('panel-body').innerHTML = render(st, profile);
    $('panel-body').scrollTop = 0;
    panel.classList.add('open');
    body.classList.add('panel-open');
    panel.setAttribute('aria-hidden', 'false');
    $('panel-body')
      .querySelectorAll('[data-copy]')
      .forEach((b) =>
        b.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(b.dataset.copy);
            toast('Email copied ✔');
          } catch {
            toast(b.dataset.copy);
          }
        }),
      );
    onOpen?.(id, !visited.has(id));
    if (!visited.has(id)) {
      visited.add(id);
      const n = updateProgress();
      renderMap();
      onVisited?.([...visited]);
      if (st.def.secret) toast('✨ Secret found! You’re a true explorer.', 4000);
      else if (n === countable.length) {
        toast('🏆 You explored the whole planet! Thanks for visiting.', 5000);
        onComplete?.();
      }
    }
    setPrompt(promptStation);
  }
  function closePanel() {
    if (!panelId) return;
    panelId = null;
    panel.classList.remove('open');
    body.classList.remove('panel-open');
    panel.setAttribute('aria-hidden', 'true');
    setPrompt(promptStation);
  }
  $('panel-close').addEventListener('click', closePanel);

  // ----- Quick travel map -----
  function renderMap() {
    $('map-list').innerHTML = countable
      .map(
        (s) => `<button class="map-item${visited.has(s.id) ? ' done' : ''}" data-id="${s.id}">
          <span class="ico">${s.def.icon}</span>
          <span class="txt"><b>${esc(s.def.label)}</b><small>${esc(s.def.blurb)}</small></span>
          <span class="chk">${visited.has(s.id) ? '✔' : '→'}</span></button>`,
      )
      .join('');
  }
  renderMap();
  $('map-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    closeMap();
    onTravel(b.dataset.id);
  });
  function openMap() {
    closePanel();
    mapOpen = true;
    setPrompt(promptStation);
    $('map').classList.remove('hidden');
    $('map-list').querySelector('button')?.focus();
  }
  function closeMap() {
    if (!mapOpen) return;
    mapOpen = false;
    $('map').classList.add('hidden');
    setPrompt(promptStation);
  }
  $('map-btn').addEventListener('click', () => (mapOpen ? closeMap() : openMap()));
  $('map-close').addEventListener('click', closeMap);
  $('map').addEventListener('click', (e) => e.target.id === 'map' && closeMap());
  $('hire-btn').addEventListener('click', () => onTravel('contact'));
  $('globe-btn').addEventListener('click', () => onGlobe());
  $('jump-btn').addEventListener('click', () => onJump());
  const cycleTime = () => ($('time-btn').textContent = onTime());
  $('time-btn').addEventListener('click', cycleTime);
  // Give the keyboard back to the game after a mouse/touch click on a HUD button
  document.querySelectorAll('.hud .btn').forEach((b) => b.addEventListener('pointerup', () => setTimeout(() => document.activeElement === b && b.blur())));

  function setGlobe(on) {
    globe = on;
    body.classList.toggle('globe', on);
    $('globe-btn').textContent = on ? 'Land' : 'Globe';
    $('globe-btn').setAttribute('aria-pressed', String(on));
    $('toast').classList.remove('show');
    setPrompt(promptStation);
  }
  function setStars(n, total) {
    $('star-text').textContent = `★ ${n}/${total}`;
    $('star-text').classList.toggle('done', n === total);
  }

  // ----- Prompt -----
  const prompt = $('prompt');
  function setPrompt(st) {
    promptStation = st;
    const show = st && !panelId && !mapOpen && !introOpen && !globe;
    prompt.parentElement.classList.toggle('show', !!show);
    if (show) $('prompt-text').textContent = `Open ${st.def.label}`;
  }
  prompt.addEventListener('click', () => promptStation && openPanel(promptStation.id));

  // ----- Toast & fade -----
  function toast(msg, ms = 3200) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  function fade(mid, after) {
    const f = $('fade');
    travelling = true;
    f.classList.add('on');
    setTimeout(() => {
      mid?.();
      f.classList.remove('on');
      setTimeout(() => {
        travelling = false;
        after?.();
      }, 320);
    }, 300);
  }

  return {
    ready,
    openPanel,
    closePanel,
    openMap,
    closeMap,
    toggleMap: () => (mapOpen ? closeMap() : openMap()),
    setPrompt,
    toast,
    fade,
    setGlobe,
    setStars,
    cycleTime,
    /** Close whatever is open; false if there was nothing to close. */
    escape() {
      const open = mapOpen || !!panelId;
      if (mapOpen) closeMap();
      else closePanel();
      return open;
    },
    get travelling() {
      return travelling;
    },
    get panelOpen() {
      return !!panelId;
    },
    get blocking() {
      return introOpen || mapOpen;
    },
    get started() {
      return !introOpen;
    },
  };
}
