(function () {
  'use strict';

  const KitchenDisplay = {
    orders: [],
    counts: { pending: 0, preparing: 0, ready: 0, delivered: 0 },
    filterStatus: 'active', // 'active' | 'pending' | 'preparing' | 'ready' | 'delivered'
    soundEnabled: localStorage.getItem('kds_sound') !== '0',
    pollTimer: null,
    tickTimer: null,
    lastFetchAtMs: Date.now(),
    knownOrderIds: new Set(),
    isFirstLoad: true,
    syncChannel: null,
    isFullscreen: false,

    async render() {
      const mc = document.getElementById('main-content');
      if (!mc) return;

      // Collapse sidebar for maximum kitchen screen space
      if (window.POS && window.POS.App && typeof window.POS.App.collapseSidebar === 'function') {
        window.POS.App.collapseSidebar();
      }

      this.cleanup();
      this.isFirstLoad = true;
      this.knownOrderIds = new Set();

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          this.syncChannel = new BroadcastChannel('zenpos_kitchen_sync');
          this.syncChannel.onmessage = () => {
            this.fetchOrders(true);
          };
        }
      } catch (e) {}

      mc.innerHTML = `
        <div class="kds-shell fade-in" id="kds-shell">
          <!-- Top Legend & Control Strip -->
          <div class="kds-topbar">
            <div class="kds-legend-group">
              <button type="button" class="kds-legend-pill ${this.filterStatus === 'active' ? 'active' : ''}" data-filter="active">
                <span class="kds-dot" style="background:#334155;"></span>
                <span>All Active (<strong id="kds-cnt-active">0</strong>)</span>
              </button>
              <button type="button" class="kds-legend-pill ${this.filterStatus === 'pending' ? 'active' : ''}" data-filter="pending">
                <span class="kds-dot" style="background:#D32F2F;"></span>
                <span>Pending — tap Accept to start (<strong id="kds-cnt-pending">0</strong>)</span>
              </button>
              <button type="button" class="kds-legend-pill ${this.filterStatus === 'preparing' ? 'active' : ''}" data-filter="preparing">
                <span class="kds-dot" style="background:#15803D;"></span>
                <span>Preparing — select items &amp; tap Ready (<strong id="kds-cnt-preparing">0</strong>)</span>
              </button>
              <button type="button" class="kds-legend-pill ${this.filterStatus === 'ready' ? 'active' : ''}" data-filter="ready">
                <span class="kds-dot" style="background:#0284C7;"></span>
                <span>Ready — tap Delivered (<strong id="kds-cnt-ready">0</strong>)</span>
              </button>
            </div>

            <div class="kds-actions-group">
              <button type="button" class="kds-pill-btn kds-more-pill ${this.filterStatus === 'delivered' ? 'active' : ''}" id="kds-btn-delivered-tab" title="View today's delivered orders">
                Delivered Today (<span id="kds-cnt-delivered">0</span>) →
              </button>
              <button type="button" class="kds-pill-btn" id="kds-btn-sound" title="Toggle new order chime">
                ${this.soundEnabled ? '🔔 Sound On' : '🔇 Muted'}
              </button>
              <button type="button" class="kds-pill-btn" id="kds-btn-customer-screen" title="Open Customer Display in new window">
                📺 Customer Display
              </button>
              <button type="button" class="kds-pill-btn" id="kds-btn-fullscreen" title="Toggle Fullscreen">
                ⛶ Fullscreen
              </button>
            </div>
          </div>

          <!-- Orders Ticket Board -->
          <div class="kds-board" id="kds-board">
            <div class="kds-empty-state">
              <div class="spinner"></div>
              <p style="margin-top:12px; font-weight:600; color:#64748B;">Loading Kitchen Orders...</p>
            </div>
          </div>
        </div>
      `;

      this.bindToolbarEvents();
      await this.fetchOrders(false);

      // Real-time polling every 3s
      this.pollTimer = setInterval(() => {
        if (POS.Router && POS.Router.current === '/kitchen-display') {
          this.fetchOrders(true);
        } else {
          this.cleanup();
        }
      }, 3000);

      // Smooth 1s elapsed timer updates without full re-render
      this.tickTimer = setInterval(() => {
        if (POS.Router && POS.Router.current === '/kitchen-display') {
          this.updateTimersOnly();
        } else {
          this.cleanup();
        }
      }, 1000);
    },

    cleanup() {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
      if (this.tickTimer) {
        clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
      if (this.syncChannel) {
        try { this.syncChannel.close(); } catch (e) {}
        this.syncChannel = null;
      }
    },

    broadcastUpdate() {
      try {
        if (this.syncChannel) {
          this.syncChannel.postMessage({ type: 'kitchen_update', ts: Date.now() });
        } else if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel('zenpos_kitchen_sync');
          ch.postMessage({ type: 'kitchen_update', ts: Date.now() });
          ch.close();
        }
      } catch (e) {}
    },

    playChime() {
      if (!this.soundEnabled) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        const playTone = (freq, start, dur) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + start);
          gain.gain.setValueAtTime(0.001, now + start);
          gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + start);
          osc.stop(now + start + dur);
        };

        playTone(660, 0, 0.16);
        playTone(880, 0.14, 0.24);
      } catch (e) {}
    },

    bindToolbarEvents() {
      const shell = document.getElementById('kds-shell');
      if (!shell) return;

      shell.querySelectorAll('.kds-legend-pill').forEach(btn => {
        btn.onclick = () => {
          this.filterStatus = btn.dataset.filter;
          this.updateFilterUI();
          this.renderBoard();
        };
      });

      const delTab = document.getElementById('kds-btn-delivered-tab');
      if (delTab) {
        delTab.onclick = async () => {
          this.filterStatus = this.filterStatus === 'delivered' ? 'active' : 'delivered';
          this.updateFilterUI();
          await this.fetchOrders(true);
        };
      }

      const soundBtn = document.getElementById('kds-btn-sound');
      if (soundBtn) {
        soundBtn.onclick = () => {
          this.soundEnabled = !this.soundEnabled;
          localStorage.setItem('kds_sound', this.soundEnabled ? '1' : '0');
          soundBtn.textContent = this.soundEnabled ? '🔔 Sound On' : '🔇 Muted';
          if (this.soundEnabled) this.playChime();
        };
      }

      const custBtn = document.getElementById('kds-btn-customer-screen');
      if (custBtn) {
        custBtn.onclick = () => {
          window.open('/customer-display.html', '_blank', 'noopener');
        };
      }

      const fsBtn = document.getElementById('kds-btn-fullscreen');
      if (fsBtn) {
        fsBtn.onclick = () => {
          const el = document.getElementById('kds-shell') || document.documentElement;
          if (!document.fullscreenElement) {
            el.requestFullscreen?.().catch(() => {});
          } else {
            document.exitFullscreen?.().catch(() => {});
          }
        };
      }
    },

    updateFilterUI() {
      const shell = document.getElementById('kds-shell');
      if (!shell) return;
      shell.querySelectorAll('.kds-legend-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === this.filterStatus);
      });
      const delTab = document.getElementById('kds-btn-delivered-tab');
      if (delTab) {
        delTab.classList.toggle('active', this.filterStatus === 'delivered');
      }
    },

    async fetchOrders(silent = false) {
      try {
        const includeDelivered = this.filterStatus === 'delivered';
        const res = await fetch(`/api/kitchen/orders?includeDelivered=${includeDelivered ? 'true' : 'false'}&_t=${Date.now()}`, {
          headers: POS.Store.getHeaders()
        });
        if (!res.ok) return;
        const data = await res.json();

        const incomingOrders = Array.isArray(data.orders) ? data.orders : [];
        this.counts = data.counts || { pending: 0, preparing: 0, ready: 0, delivered: 0 };
        this.lastFetchAtMs = Date.now();

        // Detect brand-new pending orders to trigger audio alert
        if (!this.isFirstLoad) {
          const hasNewPending = incomingOrders.some(
            o => o.kitchenStatus === 'pending' && !this.knownOrderIds.has(o.id)
          );
          if (hasNewPending) {
            this.playChime();
          }
        }
        incomingOrders.forEach(o => this.knownOrderIds.add(o.id));
        this.isFirstLoad = false;

        this.orders = incomingOrders;
        this.updateCountsUI();
        this.renderBoard();
      } catch (err) {
        if (!silent) {
          console.error('Kitchen orders fetch error:', err);
        }
      }
    },

    updateCountsUI() {
      const c = this.counts;
      const activeTotal = (c.pending || 0) + (c.preparing || 0) + (c.ready || 0);
      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
      };
      setTxt('kds-cnt-active', activeTotal);
      setTxt('kds-cnt-pending', c.pending || 0);
      setTxt('kds-cnt-preparing', c.preparing || 0);
      setTxt('kds-cnt-ready', c.ready || 0);
      setTxt('kds-cnt-delivered', c.delivered || 0);
    },

    formatElapsed(seconds, status) {
      const s = Math.max(0, Math.floor(seconds));
      if (status === 'pending' && s < 45) return 'now';
      const mins = Math.floor(s / 60);
      const secs = s % 60;
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    },

    getUrgencyLabel(order, elapsedSec) {
      const st = order.kitchenStatus;
      if (st === 'pending') return 'PENDING';
      if (st === 'ready') return 'READY';
      if (st === 'delivered') return 'DELIVERED';
      const mins = elapsedSec / 60;
      if (mins >= 15) return 'LATE';
      if (mins >= 10) return 'HURRY';
      return 'PREPARING';
    },

    getCurrentElapsedSeconds(order) {
      const deltaSinceFetch = Math.floor((Date.now() - this.lastFetchAtMs) / 1000);
      const base = Number(order.elapsedSeconds) || 0;
      return Math.max(0, base + deltaSinceFetch);
    },

    updateTimersOnly() {
      const board = document.getElementById('kds-board');
      if (!board) return;
      board.querySelectorAll('.kds-card[data-order-id]').forEach(card => {
        const oid = card.dataset.orderId;
        const order = this.orders.find(o => o.id === oid);
        if (!order || order.kitchenStatus === 'delivered') return;

        const sec = this.getCurrentElapsedSeconds(order);
        const timeEl = card.querySelector('.kds-time-val');
        const subEl = card.querySelector('.kds-status-tag');
        if (timeEl) timeEl.textContent = this.formatElapsed(sec, order.kitchenStatus);
        if (subEl) subEl.textContent = this.getUrgencyLabel(order, sec);
      });
    },

    renderBoard() {
      const board = document.getElementById('kds-board');
      if (!board) return;

      let list = this.orders.slice();
      if (this.filterStatus === 'active') {
        list = list.filter(o => o.kitchenStatus !== 'delivered');
      } else {
        list = list.filter(o => o.kitchenStatus === this.filterStatus);
      }

      if (list.length === 0) {
        const emptyMsgs = {
          active: { icon: '🍳', title: 'No Active Kitchen Orders', desc: 'New orders placed from POS will appear here automatically.' },
          pending: { icon: '📥', title: 'No Pending Orders', desc: 'All incoming orders have been accepted by the kitchen.' },
          preparing: { icon: '🔥', title: 'Nothing Currently Preparing', desc: 'Accept a pending order to start cooking.' },
          ready: { icon: '✅', title: 'No Orders Waiting for Pickup', desc: 'Orders marked Ready will appear here until delivered.' },
          delivered: { icon: '📦', title: 'No Delivered Orders Today', desc: 'Orders confirmed as delivered today will show here.' }
        };
        const m = emptyMsgs[this.filterStatus] || emptyMsgs.active;
        board.innerHTML = `
          <div class="kds-empty-state">
            <div style="font-size:48px; margin-bottom:10px;">${m.icon}</div>
            <h3 style="font-size:18px; font-weight:800; color:#1E293B; margin-bottom:4px;">${m.title}</h3>
            <p style="font-size:13px; color:#64748B;">${m.desc}</p>
          </div>
        `;
        return;
      }

      if (this.filterStatus === 'active') {
        const pendingOrders = list.filter(o => o.kitchenStatus === 'pending');
        const preparingOrders = list.filter(o => o.kitchenStatus === 'preparing');
        const readyOrders = list.filter(o => o.kitchenStatus === 'ready');

        let html = '';
        if (pendingOrders.length > 0) {
          html += `<div class="kds-grid">${pendingOrders.map(o => this.renderCard(o)).join('')}</div>`;
        }
        if (preparingOrders.length > 0) {
          html += `<div class="kds-grid">${preparingOrders.map(o => this.renderCard(o)).join('')}</div>`;
        }
        if (readyOrders.length > 0) {
          html += `
            <div class="kds-section-divider">
              <span>✅ Ready for Pickup / Delivery (${readyOrders.length})</span>
            </div>
            <div class="kds-grid">${readyOrders.map(o => this.renderCard(o)).join('')}</div>
          `;
        }
        board.innerHTML = html;
      } else {
        board.innerHTML = `<div class="kds-grid">${list.map(o => this.renderCard(o)).join('')}</div>`;
      }

      this.bindCardEvents(board);
    },

    renderCard(order) {
      const H = POS.Helpers;
      const st = order.kitchenStatus || 'pending';
      const sec = this.getCurrentElapsedSeconds(order);
      const timeText = this.formatElapsed(sec, st);
      const urgencyText = this.getUrgencyLabel(order, sec);
      const isFresh = st === 'pending' && sec < 30;

      const orderTypeLabel = (order.orderType || 'Dine In').toLowerCase().includes('take')
        ? 'Takeaway'
        : `${H.esc(order.tableName || 'Table 01')} • Dine-in`;

      const items = Array.isArray(order.items) ? order.items : [];
      const doneCount = items.filter(i => i.kitchenDone).length;
      const totalCount = items.length;

      let statusClass = 'kds-card-pending';
      if (st === 'preparing') statusClass = 'kds-card-preparing';
      else if (st === 'ready') statusClass = 'kds-card-ready';
      else if (st === 'delivered') statusClass = 'kds-card-delivered';

      const itemsHtml = items.map(item => {
        const checked = Boolean(item.kitchenDone) || st === 'ready' || st === 'delivered';
        const clickable = st === 'preparing';
        const subNote = item.notes || item.variationName || '';

        return `
          <div class="kds-item-row ${checked ? 'checked' : ''} ${clickable ? 'clickable' : ''}" data-item-id="${H.esc(item.id)}" data-order-id="${H.esc(order.id)}">
            <div class="kds-item-left">
              <span class="kds-item-circle">${checked ? '✓' : ''}</span>
              <div class="kds-item-text-wrap">
                <div class="kds-item-name">${H.esc(item.productName)}</div>
                ${subNote ? `<div class="kds-item-note">${H.esc(subNote)}</div>` : ''}
              </div>
            </div>
            <div class="kds-item-qty">×${item.qty}</div>
          </div>
        `;
      }).join('');

      let footerHtml = '';
      if (st === 'pending') {
        footerHtml = `
          <button type="button" class="kds-action-btn kds-btn-accept" data-order-id="${H.esc(order.id)}">
            Accept ✓
          </button>
        `;
      } else if (st === 'preparing') {
        const progressTag = totalCount > 0 && doneCount > 0 && doneCount < totalCount
          ? ` (${doneCount}/${totalCount})`
          : '';
        footerHtml = `
          <button type="button" class="kds-action-btn kds-btn-ready" data-order-id="${H.esc(order.id)}">
            Ready ✓${progressTag}
          </button>
        `;
      } else if (st === 'ready') {
        footerHtml = `
          <button type="button" class="kds-action-btn kds-btn-delivered" data-order-id="${H.esc(order.id)}">
            Delivered ✓
          </button>
        `;
      } else {
        footerHtml = `
          <div class="kds-delivered-badge">
            ✓ Delivered${order.kitchenDeliveredAt ? ' • ' + H.formatTime(order.kitchenDeliveredAt) : ''}
          </div>
        `;
      }

      return `
        <div class="kds-card ${statusClass} ${isFresh ? 'kds-fresh-ring' : ''}" data-order-id="${H.esc(order.id)}">
          <div class="kds-card-header">
            <div class="kds-header-left">
              <div class="kds-token-num">#${String(order.tokenNo || 1).padStart(2, '0')}</div>
              <div class="kds-order-meta">${orderTypeLabel}</div>
            </div>
            <div class="kds-header-right">
              <div class="kds-time-val">${timeText}</div>
              <div class="kds-status-tag">${urgencyText}</div>
            </div>
          </div>

          <div class="kds-card-body">
            ${itemsHtml || '<div class="kds-item-row"><span style="color:#94A3B8;">No items</span></div>'}
          </div>

          <div class="kds-card-footer">
            ${footerHtml}
          </div>
        </div>
      `;
    },

    bindCardEvents(board) {
      // Toggle individual item in preparing order
      board.querySelectorAll('.kds-item-row.clickable').forEach(row => {
        row.onclick = async () => {
          const itemId = row.dataset.itemId;
          const orderId = row.dataset.orderId;
          const order = this.orders.find(o => o.id === orderId);
          if (!order) return;
          const item = (order.items || []).find(i => i.id === itemId);
          if (!item) return;

          const nextState = !item.kitchenDone;
          item.kitchenDone = nextState;
          this.renderBoard();

          try {
            const res = await fetch(`/api/kitchen/items/${encodeURIComponent(itemId)}/toggle`, {
              method: 'PUT',
              headers: POS.Store.getHeaders(),
              body: JSON.stringify({ kitchenDone: nextState })
            });
            if (!res.ok) throw new Error('Failed to update item');
          } catch (err) {
            item.kitchenDone = !nextState;
            this.renderBoard();
            POS.Helpers.showToast('Could not update item status', 'error');
          }
        };
      });

      // Accept (Pending -> Preparing)
      board.querySelectorAll('.kds-btn-accept').forEach(btn => {
        btn.onclick = async () => {
          const oid = btn.dataset.orderId;
          btn.disabled = true;
          btn.textContent = 'Accepting...';
          await this.updateOrderStatus(oid, 'preparing');
        };
      });

      // Ready (Preparing -> Ready)
      board.querySelectorAll('.kds-btn-ready').forEach(btn => {
        btn.onclick = async () => {
          const oid = btn.dataset.orderId;
          const order = this.orders.find(o => o.id === oid);
          if (!order) return;

          // If items exist and none are selected yet, mark all items done automatically or allow ready
          btn.disabled = true;
          btn.textContent = 'Marking Ready...';
          await this.updateOrderStatus(oid, 'ready');
        };
      });

      // Delivered (Ready -> Confirm Modal -> Delivered)
      board.querySelectorAll('.kds-btn-delivered').forEach(btn => {
        btn.onclick = () => {
          const oid = btn.dataset.orderId;
          const order = this.orders.find(o => o.id === oid);
          if (order) this.showDeliverConfirmModal(order);
        };
      });
    },

    async updateOrderStatus(orderId, kitchenStatus) {
      const H = POS.Helpers;
      try {
        const res = await fetch(`/api/kitchen/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PUT',
          headers: POS.Store.getHeaders(),
          body: JSON.stringify({ kitchenStatus })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Failed to update kitchen status');
        }

        const labelMap = {
          preparing: `Token #${String(data.tokenNo || '').padStart(2, '0')} accepted — Preparing`,
          ready: `Token #${String(data.tokenNo || '').padStart(2, '0')} is Ready for pickup!`,
          delivered: `Token #${String(data.tokenNo || '').padStart(2, '0')} confirmed Delivered!`
        };
        H.showToast(labelMap[kitchenStatus] || 'Status updated', 'success');
        this.broadcastUpdate();
        await this.fetchOrders(true);
      } catch (err) {
        H.showToast(err.message || 'Error updating order status', 'error');
        await this.fetchOrders(true);
      }
    },

    showDeliverConfirmModal(order) {
      const H = POS.Helpers;
      const tokenStr = `#${String(order.tokenNo || 1).padStart(2, '0')}`;
      const locationStr = (order.orderType || '').toLowerCase().includes('take')
        ? 'Take Away'
        : `${H.esc(order.tableName || 'Table 01')} • Dine In`;
      const itemsList = (order.items || []).map(i =>
        `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #E2E8F0; font-size:13px;">
          <span style="font-weight:600; color:#1E293B;">✓ ${H.esc(i.productName)}</span>
          <span style="font-weight:800; color:#0F172A;">×${i.qty}</span>
        </div>`
      ).join('');

      const modalHtml = `
        <div class="modal animate" id="modal-kds-deliver-confirm" style="max-width:440px;">
          <div class="modal-header" style="background:#F0F9FF; border-bottom:1px solid #BAE6FD;">
            <h3 style="color:#0369A1; display:flex; align-items:center; gap:8px;">
              <span>🚚</span> Confirm Order Delivery
            </h3>
            <button class="modal-close" id="btn-kds-close-confirm">&times;</button>
          </div>
          <div class="modal-body" style="padding:20px 24px;">
            <div style="text-align:center; background:#F8FAFC; border:1.5px dashed #0284C7; border-radius:12px; padding:14px; margin-bottom:16px;">
              <div style="font-size:11px; font-weight:800; color:#0369A1; text-transform:uppercase; letter-spacing:0.8px;">Kitchen Token</div>
              <div style="font-size:36px; font-weight:900; color:#0284C7; line-height:1.15; margin:4px 0;">${tokenStr}</div>
              <div style="font-size:12.5px; font-weight:700; color:#475569;">${locationStr}${order.customerName ? ' • ' + H.esc(order.customerName) : ''}</div>
            </div>

            <div style="font-size:12px; font-weight:800; color:#64748B; text-transform:uppercase; margin-bottom:6px;">Ordered Items:</div>
            <div style="max-height:180px; overflow-y:auto; margin-bottom:14px;">
              ${itemsList}
            </div>

            <p style="font-size:13px; color:#334155; font-weight:600; margin:0;">
              Confirm that Token <strong>${tokenStr}</strong> has been handed over / delivered? It will be removed from the Customer Display immediately.
            </p>
          </div>
          <div class="modal-footer" style="padding:14px 24px;">
            <button type="button" class="btn btn-secondary" id="btn-kds-cancel-confirm">Cancel</button>
            <button type="button" class="btn btn-primary" id="btn-kds-do-confirm" style="background:#0284C7; border-color:#0284C7; font-weight:800;">
              Confirm Delivered ✓
            </button>
          </div>
        </div>
      `;

      H.showModal(modalHtml);

      document.getElementById('btn-kds-close-confirm').onclick = () => H.hideModal();
      document.getElementById('btn-kds-cancel-confirm').onclick = () => H.hideModal();
      document.getElementById('btn-kds-do-confirm').onclick = async () => {
        const confirmBtn = document.getElementById('btn-kds-do-confirm');
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Confirming...';
        await this.updateOrderStatus(order.id, 'delivered');
        H.hideModal();
      };
    }
  };

  window.POS = window.POS || {};
  window.POS.KitchenDisplay = KitchenDisplay;
})();
