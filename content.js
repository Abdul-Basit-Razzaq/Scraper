// content.js - DOM Content Scraper Script for Firefox Extension

(function () {
  if (window.__DOM_SCRAPER_INJECTED__) return;
  window.__DOM_SCRAPER_INJECTED__ = true;

  let isPickerActive = false;
  let hoveredElement = null;
  let highlightOverlay = null;
  let infoBadge = null;

  // Create isolated UI overlay for visual element picker
  function createInspectorOverlay() {
    if (document.getElementById('dom-scraper-container')) return;

    const container = document.createElement('div');
    container.id = 'dom-scraper-container';
    container.style.cssText = 'position: absolute; top:0; left:0; width:0; height:0; z-index: 2147483647; pointer-events: none;';

    highlightOverlay = document.createElement('div');
    highlightOverlay.style.cssText = `
      position: absolute;
      border: 2px dashed #6366f1;
      background: rgba(99, 102, 241, 0.15);
      box-shadow: 0 0 12px rgba(99, 102, 241, 0.4);
      transition: all 0.08s ease-out;
      pointer-events: none;
      border-radius: 4px;
      display: none;
      z-index: 2147483646;
    `;

    infoBadge = document.createElement('div');
    infoBadge.style.cssText = `
      position: absolute;
      background: #0f172a;
      color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 6px;
      border: 1px solid #334155;
      box-shadow: 0 4px 12px rgba(0,0,0,0.4);
      pointer-events: none;
      display: none;
      white-space: nowrap;
      z-index: 2147483647;
    `;

    container.appendChild(highlightOverlay);
    container.appendChild(infoBadge);
    document.body.appendChild(container);
  }

  // Generate unique selector for an element
  function generateCssSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    let path = [];
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      let selector = el.nodeName.toLowerCase();
      if (el.className && typeof el.className === 'string') {
        const classes = el.className.trim().split(/\s+/).filter(c => c && !c.startsWith('dom-scraper'));
        if (classes.length > 0) {
          selector += '.' + classes.map(c => CSS.escape(c)).join('.');
        }
      }
      path.unshift(selector);
      if (el.id) break;
      el = el.parentElement;
      if (path.length >= 3) break; // Limit depth for usability
    }
    return path.join(' > ');
  }

  // Count similar elements on page
  function countSimilarElements(el) {
    const selector = generateCssSelector(el);
    try {
      return { selector, count: document.querySelectorAll(selector).length };
    } catch (e) {
      return { selector: el.tagName.toLowerCase(), count: document.getElementsByTagName(el.tagName).length };
    }
  }

  // Hover event handler for Visual Picker
  function handleMouseOver(e) {
    if (!isPickerActive) return;
    const target = e.target;
    if (target.closest('#dom-scraper-container')) return;

    hoveredElement = target;
    const rect = target.getBoundingClientRect();
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;

    highlightOverlay.style.top = `${rect.top + scrollY}px`;
    highlightOverlay.style.left = `${rect.left + scrollX}px`;
    highlightOverlay.style.width = `${rect.width}px`;
    highlightOverlay.style.height = `${rect.height}px`;
    highlightOverlay.style.display = 'block';

    const { selector, count } = countSimilarElements(target);
    infoBadge.textContent = `<${target.tagName.toLowerCase()}> | ${selector} (${count} match${count > 1 ? 'es' : ''})`;
    
    // Position badge above or below element
    let badgeTop = rect.top + scrollY - 30;
    if (badgeTop < scrollY + 5) badgeTop = rect.bottom + scrollY + 5;
    
    infoBadge.style.top = `${badgeTop}px`;
    infoBadge.style.left = `${Math.max(5, rect.left + scrollX)}px`;
    infoBadge.style.display = 'block';
  }

  // Click event handler for Visual Picker
  function handleClick(e) {
    if (!isPickerActive) return;
    e.preventDefault();
    e.stopPropagation();

    if (!hoveredElement) return;

    const { selector } = countSimilarElements(hoveredElement);
    stopPicker();

    // Extract data from selected element and similar elements
    const extractedData = extractBySelector(selector);
    
    showToast(`Scraped ${extractedData.length} item(s)!`);
    
    // Store in runtime storage for popup UI
    chrome.storage.local.set({
      lastScrapedData: extractedData,
      lastSelector: selector,
      scrapedAt: new Date().toISOString(),
      pageTitle: document.title,
      pageUrl: window.location.href
    }, () => {
      // Notify extension popup if open
      chrome.runtime.sendMessage({
        action: "SCRAPE_COMPLETE",
        data: extractedData,
        selector: selector,
        title: document.title,
        url: window.location.href
      });
    });
  }

  function startPicker() {
    createInspectorOverlay();
    isPickerActive = true;
    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('click', handleClick, true);
    showToast("🎯 Picker Active: Click any element to scrape!");
  }

  function stopPicker() {
    isPickerActive = false;
    document.removeEventListener('mouseover', handleMouseOver, true);
    document.removeEventListener('click', handleClick, true);
    if (highlightOverlay) highlightOverlay.style.display = 'none';
    if (infoBadge) infoBadge.style.display = 'none';
  }

  // Toast Notification on Page
  function showToast(message) {
    let toast = document.getElementById('dom-scraper-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'dom-scraper-toast';
      toast.style.cssText = `
        position: fixed;
        bottom: 24px;
        right: 24px;
        background: #0f172a;
        color: #6366f1;
        border: 1px solid #6366f1;
        padding: 12px 20px;
        border-radius: 8px;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 14px;
        font-weight: 600;
        box-shadow: 0 10px 25px rgba(0,0,0,0.5);
        z-index: 2147483647;
        transition: opacity 0.3s ease;
      `;
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.style.opacity = '1';
    setTimeout(() => {
      toast.style.opacity = '0';
    }, 3500);
  }

  // Data Extractors
  function cleanText(str) {
    if (!str) return '';
    return str.replace(/\s+/g, ' ').trim();
  }

  function extractBySelector(selector) {
    const elements = document.querySelectorAll(selector);
    const results = [];

    elements.forEach((el, index) => {
      const item = {
        index: index + 1,
        tag: el.tagName.toLowerCase(),
        text: cleanText(el.innerText || el.textContent),
      };

      if (el.tagName === 'A' || el.querySelector('a')) {
        const anchor = el.tagName === 'A' ? el : el.querySelector('a');
        item.href = anchor.href || '';
        item.linkText = cleanText(anchor.innerText);
      }

      if (el.tagName === 'IMG' || el.querySelector('img')) {
        const img = el.tagName === 'IMG' ? el : el.querySelector('img');
        item.src = img.src || '';
        item.alt = img.alt || '';
      }

      // Collect data attributes
      Array.from(el.attributes).forEach(attr => {
        if (attr.name.startsWith('data-')) {
          item[attr.name] = attr.value;
        }
      });

      results.push(item);
    });

    return results;
  }

  function scrapeTables() {
    const tables = document.querySelectorAll('table');
    const results = [];

    tables.forEach((table, tableIdx) => {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (rows.length === 0) return;

      // Detect headers
      let headers = [];
      const ths = table.querySelectorAll('th');
      if (ths.length > 0) {
        headers = Array.from(ths).map(th => cleanText(th.innerText));
      }

      rows.forEach((row, rowIdx) => {
        const cells = Array.from(row.querySelectorAll('td'));
        if (cells.length === 0) return; // Skip header-only row if handled

        const rowData = { table: tableIdx + 1, row: rowIdx + 1 };
        cells.forEach((cell, cellIdx) => {
          const colName = headers[cellIdx] || `Column_${cellIdx + 1}`;
          rowData[colName] = cleanText(cell.innerText);

          // If cell contains link, also capture href
          const link = cell.querySelector('a');
          if (link && link.href) {
            rowData[`${colName}_URL`] = link.href;
          }
        });
        results.push(rowData);
      });
    });

    return results;
  }

  function scrapeLinks() {
    const links = document.querySelectorAll('a[href]');
    const results = [];

    links.forEach((link, idx) => {
      const href = link.getAttribute('href');
      if (!href || href.startsWith('javascript:') || href.startsWith('#')) return;

      results.push({
        index: idx + 1,
        text: cleanText(link.innerText) || cleanText(link.title) || '[No Text]',
        url: link.href,
        target: link.target || '_self',
        rel: link.rel || ''
      });
    });

    return results;
  }

  function scrapeImages() {
    const images = document.querySelectorAll('img');
    const results = [];

    images.forEach((img, idx) => {
      if (!img.src) return;
      results.push({
        index: idx + 1,
        alt: cleanText(img.alt) || '[No Alt Text]',
        src: img.src,
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0
      });
    });

    return results;
  }

  function scrapeHeadings() {
    const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const results = [];

    headings.forEach((h, idx) => {
      const text = cleanText(h.innerText);
      if (!text) return;
      results.push({
        index: idx + 1,
        level: h.tagName.toLowerCase(),
        text: text
      });
    });

    return results;
  }

  // Message listener from background script or popup
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    let data = [];

    switch (request.action) {
      case "START_PICKER":
        startPicker();
        sendResponse({ status: "PICKER_STARTED" });
        break;

      case "STOP_PICKER":
        stopPicker();
        sendResponse({ status: "PICKER_STOPPED" });
        break;

      case "START_SCRAPE":
      case "SCRAPE_MODE":
        if (request.mode === "picker") {
          startPicker();
          sendResponse({ status: "PICKER_STARTED" });
          return true;
        } else if (request.mode === "tables") {
          data = scrapeTables();
        } else if (request.mode === "links") {
          data = scrapeLinks();
        } else if (request.mode === "images") {
          data = scrapeImages();
        } else if (request.mode === "headings") {
          data = scrapeHeadings();
        } else if (request.mode === "custom" && request.selector) {
          data = extractBySelector(request.selector);
        }

        // Save to chrome storage
        chrome.storage.local.set({
          lastScrapedData: data,
          lastSelector: request.selector || request.mode,
          scrapedAt: new Date().toISOString(),
          pageTitle: document.title,
          pageUrl: window.location.href
        }, () => {
          sendResponse({
            success: true,
            count: data.length,
            data: data,
            title: document.title,
            url: window.location.href
          });
        });
        return true; // Keep channel open

      case "PING":
        sendResponse({ status: "PONG" });
        break;
    }
  });

})();
