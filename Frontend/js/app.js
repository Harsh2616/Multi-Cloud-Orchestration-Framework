/**
 * App — hash router, toast, modal, clock, health check
 * Manages view lifecycle including stopping live polls on navigation
 */
const App = (() => {
  const VIEWS = {
    dashboard:     () => Dashboard.render(),
    clouds:        () => Clouds.render(),
    vnf:           () => VnfManager.render(),
    orchestration: () => Orchestration.render(),
    telemetry:     () => Telemetry.render(),
    topology:      () => Topology.render(),
    yang:          () => Yang.render()
  };

  // Views that have live polling — call .stop() before leaving
  const LIVE_VIEWS = {
    dashboard: () => Dashboard.stop && Dashboard.stop(),
    telemetry: () => Telemetry.stop && Telemetry.stop()
  };

  const TITLES = {
    dashboard:     'Overview',
    clouds:        'Cloud inventory',
    vnf:           'VNF manager',
    orchestration: 'ONAP Orchestration',
    telemetry:     'Live telemetry',
    topology:      'Network topology',
    yang:          'YANG models'
  };

  let current = null;

  function viewFromHash() {
    const h = window.location.hash.replace('#', '').trim();
    return VIEWS[h] ? h : 'dashboard';
  }

  async function navigate(view) {
    if (!VIEWS[view]) view = 'dashboard';
    if (view === current) return;

    // Stop live polling of the departing view
    if (current && LIVE_VIEWS[current]) LIVE_VIEWS[current]();

    document.querySelectorAll('.nav-item').forEach(el =>
      el.classList.toggle('active', el.dataset.view === view)
    );
    document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
    document.getElementById(`view-${view}`).classList.add('active');
    document.getElementById('page-title').textContent = TITLES[view] || view;

    // Show LIVE badge for live views
    const liveBadge = document.getElementById('live-badge');
    if (liveBadge) liveBadge.classList.toggle('hidden', !LIVE_VIEWS[view]);

    if (window.location.hash !== `#${view}`) history.pushState(null, '', `#${view}`);
    current = view;

    try {
      await VIEWS[view]();
    } catch (err) {
      console.error('View error:', err);
      toast(`Failed to load ${view}: ${err.message}`, 'error');
    }
  }

  async function checkHealth() {
    const dot   = document.getElementById('status-dot');
    const label = document.getElementById('status-label');
    try {
      await Api.health();
      dot.className     = 'status-dot ok';
      label.textContent = 'Backend Connected';
    } catch (_) {
      dot.className     = 'status-dot err';
      label.textContent = 'Backend Offline';
    }
  }

  function startClock() {
    const el = document.getElementById('clock');
    const tick = () => {
      el.textContent = new Date().toLocaleString(undefined, {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
    };
    tick();
    setInterval(tick, 1000);
  }

  function toast(msg, type = 'info', ms = 3500) {
    const c  = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className   = `toast ${type}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity    = '0';
      el.style.transform  = 'translateX(110%)';
      setTimeout(() => el.remove(), 270);
    }, ms);
  }

  function showModal(html) {
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-overlay').classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-overlay').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  }

  async function init() {
    document.querySelectorAll('.nav-item[data-view]').forEach(el =>
      el.addEventListener('click', () => navigate(el.dataset.view))
    );

    document.getElementById('refresh-btn').addEventListener('click', async () => {
      if (!current) return;
      toast('Refreshing…', 'info');
      try {
        if (LIVE_VIEWS[current]) LIVE_VIEWS[current]();
        await VIEWS[current]();
        toast('Refreshed', 'success');
      } catch (e) { toast(e.message, 'error'); }
    });

    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-overlay').addEventListener('click', e => {
      if (e.target === document.getElementById('modal-overlay')) closeModal();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

    window.addEventListener('hashchange', () => navigate(viewFromHash()));

    initAuthScreen();
    startClock();
    await checkHealth();
    setInterval(checkHealth, 30000);
    await navigate(viewFromHash());
  }

  function initAuthScreen() {
    const screen = document.getElementById('auth-screen');
    if (!screen) return;

    const form = document.getElementById('auth-form');
    const nameGroup = document.getElementById('auth-name-group');
    const nameInput = document.getElementById('auth-name');
    const emailInput = document.getElementById('auth-email');
    const passInput = document.getElementById('auth-password');
    const errorBox = document.getElementById('auth-error');
    const submitBtn = document.getElementById('auth-submit-btn');
    const googleBtn = document.getElementById('auth-google-btn');
    const logoutBtn = document.getElementById('logout-btn');
    let mode = 'signin';

    const getAccounts = () => {
      try { return JSON.parse(localStorage.getItem('mcof_accounts') || '[]'); }
      catch (_) { return []; }
    };
    const saveAccounts = (list) => localStorage.setItem('mcof_accounts', JSON.stringify(list));
    const showError = (msg) => {
      if (!errorBox) return;
      errorBox.textContent = msg;
      errorBox.classList.toggle('hidden', !msg);
    };

    const applyUser = (user) => {
      localStorage.setItem('mcof_user', JSON.stringify(user));
      const initials = (user.name || 'NO').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
      const av = document.getElementById('account-avatar');
      const nm = document.getElementById('account-name');
      const rl = document.getElementById('account-role');
      if (av) av.textContent = initials || 'NO';
      if (nm) nm.textContent = user.name || 'Nexora Ops';
      if (rl) rl.textContent = user.provider === 'google' ? 'Google Account' : 'Administrator';
      screen.classList.add('hidden');
    };

    const saved = localStorage.getItem('mcof_user');
    if (saved) {
      try { applyUser(JSON.parse(saved)); } catch (_) {}
    }

    document.querySelectorAll('.auth-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        mode = tab.dataset.authTab;
        showError('');
        document.querySelectorAll('.auth-tab').forEach(t => t.classList.toggle('active', t === tab));
        nameGroup.classList.toggle('hidden', mode !== 'signup');
        submitBtn.textContent = mode === 'signup' ? 'Create Account' : 'Sign In';
      });
    });

    form.addEventListener('submit', e => {
      e.preventDefault();
      showError('');
      const email = emailInput.value.trim().toLowerCase();
      const password = passInput ? passInput.value : '';
      const accounts = getAccounts();

      if (mode === 'signup') {
        if (accounts.some(a => a.email === email)) {
          showError('Account already exists. Please switch to Sign In.');
          return;
        }
        const displayName = nameInput.value.trim() || email.split('@')[0];
        const newAcc = { name: displayName, email, password, provider: 'local' };
        accounts.push(newAcc);
        saveAccounts(accounts);
        applyUser(newAcc);
        toast(`Account created! Welcome, ${displayName}`, 'success');
        return;
      }

      const found = accounts.find(a => a.email === email);
      if (!found) {
        showError('No account found for this email/username. Please create an account first.');
        return;
      }
      if (found.password !== password) {
        showError('Incorrect password. Please try again.');
        return;
      }
      applyUser(found);
      toast(`Welcome back, ${found.name}`, 'success');
    });

    googleBtn.addEventListener('click', () => {
      applyUser({ name: 'Google User', email: 'user@gmail.com', provider: 'google' });
      toast('Signed in with Google', 'success');
    });

    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('mcof_user');
        screen.classList.remove('hidden');
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  return { navigate, toast, showModal, closeModal };
})();
