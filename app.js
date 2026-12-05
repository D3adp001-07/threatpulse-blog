let allItems = [];
let filteredItems = [];
let activeType = 'all';

const TREND_TOPICS = [
  { label: 'Ransomware', pattern: /\bransomware\b/i },
  { label: 'Zero-Day', pattern: /\bzero[-\s]?day\b/i },
  { label: 'Malware', pattern: /\bmalware\b/i },
  { label: 'Phishing', pattern: /\bphishing\b/i },
  { label: 'AI', pattern: /\b(ai|artificial intelligence)\b/i },
  { label: 'APT', pattern: /\b(apt|threat actor|espionage)\b/i },
  { label: 'Chrome', pattern: /\bchrome\b/i },
  { label: 'Linux', pattern: /\blinux\b/i },
  { label: 'Windows', pattern: /\bwindows\b/i },
  { label: 'Cloud', pattern: /\b(cloud|aws|azure|gcp)\b/i }
];

async function init() {
  try {
    const res = await fetch('blog_feed.json?t=' + Date.now());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    allItems = await res.json();
    populateSources();
    updateStats();
    buildTrends();
    applyFilters();
  } catch (e) {
    document.getElementById('feedGrid').innerHTML =
      '<p style="color: var(--danger);">Error loading blog_feed.json: ' + e.message + '</p>';
  }
}

function populateSources() {
  const select = document.getElementById('sourceSelect');
  const sources = [...new Set(allItems.map(i => i.source))].sort();
  sources.forEach(src => {
    const opt = document.createElement('option');
    opt.value = src;
    opt.textContent = src;
    select.appendChild(opt);
  });
}

function updateStats() {
  document.getElementById('statTotal').textContent = allItems.length;
  document.getElementById('statCisa').textContent = allItems.filter(i => i.type === 'advisory').length;
  const uniqueCves = new Set(allItems.flatMap(i => i.cves || []));
  document.getElementById('statCves').textContent = uniqueCves.size;
  document.getElementById('statSources').textContent = new Set(allItems.map(i => i.source)).size;
}

function buildTrends() {
  const cveCounts = {};
  allItems.forEach(item => {
    (item.cves || []).forEach(cve => cveCounts[cve] = (cveCounts[cve] || 0) + 1);
  });
  const topCves = Object.entries(cveCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const cveContainer = document.getElementById('cveTrends');
  cveContainer.innerHTML = topCves.length
    ? topCves.map(([cve, count]) => `
        <div class="trend-item" onclick="quickSearch('${cve}')">
          <span style="font-family: 'JetBrains Mono', monospace; color: var(--warning);">${cve}</span>
          <span class="trend-count">${count}</span>
        </div>`).join('')
    : '<div style="color: var(--text-secondary); font-size: 0.85rem;">No CVEs tracked yet.</div>';

  const topicCounts = TREND_TOPICS.map(topic => {
    const count = allItems.filter(i => topic.pattern.test(`${i.title} ${i.summary}`)).length;
    return { label: topic.label, count };
  }).filter(t => t.count > 0).sort((a, b) => b.count - a.count);

  document.getElementById('topicTrends').innerHTML = topicCounts.map(t => `
    <div class="trend-item" onclick="quickSearch('${t.label}')">
      <span>#${t.label}</span>
      <span class="trend-count">${t.count}</span>
    </div>`).join('');
}

function quickSearch(term) {
  document.getElementById('searchInput').value = term;
  applyFilters();
}

function setType(type, btn) {
  activeType = type;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  applyFilters();
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyFilters() {
  const rawQuery = document.getElementById('searchInput').value.trim();
  const source = document.getElementById('sourceSelect').value;

  // Use whole-word matching when clicking a sidebar topic tag
  const matchedTopic = TREND_TOPICS.find(t => t.label.toLowerCase() === rawQuery.toLowerCase());
  const queryRegex = matchedTopic
    ? matchedTopic.pattern
    : (rawQuery ? new RegExp(escapeRegex(rawQuery), 'i') : null);

  filteredItems = allItems.filter(item => {
    const matchesType = activeType === 'all' || item.type === activeType;
    const matchesSource = source === 'all' || item.source === source;
    const text = `${item.title} ${item.summary} ${(item.cves || []).join(' ')}`;
    const matchesQuery = !queryRegex || queryRegex.test(text);
    return matchesType && matchesSource && matchesQuery;
  });

  renderFeed(filteredItems);
}

function renderFeed(items) {
  const heroSlot = document.getElementById('heroSlot');
  const grid = document.getElementById('feedGrid');

  if (!items.length) {
    heroSlot.innerHTML = '';
    grid.innerHTML = '<p style="color: var(--text-secondary);">No matching threat reports found.</p>';
    return;
  }

  const lead = items[0];
  heroSlot.innerHTML = `
    <article class="hero-card ${lead.image ? '' : 'no-img'}" onclick="openModalByIndex(0)">
      <div class="hero-body">
        <div class="meta-row">
          <span class="source-badge ${lead.type}">Featured • ${lead.source}</span>
          <span>${formatDate(lead.published || lead.fetched_at)}</span>
        </div>
        <h2 class="hero-title">${lead.title}</h2>
        <p class="card-summary">${lead.summary}</p>
        <div class="tag-row">
          ${(lead.cves || []).map(c => `<span class="cve-pill">${c}</span>`).join('')}
        </div>
      </div>
      ${lead.image ? `<img class="hero-img" src="${lead.image}" alt="" onerror="this.style.display='none'">` : ''}
    </article>`;

  grid.innerHTML = items.slice(1).map((item, idx) => `
    <article class="card" onclick="openModalByIndex(${idx + 1})">
      ${item.image ? `<img class="card-thumb" src="${item.image}" alt="" onerror="this.style.display='none'">` : ''}
      <div class="card-content">
        <div class="meta-row">
          <span class="source-badge ${item.type}">${item.source}</span>
          <span>${formatDate(item.published || item.fetched_at)}</span>
        </div>
        <h3 class="card-title">${item.title}</h3>
        <p class="card-summary">${item.summary}</p>
        <div class="tag-row">
          ${(item.cves || []).map(c => `<span class="cve-pill">${c}</span>`).join('')}
        </div>
      </div>
    </article>`).join('');
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return isNaN(d) ? dateStr : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function openModalByIndex(index) {
  const item = filteredItems[index];
  if (!item) return;
  document.getElementById('modalBody').innerHTML = `
    <span class="source-badge ${item.type}">${item.source}</span>
    <h2 style="margin: 12px 0;">${item.title}</h2>
    <p style="color: var(--text-secondary); font-size: 0.85rem;">Published: ${formatDate(item.published || item.fetched_at)}</p>
    ${item.due_date ? `<p style="color: var(--danger); font-weight: 600;">CISA Remediation Due Date: ${item.due_date}</p>` : ''}
    <p style="line-height: 1.65; margin-top: 14px;">${item.summary}</p>
    <div class="tag-row" style="margin-top: 14px;">
      ${(item.cves || []).map(c => `<span class="cve-pill">${c}</span>`).join('')}
    </div>
    <a class="btn-primary" href="${item.url}" target="_blank" rel="noopener">Read Full Source Report ↗</a>
  `;
  document.getElementById('modalBackdrop').classList.add('open');
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.remove('open');
}

init();