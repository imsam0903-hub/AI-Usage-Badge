function isUsageConnectionError(error) {
  return /receiving end does not exist|could not establish connection|message (?:port|channel) closed|channel closed before/i.test(error?.message || '');
}

function isOutdatedUsageTab(error) {
  return /extension context invalidated/i.test(error?.message || '');
}

async function requestBadgeUsage(message, stillCurrent) {
  for (const wait of [0, 350, 900]) {
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    if (!stillCurrent()) return null;
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      if (wait === 900 || !isUsageConnectionError(error) || isOutdatedUsageTab(error)) throw error;
    }
  }
}
