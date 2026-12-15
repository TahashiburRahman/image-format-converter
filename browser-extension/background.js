// Creating a tab does not require permission to read users' tabs or history.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({url: chrome.runtime.getURL('popup.html')});
});
