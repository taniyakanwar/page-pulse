const form = document.querySelector('#audit-form');
const urlInput = document.querySelector('#url-input');
const button = document.querySelector('#audit-button');
const statusPanel = document.querySelector('#status-panel');
const report = document.querySelector('#report');

const elements = {
  scoreRing: document.querySelector('#score-ring'),
  scoreValue: document.querySelector('#score-value'),
  gradeValue: document.querySelector('#grade-value'),
  resultTitle: document.querySelector('#result-title'),
  resultSummary: document.querySelector('#result-summary'),
  reportMeta: document.querySelector('#report-meta'),
  categoryGrid: document.querySelector('#category-grid'),
  recommendations: document.querySelector('#recommendation-list'),
  serpSite: document.querySelector('#serp-site'),
  serpTitle: document.querySelector('#serp-title'),
  serpDescription: document.querySelector('#serp-description'),
  snapshotList: document.querySelector('#snapshot-list'),
  headingBars: document.querySelector('#heading-bars'),
  keywordTable: document.querySelector('#keyword-table'),
  linkDonut: document.querySelector('#link-donut'),
  linkList: document.querySelector('#link-list'),
  imageProgress: document.querySelector('#image-progress'),
  imageSummary: document.querySelector('#image-summary'),
  missingAltList: document.querySelector('#missing-alt-list'),
  socialList: document.querySelector('#social-list'),
  technicalList: document.querySelector('#technical-list')
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();
  if (!url) return;

  setLoading();

  try {
    const response = await fetch('/api/audit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const data = await response.json();

    if (!response.ok || data.error) {
      throw new Error(data.error?.message ?? 'The audit failed.');
    }

    renderReport(data.report);
  } catch (error) {
    renderError(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Audit';
  }
});

function setLoading() {
  button.disabled = true;
  button.textContent = 'Auditing...';
  report.classList.add('is-hidden');
  statusPanel.className = 'status-panel';
  statusPanel.innerHTML = '<p>Fetching the page, reading HTML, and building the report...</p>';
}

function renderReport(data) {
  renderSummary(data);
  renderCategories(data);
  renderRecommendations(data);
  renderSerp(data);
  renderSnapshot(data);
  renderHeadings(data);
  renderKeywords(data);
  renderLinks(data);
  renderImages(data);
  renderSocial(data);
  renderTechnical(data);

  statusPanel.className = 'status-panel success';
  statusPanel.innerHTML = `<p>Audit complete for ${escapeHtml(data.page.host)}. Scroll down for the full report.</p>`;
  report.classList.remove('is-hidden');
  report.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderSummary(data) {
  elements.scoreRing.style.setProperty('--score', data.score);
  elements.scoreValue.textContent = data.score;
  elements.gradeValue.textContent = data.grade;
  elements.resultTitle.textContent = data.score >= 80 ? 'Your page is in good shape' : 'Your page has improvement opportunities';
  elements.resultSummary.textContent = `${data.recommendations.length || 'No'} priority recommendation${data.recommendations.length === 1 ? '' : 's'} found across SEO, usability, performance, and technical checks.`;
  elements.reportMeta.textContent = `Report generated ${new Date(data.generatedAt).toLocaleString()}`;
}

function renderCategories(data) {
  const categories = ['On-Page SEO', 'Technical', 'Usability', 'Performance'];
  elements.categoryGrid.innerHTML = categories
    .map((category) => {
      const checks = getChecksForCategory(data, category);
      const score = checks.length ? Math.round((checks.filter((item) => item.status === 'pass').length / checks.length) * 100) : 0;
      return `
        <article class="category-card">
          <span>${escapeHtml(category)}</span>
          <strong>${scoreToGrade(score)}</strong>
          <div class="grade-bar"><i style="--value:${score}%"></i></div>
        </article>
      `;
    })
    .join('');
}

function renderRecommendations(data) {
  if (!data.recommendations.length) {
    elements.recommendations.innerHTML = `
      <article class="recommendation">
        <span class="badge">Good</span>
        <div>
          <strong>Core checks passed</strong>
          <p>No major issues were detected in the current audit.</p>
        </div>
        <span class="priority">Healthy</span>
      </article>
    `;
    return;
  }

  elements.recommendations.innerHTML = data.recommendations
    .map((item) => `
      <article class="recommendation">
        <span class="badge">${escapeHtml(item.category)}</span>
        <div>
          <strong>${escapeHtml(item.title)}</strong>
          <p>${escapeHtml(item.detail)}</p>
        </div>
        <span class="priority">${escapeHtml(item.priority)} Priority</span>
      </article>
    `)
    .join('');
}

function renderSerp(data) {
  elements.serpSite.textContent = data.seo.serp.site;
  elements.serpTitle.textContent = data.seo.serp.title;
  elements.serpDescription.textContent = data.seo.serp.description;
}

function renderSnapshot(data) {
  renderDefinitionList(elements.snapshotList, [
    ['Final URL', data.url],
    ['HTTP Status', `${data.httpStatus} ${data.ok ? 'OK' : 'Check response'}`],
    ['Response Time', `${data.responseTimeMs} ms`],
    ['Title Length', `${data.seo.titleLength} characters`],
    ['Description Length', `${data.seo.metaDescriptionLength} characters`],
    ['Word Count', data.wordCount.toLocaleString()],
    ['Content Type', data.contentType || 'Unknown']
  ]);
}

function renderHeadings(data) {
  const counts = Object.entries(data.seo.headings).map(([name, values]) => [name.toUpperCase(), values.length]);
  const max = Math.max(...counts.map(([, count]) => count), 1);
  elements.headingBars.innerHTML = counts
    .map(([name, count]) => `
      <div class="bar-row">
        <strong>${name}</strong>
        <div class="bar-track"><span style="--value:${Math.max((count / max) * 100, count ? 8 : 0)}%"></span></div>
        <span>${count}</span>
      </div>
    `)
    .join('');
}

function renderKeywords(data) {
  if (!data.seo.keywordSummary.length) {
    elements.keywordTable.innerHTML = '<tr><td colspan="5">No keyword data found.</td></tr>';
    return;
  }

  elements.keywordTable.innerHTML = data.seo.keywordSummary
    .map((item) => `
      <tr>
        <td><strong>${escapeHtml(item.keyword)}</strong></td>
        <td>${item.frequency}</td>
        <td>${mark(item.inTitle)}</td>
        <td>${mark(item.inMeta)}</td>
        <td>${mark(item.inHeadings)}</td>
      </tr>
    `)
    .join('');
}

function renderLinks(data) {
  const linkTotal = Math.max(data.links.total, 1);
  const internalPercent = Math.round((data.links.internal / linkTotal) * 100);
  elements.linkDonut.style.setProperty('--internal', internalPercent);
  renderDefinitionList(elements.linkList, [
    ['Total Links', data.links.total],
    ['Internal', data.links.internal],
    ['External Follow', data.links.externalFollow],
    ['External Nofollow', data.links.externalNofollow],
    ['Friendly URLs', data.links.friendly]
  ]);
}

function renderImages(data) {
  const imageTotal = Math.max(data.images.total, 1);
  const coverage = Math.round((data.images.withAlt / imageTotal) * 100);
  elements.imageProgress.style.width = `${coverage}%`;
  elements.imageSummary.textContent = `${data.images.withAlt} of ${data.images.total} images include alt text.`;
  elements.missingAltList.innerHTML = data.images.missingAltExamples.length
    ? data.images.missingAltExamples.map((src) => `<li>${escapeHtml(src)}</li>`).join('')
    : '<li>No missing alt examples found.</li>';
}

function renderSocial(data) {
  renderDefinitionList(elements.socialList, [
    ['Open Graph Tags', data.social.openGraphTags],
    ['X/Twitter Cards', data.social.twitterCardTags],
    ['Facebook', data.social.profiles.facebook || 'Not found'],
    ['X Profile', data.social.profiles.x || 'Not found'],
    ['LinkedIn', data.social.profiles.linkedin || 'Not found'],
    ['YouTube', data.social.profiles.youtube || 'Not found']
  ]);
}

function renderTechnical(data) {
  renderDefinitionList(elements.technicalList, [
    ['Protocol', data.page.protocol.toUpperCase()],
    ['Server IP', data.page.serverIp || 'Unavailable'],
    ['Canonical', data.technical.canonical || 'Missing'],
    ['Robots.txt', data.technical.hasRobotsTxt ? 'Found' : 'Not found'],
    ['Sitemap', data.technical.hasSitemap ? 'Found' : 'Not found'],
    ['Schema JSON-LD', data.technical.structuredDataCount],
    ['Analytics', data.technical.analytics.length ? data.technical.analytics.join(', ') : 'Not detected']
  ]);
}

function renderDefinitionList(target, rows) {
  target.innerHTML = rows
    .map(([term, value]) => `
      <div>
        <dt>${escapeHtml(String(term))}</dt>
        <dd>${escapeHtml(String(value))}</dd>
      </div>
    `)
    .join('');
}

function getChecksForCategory(data, category) {
  return [
    ...data.seo.checks,
    ...data.technical.checks,
    ...data.usability.checks,
    ...data.performance.checks
  ].filter((item) => item.category === category);
}

function scoreToGrade(score) {
  if (score >= 97) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 82) return 'B+';
  if (score >= 75) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

function mark(value) {
  return value ? '<span class="check">Yes</span>' : '<span class="cross">No</span>';
}

function renderError(message) {
  statusPanel.className = 'status-panel error';
  statusPanel.innerHTML = `<p>${escapeHtml(message)}</p>`;
  report.classList.add('is-hidden');
}

function escapeHtml(value) {
  const span = document.createElement('span');
  span.textContent = value;
  return span.innerHTML;
}
