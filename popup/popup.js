// popup.js - Controller for DOM Scraper Pro Popup Interface

document.addEventListener('DOMContentLoaded', () => {
  // UI Elements
  const navButtons = document.querySelectorAll('.tab-btn');
  const tabPanes = document.querySelectorAll('.tab-pane');
  const pageHost = document.getElementById('pageHost');
  const resultsBadge = document.getElementById('resultsBadge');
  const scrapedCount = document.getElementById('scrapedCount');
  const resultsHead = document.getElementById('resultsHead');
  const resultsBody = document.getElementById('resultsBody');
  const searchFilter = document.getElementById('searchFilter');
  const exportFilename = document.getElementById('exportFilename');
  const exportFormat = document.getElementById('exportFormat');
  const footerStatus = document.getElementById('footerStatus');

  // Buttons
  const btnScrapeTables = document.getElementById('btnScrapeTables');
  const btnScrapeLinks = document.getElementById('btnScrapeLinks');
  const btnScrapeImages = document.getElementById('btnScrapeImages');
  const btnScrapeHeadings = document.getElementById('btnScrapeHeadings');
  const btnTogglePicker = document.getElementById('btnTogglePicker');
  const btnRunCustomScrape = document.getElementById('btnRunCustomScrape');
  const cssSelectorInput = document.getElementById('cssSelectorInput');
  const btnClearResults = document.getElementById('btnClearResults');
  const btnDownload = document.getElementById('btnDownload');
  const btnCopyClipboard = document.getElementById('btnCopyClipboard');
  const tagChips = document.querySelectorAll('.tag-chip');

  // State Variables
  let currentScrapedData = [];
  let isPickerActive = false;
  let activeTabId = null;

  // Initialize Extension State
  init();

  async function init() {
    setupTabNavigation();
    setupEventListeners();
    await updateActivePageInfo();
    loadStoredData();
    listenForMessages();
  }

  // Get current active tab info
  async function getActiveTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0] || null;
  }

  async function updateActivePageInfo() {
    const tab = await getActiveTab();
    if (tab && tab.url) {
      activeTabId = tab.id;
      try {
        const urlObj = new URL(tab.url);
        pageHost.textContent = urlObj.hostname || tab.title || "Web Page";
      } catch (e) {
        pageHost.textContent = "Restricted Page";
      }
    } else {
      pageHost.textContent = "No Active Tab";
    }
  }

  // Tab Navigation Logic
  function setupTabNavigation() {
    navButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTabId = btn.getAttribute('data-tab');
        switchTab(targetTabId);
      });
    });
  }

  function switchTab(tabId) {
    navButtons.forEach(b => {
      if (b.getAttribute('data-tab') === tabId) {
        b.classList.add('active');
      } else {
        b.classList.remove('active');
      }
    });

    tabPanes.forEach(pane => {
      if (pane.id === tabId) {
        pane.classList.add('active');
      } else {
        pane.classList.remove('active');
      }
    });
  }

  // Load previously saved data from extension local storage
  function loadStoredData() {
    chrome.storage.local.get(['lastScrapedData', 'pageTitle'], (res) => {
      if (res.lastScrapedData && Array.isArray(res.lastScrapedData) && res.lastScrapedData.length > 0) {
        currentScrapedData = res.lastScrapedData;
        renderResultsTable(currentScrapedData);
        if (res.pageTitle) {
          exportFilename.value = sanitizeFilename(res.pageTitle);
        }
      }
    });
  }

  function sanitizeFilename(title) {
    return title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').substring(0, 30) || 'scraped-data';
  }

  // Setup Button Listeners
  function setupEventListeners() {
    btnScrapeTables.addEventListener('click', () => triggerScrape('tables'));
    btnScrapeLinks.addEventListener('click', () => triggerScrape('links'));
    btnScrapeImages.addEventListener('click', () => triggerScrape('images'));
    btnScrapeHeadings.addEventListener('click', () => triggerScrape('headings'));

    btnRunCustomScrape.addEventListener('click', () => {
      const selector = cssSelectorInput.value.trim();
      if (!selector) {
        showStatus('Please enter a CSS selector', true);
        return;
      }
      triggerScrape('custom', selector);
    });

    tagChips.forEach(chip => {
      chip.addEventListener('click', () => {
        const sel = chip.getAttribute('data-selector');
        cssSelectorInput.value = sel;
        triggerScrape('custom', sel);
      });
    });

    btnTogglePicker.addEventListener('click', toggleVisualPicker);

    btnClearResults.addEventListener('click', () => {
      currentScrapedData = [];
      chrome.storage.local.remove(['lastScrapedData']);
      renderResultsTable([]);
      showStatus('Results cleared');
    });

    searchFilter.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase().trim();
      if (!query) {
        renderResultsTable(currentScrapedData);
        return;
      }
      const filtered = currentScrapedData.filter(item => {
        return Object.values(item).some(val => String(val).toLowerCase().includes(query));
      });
      renderResultsTable(filtered, true);
    });

    btnDownload.addEventListener('click', exportData);
    btnCopyClipboard.addEventListener('click', copyToClipboard);
  }

  // Send message to Content Script
  async function triggerScrape(mode, selector = null) {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      showStatus('Cannot access tab', true);
      return;
    }

    showStatus('Scraping DOM...');

    // Function to execute message request
    const sendMsg = () => {
      chrome.tabs.sendMessage(tab.id, {
        action: 'START_SCRAPE',
        mode: mode,
        selector: selector
      }, (response) => {
        if (chrome.runtime.lastError) {
          // Dynamic injection fallback if content script isn't injected yet
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js']
          }, () => {
            setTimeout(() => {
              chrome.tabs.sendMessage(tab.id, {
                action: 'START_SCRAPE',
                mode: mode,
                selector: selector
              }, handleScrapeResponse);
            }, 100);
          });
        } else {
          handleScrapeResponse(response);
        }
      });
    };

    sendMsg();
  }

  function handleScrapeResponse(response) {
    if (response && response.success) {
      currentScrapedData = response.data || [];
      if (response.title) {
        exportFilename.value = sanitizeFilename(response.title);
      }
      renderResultsTable(currentScrapedData);
      switchTab('exportTab');
      showStatus(`Successfully scraped ${currentScrapedData.length} records!`);
    } else {
      showStatus('No elements found or error occurred', true);
    }
  }

  // Toggle Interactive Visual Picker
  async function toggleVisualPicker() {
    const tab = await getActiveTab();
    if (!tab || !tab.id) return;

    isPickerActive = !isPickerActive;
    const action = isPickerActive ? 'START_PICKER' : 'STOP_PICKER';

    chrome.tabs.sendMessage(tab.id, { action }, (res) => {
      if (chrome.runtime.lastError) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        }, () => {
          chrome.tabs.sendMessage(tab.id, { action });
        });
      }
    });

    updatePickerUI();
  }

  function updatePickerUI() {
    const statusCard = document.querySelector('.picker-status-card');
    const statusTitle = document.getElementById('pickerStatusTitle');
    const statusDesc = document.getElementById('pickerStatusDesc');

    btnTogglePicker.replaceChildren();
    const iconSpan = document.createElement('span');

    if (isPickerActive) {
      statusCard.classList.add('active');
      statusTitle.textContent = 'Picker Active on Page';
      statusDesc.textContent = 'Hover and click any element on the webpage window to scrape.';
      iconSpan.textContent = '⏹️';
      btnTogglePicker.appendChild(iconSpan);
      btnTogglePicker.appendChild(document.createTextNode(' Stop Picker'));
      btnTogglePicker.classList.replace('btn-primary', 'btn-secondary');
    } else {
      statusCard.classList.remove('active');
      statusTitle.textContent = 'Picker is Idle';
      statusDesc.textContent = 'Click below to activate hover inspector on active tab.';
      iconSpan.textContent = '🎯';
      btnTogglePicker.appendChild(iconSpan);
      btnTogglePicker.appendChild(document.createTextNode(' Activate Visual Picker'));
      btnTogglePicker.classList.replace('btn-secondary', 'btn-primary');
    }
  }

  // Listen for runtime background messages (e.g. from visual picker completion)
  function listenForMessages() {
    chrome.runtime.onMessage.addListener((request) => {
      if (request.action === 'SCRAPE_COMPLETE') {
        isPickerActive = false;
        updatePickerUI();
        currentScrapedData = request.data || [];
        if (request.title) exportFilename.value = sanitizeFilename(request.title);
        renderResultsTable(currentScrapedData);
        switchTab('exportTab');
        showStatus(`Scraped ${currentScrapedData.length} items with visual picker!`);
      }
    });
  }

  // Render Table View safely without innerHTML
  function renderResultsTable(data, isFiltered = false) {
    const count = data.length;
    resultsBadge.textContent = count;
    if (!isFiltered) scrapedCount.textContent = count;

    resultsHead.replaceChildren();
    resultsBody.replaceChildren();

    if (count === 0) {
      const headRow = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = 'No data';
      headRow.appendChild(th);
      resultsHead.appendChild(headRow);

      const bodyRow = document.createElement('tr');
      const td = document.createElement('td');
      td.className = 'empty-state';

      const iconDiv = document.createElement('div');
      iconDiv.className = 'empty-icon';
      iconDiv.textContent = '📥';

      const p = document.createElement('p');
      p.textContent = 'No scraped data available.';

      const span = document.createElement('span');
      span.textContent = 'Use Quick Presets or Visual Picker to extract data.';

      td.appendChild(iconDiv);
      td.appendChild(p);
      td.appendChild(span);
      bodyRow.appendChild(td);
      resultsBody.appendChild(bodyRow);
      return;
    }

    // Determine unique column keys from all records
    const keysSet = new Set();
    data.forEach(item => {
      Object.keys(item).forEach(k => keysSet.add(k));
    });
    const headers = Array.from(keysSet);

    // Build Header
    const headRow = document.createElement('tr');
    headers.forEach(h => {
      const th = document.createElement('th');
      th.textContent = String(h);
      headRow.appendChild(th);
    });
    resultsHead.appendChild(headRow);

    // Build Body (Max 100 rows rendered in popup for performance)
    const renderLimit = Math.min(count, 100);

    for (let i = 0; i < renderLimit; i++) {
      const row = data[i];
      const tr = document.createElement('tr');
      headers.forEach(h => {
        const td = document.createElement('td');
        const val = row[h] !== undefined ? String(row[h]) : '';
        td.textContent = val;
        td.title = val;
        tr.appendChild(td);
      });
      resultsBody.appendChild(tr);
    }

    if (count > 100) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = headers.length;
      td.style.textAlign = 'center';
      td.style.color = 'var(--text-muted)';
      td.style.padding = '8px';
      td.textContent = `... and ${count - 100} more rows (all will be exported)`;
      tr.appendChild(td);
      resultsBody.appendChild(tr);
    }
  }

  // Export Data Logic (CSV / JSON)
  function exportData() {
    if (currentScrapedData.length === 0) {
      showStatus('No data to export!', true);
      return;
    }

    const format = exportFormat.value;
    const name = exportFilename.value.trim() || 'scraped-data';

    if (format === 'csv') {
      const csvContent = generateCSV(currentScrapedData);
      downloadFile(csvContent, `${name}.csv`, 'text/csv;charset=utf-8;');
    } else if (format === 'json') {
      const jsonContent = JSON.stringify(currentScrapedData, null, 2);
      downloadFile(jsonContent, `${name}.json`, 'application/json;charset=utf-8;');
    }
  }

  // Generate UTF-8 BOM CSV File
  function generateCSV(data) {
    if (!data || data.length === 0) return '';

    const keysSet = new Set();
    data.forEach(item => {
      Object.keys(item).forEach(k => keysSet.add(k));
    });
    const headers = Array.from(keysSet);

    const formatCell = (val) => {
      if (val === null || val === undefined) return '""';
      let str = String(val);
      // Escape quotes
      str = str.replace(/"/g, '""');
      return `"${str}"`;
    };

    let csvLines = [];
    csvLines.push(headers.map(formatCell).join(','));

    data.forEach(row => {
      const line = headers.map(h => formatCell(row[h]));
      csvLines.push(line.join(','));
    });

    // Add UTF-8 BOM prefix for seamless Microsoft Excel compatibility
    return '\uFEFF' + csvLines.join('\r\n');
  }

  function downloadFile(content, fileName, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);

    // Try background download API first
    chrome.runtime.sendMessage({
      action: 'DOWNLOAD_FILE',
      url: url,
      filename: fileName
    }, (res) => {
      if (chrome.runtime.lastError || !res || !res.success) {
        // Fallback DOM download
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      showStatus(`Saved ${fileName}!`);
    });
  }

  function copyToClipboard() {
    if (currentScrapedData.length === 0) {
      showStatus('No data to copy!', true);
      return;
    }

    const format = exportFormat.value;
    let content = '';

    if (format === 'csv') {
      content = generateCSV(currentScrapedData);
    } else {
      content = JSON.stringify(currentScrapedData, null, 2);
    }

    navigator.clipboard.writeText(content).then(() => {
      showStatus('Copied to clipboard!');
    }).catch(err => {
      showStatus('Failed to copy', true);
    });
  }

  function showStatus(msg, isError = false) {
    footerStatus.textContent = msg;
    footerStatus.style.color = isError ? '#ef4444' : '#10b981';
    setTimeout(() => {
      footerStatus.textContent = 'Ready to scrape';
      footerStatus.style.color = 'var(--text-dim)';
    }, 4000);
  }
});
