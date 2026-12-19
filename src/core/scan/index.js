const { createWindowsScanner } = require('./windows');
const { scanFallback } = require('./windows-fallback');
const { scanUnix } = require('./unix');

// A scan resolves to { listeners: [{ port, pid, address }], processes: [...], limited? }.
// `processes` covers the listeners and their ancestors.
function createScanner({ platform = process.platform, helper, fallback = scanFallback, unix = scanUnix } = {}) {
  if (platform !== 'win32') return { scan: unix, stop() {} };

  const primary = helper || createWindowsScanner();
  let failures = 0;
  let stopped = false;
  return {
    async scan() {
      // Three failures in a row means PowerShell is not going to work here: stop trying.
      if (failures >= 3) return fallback();
      try {
        const result = await primary.scan();
        failures = 0;
        return result;
      } catch (err) {
        if (stopped) throw err;
        failures++;
        console.error('port-peek: scan helper failed, using netstat:', err.message);
        return fallback();
      }
    },
    stop() {
      stopped = true;
      primary.stop();
    },
  };
}

module.exports = { createScanner };
