import profile from '../data/profile.json';
import './base.css';
import './classic.css';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TECH_SHORT = { react: 'Re', tailwind: 'Tw', typescript: 'Ts', 'next.js': 'Nx', 'node.js': 'Nd', figma: 'Fi' };
const CATEGORY_ICON = [
  [/game/i, '🎮'],
  [/ai|machine/i, '🤖'],
  [/iot/i, '📡'],
  [/web/i, '🌐'],
];
const iconFor = (cat) => CATEGORY_ICON.find(([re]) => re.test(cat))?.[1] ?? '🧩';

const p = profile;
const s = p.socials;
const year = new Date().getFullYear();
const reason = new URLSearchParams(location.search).get('reason');

// Highlight the last two words of the tagline, like the original site's hero.
const tagWords = p.tagline.toUpperCase().split(' ');
const tagline = `${esc(tagWords.slice(0, -2).join(' '))} <mark>${esc(tagWords.slice(-2).join(' '))}</mark>`;

const section = (id, n, title, body) => `
  <section id="${id}" class="section reveal" aria-labelledby="${id}-title">
    <header class="section-head">
      <span class="num">${String(n).padStart(2, '0')}</span>
      <h2 id="${id}-title">${title}</h2>
    </header>
    ${body}
  </section>`;

const socialLinks = [
  s.github && ['GitHub', s.github],
  s.linkedin && ['LinkedIn', s.linkedin],
  s.instagram && ['Instagram', s.instagram],
].filter(Boolean);

