let allItems = [];
let filteredItems = [];
let activeType = 'all';
let activeDateRange = 'all';
let exactDate = '';
let groupByDate = false;

const TREND_TOPICS = [
  { label: 'AI', pattern: /\b(AI|GenAI|LLMs?)\b|\bartificial intelligence\b/ },
  { label: 'Ransomware', pattern: /\bransomware\b/i },
  { label: 'Zero-Day', pattern: /\bzero[-\s]?day\b/i },
  { label: 'Malware', pattern: /\bmalware\b/i },
  { label: 'Phishing', pattern: /\bphishing\b/i },
  { label: 'APT', pattern: /\b(APT|threat actor|espionage)\b/i },
  { label: 'Chrome', pattern: /\bchrome\b/i },
  { label: 'Linux', pattern: /\blinux\b/i },
  { label: 'Windows', pattern: /\bwindows\b/i },
  { label: 'Cloud', pattern: /\b(cloud|AWS|Azure|GCP)\b/i }
];

function toLocalDateKey(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function init() {
  try {
    const res = await fetch('blog_feed.json?t=' + Date.now());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const raw = await res.json();

    allItems = raw.map(item => {
      const parsed = new Date(item.published || item.fetched_at);
      return {
        ...item,
        _timestamp: isNaN(parsed) ? 0 : parsed.getTime(),
        _dateKey: isNaN(parsed) ? 'Unknown Date' : toLocalDateKey(parsed)
      };
    });

    populateSources();
    updateStats();
    buildTrends();
    applyFilters();
  } catch (e) {
    document.getElementById('feedContainer').innerHTML =
      '<p style="color: #fb7185;">Error loading blog_feed.json: ' + e.message + '</p>';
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
          <span style="font-family: 'JetBrains Mono', monospace; color: #fbbf24;">${cve}</span>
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

function setDateRange(range, btn) {
  activeDateRange = range;
  exactDate = '';
  document.getElementById('exactDateInput').value = '';
  document.querySelectorAll('.date-presets .chip-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  applyFilters();
}

function setExactDate(dateStr) {
  exactDate = dateStr;
  activeDateRange = 'exact';
  document.querySelectorAll('.date-presets .chip-btn').forEach(b => b.classList.remove('active'));
  applyFilters();
}

function toggleGroupByDate() {
  groupByDate = !groupByDate;
  document.getElementById('groupToggleBtn').classList.toggle('active', groupByDate);
  applyFilters();
}

function resetAllFilters() {
  document.getElementById('searchInput').value = '';
  document.getElementById('sourceSelect').value = 'all';
  document.getElementById('exactDateInput').value = '';
  document.getElementById('sortSelect').value = 'newest';
  exactDate = '';
  activeDateRange = 'all';
  activeType = 'all';

  document.querySelectorAll('.tab-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
  document.querySelectorAll('.date-presets .chip-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.range === 'all');
  });
  applyFilters();
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyFilters() {
  const rawQuery = document.getElementById('searchInput').value.trim();
  const source = document.getElementById('sourceSelect').value;
  const sortOrder = document.getElementById('sortSelect').value;

  const matchedTopic = TREND_TOPICS.find(t => t.label.toLowerCase() === rawQuery.toLowerCase());
  const queryRegex = matchedTopic
    ? matchedTopic.pattern
    : (rawQuery ? new RegExp(escapeRegex(rawQuery), 'i') : null);

  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const ms7d = 7 * 24 * 60 * 60 * 1000;
  const ms30d = 30 * 24 * 60 * 60 * 1000;

  filteredItems = allItems.filter(item => {
    const matchesType = activeType === 'all' || item.type === activeType;
    const matchesSource = source === 'all' || item.source === source;
    const text = `${item.title} ${item.summary} ${(item.cves || []).join(' ')}`;
    const matchesQuery = !queryRegex || queryRegex.test(text);

    let matchesDate = true;
    if (exactDate) {
      matchesDate = item._dateKey === exactDate;
    } else if (activeDateRange === 'today') {
      matchesDate = item._dateKey === todayKey;
    } else if (activeDateRange === '7d') {
      matchesDate = item._timestamp > 0 && (now.getTime() - item._timestamp) <= ms7d;
    } else if (activeDateRange === '30d') {
      matchesDate = item._timestamp > 0 && (now.getTime() - item._timestamp) <= ms30d;
    }

    return matchesType && matchesSource && matchesQuery && matchesDate;
  });

  filteredItems.sort((a, b) => {
    return sortOrder === 'newest' ? b._timestamp - a._timestamp : a._timestamp - b._timestamp;
  });

  const hasActiveFilter = rawQuery || source !== 'all' || activeType !== 'all' || activeDateRange !== 'all' || exactDate;
  document.getElementById('resetBtn').classList.toggle('visible', Boolean(hasActiveFilter));

  renderFeed(filteredItems);
}

function renderCardHTML(item, index) {
  return `
    <article class="card" onclick="openModalByIndex(${index})">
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
    </article>`;
}

function renderFeed(items) {
  const heroSlot = document.getElementById('heroSlot');
  const container = document.getElementById('feedContainer');

  if (!items.length) {
    heroSlot.innerHTML = '';
    container.innerHTML = '<div class="widget" style="text-align:center; padding: 40px; color: var(--text-secondary);">No threat reports match your selected date or filter criteria.</div>';
    return;
  }

  if (groupByDate) {
    heroSlot.innerHTML = '';
    const groups = {};
    items.forEach((item, index) => {
      const label = formatDate(item.published || item.fetched_at);
      if (!groups[label]) groups[label] = [];
      groups[label].push({ item, index });
    });

    container.innerHTML = Object.entries(groups).map(([dateLabel, entries]) => `
      <section class="date-group-section">
        <div class="date-group-header">
          <span class="date-group-badge">${dateLabel}</span>
          <span class="date-group-count">${entries.length} report${entries.length > 1 ? 's' : ''}</span>
        </div>
        <div class="cards-grid">
          ${entries.map(e => renderCardHTML(e.item, e.index)).join('')}
        </div>
      </section>
    `).join('');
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

  container.innerHTML = `<div class="cards-grid">${items.slice(1).map((item, idx) => renderCardHTML(item, idx + 1)).join('')}</div>`;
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
    <h2 style="margin: 14px 0 8px;">${item.title}</h2>
    <p style="color: var(--text-secondary); font-size: 0.85rem;">Published: ${formatDate(item.published || item.fetched_at)}</p>
    ${item.due_date ? `<p style="color: #fb7185; font-weight: 600;">CISA Remediation Due Date: ${item.due_date}</p>` : ''}
    <p style="line-height: 1.68; margin-top: 14px; color: #cbd5e1;">${item.summary}</p>
    <div class="tag-row" style="margin-top: 16px;">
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
