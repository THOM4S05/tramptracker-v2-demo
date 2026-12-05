(() => {
  const sitePath = new URL('./', document.currentScript.src).pathname;
  const key = 'tramptracker-liam-demo-v1:' + sitePath;

  function read() {
    const stored = localStorage.getItem(key);
    try { return JSON.parse(stored) ?? {}; }
    catch (error) {
      if (error instanceof SyntaxError) return {};
      throw error;
    }
  }

  function write(state) {
    localStorage.setItem(key, JSON.stringify(state));
    return state;
  }

  window.liamDemo = {
    key,
    read,
    update: update => write(update(read())),
    reset: () => write({attempt: crypto.randomUUID()}),
  };
})();
