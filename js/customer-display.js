(function () {
  'use strict';

  const CustomerDisplay = {
    data: { storeName: 'ZenPos Restaurant', pending: [], preparing: [], ready: [] },
    soundEnabled: localStorage.getItem('cds_sound') !== '0',
    pollTimer: null,
    clockTimer: null,
    syncChannel: null,
    knownReadyIds: new Set(),
    isFirstLoad: true,
    isStandalone: false,

    async render(options = {}) {
      this.isStandalone = Boolean(options.standalone);
      const rootId = options.rootId || 'main-content';
      const mc = document.getElementById(rootId);
      if (!mc) return;

      if (!this.isStandalone && window.POS && window.POS.App && typeof window.POS.App.collapseSidebar === 'function') {
        window.POS.App.collapseSidebar();
      }

      this.cleanup();
      this.isFirstLoad = true;
      this.knownReadyIds = new Set();

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          this.syncChannel = new BroadcastChannel('zenpos_kitchen_sync');
          this.syncChannel.onmessage = () => {
            this.fetchOrders();
          };
        }
      } catch (e) {}

      mc.innerHTML = `
        <div class="cds-shell ${this.isStandalone ? 'cds-standalone' : ''} fade-in" id="cds-shell">
          <!-- Minimal White Header -->
          <div class="cds-topbar">
            <div class="cds-brand-wrap">
              <div class="cds-store-name" id="cds-store-name">ZenPos Restaurant</div>
              <span class="cds-divider-dot">·</span>
              <div class="cds-subtitle">Order Status</div>
            </div>

            <div class="cds-controls-wrap">
              <div class="cds-clock" id="cds-clock">--:--</div>
              <button type="button" class="cds-ctrl-btn" id="cds-btn-sound" title="Toggle Ready Chime">
                ${this.soundEnabled ? 'Sound On' : 'Muted'}
              </button>
              ${!this.isStandalone ? `
                <button type="button" class="cds-ctrl-btn" id="cds-btn-popout" title="Open Dedicated Screen">
                  Open TV Screen
                </button>
              ` : ''}
              <button type="button" class="cds-ctrl-btn" id="cds-btn-fullscreen" title="Toggle Fullscreen">
                Fullscreen
              </button>
            </div>
          </div>

          <!-- Minimal Two-Column Board -->
          <div class="cds-board">
            <!-- Left: Preparing -->
            <div class="cds-col cds-col-preparing">
              <div class="cds-col-header">
                <div class="cds-col-title">Preparing</div>
                <span class="cds-col-count" id="cds-cnt-preparing">0</span>
              </div>
              <div class="cds-token-grid" id="cds-grid-preparing"></div>
            </div>

            <!-- Right: Ready to Collect -->
            <div class="cds-col cds-col-ready">
              <div class="cds-col-header">
                <div class="cds-col-title">Ready to Collect</div>
                <span class="cds-col-count" id="cds-cnt-ready">0</span>
              </div>
              <div class="cds-token-grid cds-ready-grid" id="cds-grid-ready"></div>
            </div>
          </div>

          <!-- Minimal Queue Bar -->
          <div class="cds-queue-bar" id="cds-queue-bar" style="display:none;">
            <span class="cds-queue-label">In Queue:</span>
            <div class="cds-queue-tokens" id="cds-queue-tokens"></div>
          </div>
        </div>
      `;

      this.bindEvents();
      this.updateClock();
      await this.fetchOrders();

      this.clockTimer = setInterval(() => {
        if (this.isStandalone || (POS.Router && POS.Router.current === '/customer-display')) {
          this.updateClock();
        } else {
          this.cleanup();
        }
      }, 1000);

      this.pollTimer = setInterval(() => {
        if (this.isStandalone || (POS.Router && POS.Router.current === '/customer-display')) {
          this.fetchOrders();
        } else {
          this.cleanup();
        }
      }, 2500);
    },

    cleanup() {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
      if (this.clockTimer) {
        clearInterval(this.clockTimer);
        this.clockTimer = null;
      }
      if (this.syncChannel) {
        try { this.syncChannel.close(); } catch (e) {}
        this.syncChannel = null;
      }
    },

    bindEvents() {
      const soundBtn = document.getElementById('cds-btn-sound');
      if (soundBtn) {
        soundBtn.onclick = () => {
          this.soundEnabled = !this.soundEnabled;
          localStorage.setItem('cds_sound', this.soundEnabled ? '1' : '0');
          soundBtn.textContent = this.soundEnabled ? 'Sound On' : 'Muted';
          if (this.soundEnabled) this.playReadyChime();
        };
      }

      const popoutBtn = document.getElementById('cds-btn-popout');
      if (popoutBtn) {
        popoutBtn.onclick = () => {
          window.open('/customer-display.html', '_blank', 'noopener');
        };
      }

      const fsBtn = document.getElementById('cds-btn-fullscreen');
      if (fsBtn) {
        fsBtn.onclick = () => {
          const el = document.getElementById('cds-shell') || document.documentElement;
          if (!document.fullscreenElement) {
            el.requestFullscreen?.().catch(() => {});
          } else {
            document.exitFullscreen?.().catch(() => {});
          }
        };
      }
    },

    updateClock() {
      const el = document.getElementById('cds-clock');
      if (!el) return;
      try {
        el.textContent = new Date().toLocaleTimeString('en-US', {
          timeZone: 'Asia/Dhaka',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        });
      } catch (e) {
        el.textContent = new Date().toLocaleTimeString();
      }
    },

    playReadyChime() {
      if (!this.soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.12);
          gain.gain.setValueAtTime(0.001, now + idx * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.12 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.35);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 0.36);
        });
      } catch (e) {}
    },

    esc(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    async fetchOrders() {
      try {
        const res = await fetch(`/api/customer-display/orders?_t=${Date.now()}`);
        if (!res.ok) return;
        const payload = await res.json();

        const readyList = Array.isArray(payload.ready) ? payload.ready : [];
        if (!this.isFirstLoad) {
          const newlyReady = readyList.some(o => !this.knownReadyIds.has(o.id));
          if (newlyReady) {
            this.playReadyChime();
          }
        }
        this.knownReadyIds = new Set(readyList.map(o => o.id));
        this.isFirstLoad = false;

        this.data = {
          storeName: payload.storeName || 'ZenPos Restaurant',
          pending: Array.isArray(payload.pending) ? payload.pending : [],
          preparing: Array.isArray(payload.preparing) ? payload.preparing : [],
          ready: readyList
        };

        this.renderBoard();
      } catch (err) {
        console.warn('Customer display fetch error:', err);
      }
    },

    renderBoard() {
      const storeEl = document.getElementById('cds-store-name');
      if (storeEl) storeEl.textContent = this.data.storeName;

      const prepCountEl = document.getElementById('cds-cnt-preparing');
      const readyCountEl = document.getElementById('cds-cnt-ready');
      if (prepCountEl) prepCountEl.textContent = String(this.data.preparing.length);
      if (readyCountEl) readyCountEl.textContent = String(this.data.ready.length);

      const prepGrid = document.getElementById('cds-grid-preparing');
      const readyGrid = document.getElementById('cds-grid-ready');

      if (prepGrid) {
        if (this.data.preparing.length === 0) {
          prepGrid.innerHTML = `
            <div class="cds-empty-col">
              <div>No orders preparing</div>
            </div>
          `;
        } else {
          prepGrid.innerHTML = this.data.preparing.map(o => {
            const loc = (o.orderType || '').toLowerCase().includes('take')
              ? 'Take Away'
              : `${this.esc(o.tableName || 'Table 01')}`;
            return `
              <div class="cds-token-card cds-token-preparing">
                <div class="cds-token-number">#${String(o.tokenNo || 1).padStart(2, '0')}</div>
                <div class="cds-token-meta">${loc}</div>
              </div>
            `;
          }).join('');
        }
      }

      if (readyGrid) {
        if (this.data.ready.length === 0) {
          readyGrid.innerHTML = `
            <div class="cds-empty-col">
              <div>No orders ready yet</div>
            </div>
          `;
        } else {
          readyGrid.innerHTML = this.data.ready.map(o => {
            const loc = (o.orderType || '').toLowerCase().includes('take')
              ? 'Take Away'
              : `${this.esc(o.tableName || 'Table 01')}`;
            return `
              <div class="cds-token-card cds-token-ready">
                <div class="cds-token-number">#${String(o.tokenNo || 1).padStart(2, '0')}</div>
                <div class="cds-token-meta">${loc}</div>
              </div>
            `;
          }).join('');
        }
      }

      const queueBar = document.getElementById('cds-queue-bar');
      const queueTokens = document.getElementById('cds-queue-tokens');
      if (queueBar && queueTokens) {
        if (this.data.pending.length > 0) {
          queueBar.style.display = 'flex';
          queueTokens.innerHTML = this.data.pending.map(o =>
            `<span class="cds-queue-chip">#${String(o.tokenNo || 1).padStart(2, '0')}</span>`
          ).join('');
        } else {
          queueBar.style.display = 'none';
        }
      }
    }
  };

  window.POS = window.POS || {};
  window.POS.CustomerDisplay = CustomerDisplay;
})();