document.getElementById('app').innerHTML = `
  ${
    reason === 'webgl'
      ? `<div class="notice" role="status">Your browser can't show the 3D planet, so here's the classic version. Everything is here too 👋</div>`
      : ''
  }
  <header class="topbar">
    <a class="brand" href="#top" aria-label="${esc(p.nickname)} home">${esc(p.nickname.toUpperCase())}</a>
    <nav aria-label="Sections">
      <a href="#about">About</a>
      <a href="#skills">Skills</a>
      <a href="#experience">Experience</a>
      <a href="#projects">Projects</a>
      <a href="#certificates">Certificates</a>
      <a href="#contact">Contact</a>
    </nav>
    <a class="btn dark small" href="./">🪐 Explore 3D</a>
  </header>

  <main id="main">
    <section class="hero" id="top">
      <div class="hero-text reveal">
        <p class="eyebrow">${esc(p.name)} · ${esc(p.role)}</p>
        <h1>${tagline}</h1>
        <p class="lead">${esc(p.intro)}</p>
        <div class="row">
          <a class="btn" href="#contact">Hire me</a>
          <a class="btn white" href="#projects">See projects</a>
        </div>
      </div>
      <a class="planet-card reveal" href="./" aria-label="Open the interactive 3D planet version">
        <div class="planet" aria-hidden="true">
          <span class="ring"></span><span class="ball"></span><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span>
        </div>
        <div>
          <p class="eyebrow">Interactive version</p>
          <strong>Walk around my tiny 3D planet</strong>
          <span class="go">Explore →</span>
        </div>
      </a>
      <div class="stats reveal">
        ${p.stats.map((st) => `<div class="stat"><b>${esc(st.value)}</b><span>${esc(st.label)}</span></div>`).join('')}
      </div>
    </section>

    ${section(
      'about',
      1,
      'About me',
      `<div class="grid-2">
        <div class="prose about">${p.photo ? `<img src="${esc(p.photo)}" alt="Photo of ${esc(p.name)}" width="828" height="748" loading="lazy" />` : ''}<p>${esc(p.about)}</p></div>
        <div>
          ${p.education
            .map(
              (e) => `<article class="card">
                <p class="eyebrow">Education</p>
                <h3>${esc(e.degree)}</h3>
                <p class="meta">${esc(e.school)} · ${esc(e.period)}</p>
                <p>${esc(e.description)}</p>
              </article>`,
            )
            .join('')}
        </div>
      </div>`,
    )}

    ${section(
      'skills',
      2,
      'Skills',
      `<div class="grid-2">
        <div>
          <h3 class="sub">Core skills</h3>
          <ol class="skill-list">${p.coreSkills.map((k) => `<li>${esc(k)}</li>`).join('')}</ol>
        </div>
        <div>
          <h3 class="sub">Tech stack</h3>
          <div class="tech-grid">${p.techStack
            .map((t) => `<div class="tech"><span>${esc(TECH_SHORT[t.toLowerCase()] ?? t.slice(0, 2))}</span><b>${esc(t)}</b></div>`)
            .join('')}</div>
          <h3 class="sub">Currently exploring</h3>
          <div class="chips">${p.exploring.map((x) => `<span class="chip outline">${esc(x)}</span>`).join('')}</div>
        </div>
      </div>`,
    )}

    ${section(
      'experience',
      3,
      'Experience',
      `<ol class="timeline">${p.experience
        .map(
          (x) => `<li>
            <span class="when">${esc(x.period)}</span>
            <article class="card">
              <h3>${esc(x.title)}</h3>
              <p class="meta">${esc(x.company)}</p>
              <ul>${x.points.map((pt) => `<li>${esc(pt)}</li>`).join('')}</ul>
            </article>
          </li>`,
        )
        .join('')}</ol>`,
    )}

    ${section(
      'projects',
      4,
      'Featured projects',
      `<div class="projects">${p.projects
        .map(
          (pr) => `<article class="project card">
            ${pr.image ? `<img class="shot" src="${esc(pr.image)}" alt="Screenshot of ${esc(pr.name)}" loading="lazy" />` : ''}
            <div class="project-top"><span class="ico" aria-hidden="true">${iconFor(pr.category)}</span><span class="tag">${esc(pr.category)}</span></div>
            <h3>${esc(pr.name)}</h3>
            <p>${esc(pr.description)}</p>
            <div class="chips">${pr.stack.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
            <div class="project-foot">${
              pr.url
                ? `<a class="btn small" href="${esc(pr.url)}" target="_blank" rel="noopener">View project ↗</a>`
                : `<span class="soon">Link coming soon</span>`
            }</div>
          </article>`,
        )
        .join('')}</div>`,
    )}

    ${section(
      'certificates',
      5,
      'Certificates',
      `<div class="certs">${p.certificates
        .map(
          (c, i) => `<article class="cert">
            <span class="cert-n">${String(i + 1).padStart(2, '0')}</span>
            <div><h3>${esc(c.name)}</h3><p class="meta">${esc(c.issuer)}</p></div>
          </article>`,
        )
        .join('')}</div>`,
    )}

    <section id="contact" class="contact reveal" aria-labelledby="contact-title">
      <p class="eyebrow">06 — Contact</p>
      <h2 id="contact-title">Let's build something together.</h2>
      <p class="lead">Open for freelance work, internships and collaboration.</p>
      <div class="row">
        ${s.email ? `<a class="btn dark" href="mailto:${esc(s.email)}">Email me</a>` : ''}
        ${socialLinks.map(([n, u]) => `<a class="btn white" href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}
      </div>
      ${s.email ? `<button class="copy" type="button" data-copy="${esc(s.email)}">${esc(s.email)} <span>Copy</span></button>` : ''}
    </section>
  </main>

  <footer class="footer">
    <span>© ${year} ${esc(p.name)}</span>
    <a href="./">🪐 Explore the 3D planet</a>
    <span class="credit">3D models: KayKit by Kay Lousberg (CC0)</span>
  </footer>
`;

// Copy email
document.querySelectorAll('[data-copy]').forEach((b) =>
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.querySelector('span').textContent = 'Copied ✔';
      setTimeout(() => (b.querySelector('span').textContent = 'Copy'), 1800);
    } catch {
      /* clipboard blocked: the address is visible anyway */
    }
  }),
);

// Reveal on scroll (skipped when the user prefers reduced motion)
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const reveals = document.querySelectorAll('.reveal');
if (reduce || !('IntersectionObserver' in window)) reveals.forEach((el) => el.classList.add('in'));
else {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      }),
    { threshold: 0.12 },
  );
  reveals.forEach((el) => io.observe(el));
}

// Highlight the current section in the nav
const links = [...document.querySelectorAll('.topbar nav a')];
const spy = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${e.target.id}`));
    }),
  { rootMargin: '-45% 0px -50% 0px' },
);
document.querySelectorAll('main section[id]').forEach((sec) => spy.observe(sec));
