// background.js - Background script for Firefox DOM Scraper Pro

// Create context menu items on installation
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "scrape-picker",
    title: "🎯 Pick Element to Scrape",
    contexts: ["all"]
  });

  chrome.contextMenus.create({
    id: "scrape-tables",
    title: "📊 Scrape Tables on Page",
    contexts: ["all"]
  });

  chrome.contextMenus.create({
    id: "scrape-links",
    title: "🔗 Scrape Links on Page",
    contexts: ["all"]
  });

  chrome.contextMenus.create({
    id: "scrape-images",
    title: "🖼️ Scrape Images on Page",
    contexts: ["all"]
  });
});

// Context Menu Click Listener
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !tab.id) return;

  let mode = "picker";
  if (info.menuItemId === "scrape-tables") mode = "tables";
  if (info.menuItemId === "scrape-links") mode = "links";
  if (info.menuItemId === "scrape-images") mode = "images";

  chrome.tabs.sendMessage(tab.id, { action: "START_SCRAPE", mode: mode }, (response) => {
    if (chrome.runtime.lastError) {
      // Content script might not be loaded yet, inject it
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"]
      }, () => {
        chrome.tabs.sendMessage(tab.id, { action: "START_SCRAPE", mode: mode });
      });
    }
  });
});

// Listener for background tasks or downloads
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "DOWNLOAD_FILE") {
    chrome.downloads.download({
      url: request.url,
      filename: request.filename,
      saveAs: true
    }, (downloadId) => {
      sendResponse({ success: true, downloadId });
    });
    return true; // Keep message channel open for async response
  }
});
