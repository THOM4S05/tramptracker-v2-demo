(() => {
  const add = document.getElementById('computer-scoring');
  const reset = document.getElementById('reset-demo');
  const status = document.getElementById('demo-status');
  const demo = window.liamDemo;

  function render(state) {
    add.disabled = Boolean(state.computerScoring);
    reset.disabled = !state.computerScoring && !state.draft && !state.saved;
    if (state.computerScoring) {
      status.textContent = 'Computer estimates added. Review the remaining fields in judging.';
    } else if (state.saved) {
      status.textContent = 'A scorecard is saved in this browser.';
    } else if (state.draft) {
      status.textContent = 'A judging draft is saved in this browser.';
    } else {
      status.textContent = 'Start judging manually or add the available computer estimates.';
    }
  }

  function showStorageError() {
    status.textContent = 'Could not access demo storage in this browser.';
  }

  function refresh() {
    try { render(demo.read()); }
    catch { showStorageError(); }
  }

  add.addEventListener('click', () => {
    try { render(demo.update(state => ({...state, computerScoring: true}))); }
    catch { showStorageError(); }
  });

  reset.addEventListener('click', () => {
    try {
      const state = demo.read();
      if ((state.draft || state.saved) && !confirm('Clear the draft and any saved score for this demo?')) return;
      render(demo.reset());
      status.textContent = 'Demo reset. Open judging to start a new attempt.';
    } catch { showStorageError(); }
  });

  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', event => {
    if (event.key === demo.key || event.key === null) refresh();
  });
  refresh();
})();
