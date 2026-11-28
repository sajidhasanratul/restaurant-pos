(function () {
  'use strict';

  const ActivityLog = {
    currentPage: 1,
    perPage: 100,
    filters: {
      search: '',
      category: 'all',
      from: '',
      to: ''
    },

    async render() {
      const mc = document.getElementById('main-content');
      const H = POS.Helpers;
      if (!mc) return;

      this.currentPage = 1;
      this.perPage = 100;
      this.filters = {
        search: '',
        category: 'all',
        from: '',
        to: ''
      };

      mc.innerHTML = `
        <div class="page-header fade-in">
          <div>
            <h2 class="page-title" style="display:flex; align-items:center; gap:10px;">
              <span>📜</span> System Activity Log
            </h2>
            <p class="page-subtitle">Complete audit trail of logins, logouts, placed &amp; edited orders, kitchen actions, and system updates (100 activities per page).</p>
          </div>
          <div class="page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="btn-act-refresh" style="font-weight:700;">🔄 Refresh</button>
          </div>
        </div>

        <!-- KPI Stats -->
        <div class="stats-grid fade-in mb-2" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap:14px; margin-bottom:16px;">
          <div class="stat-card" style="padding:16px; border-left:4px solid #6366F1;">
            <div class="stat-icon" style="background:#EEF2FF; color:#4F46E5;">📊</div>
            <div class="stat-info">
              <div class="stat-label">Total Logged</div>
              <div class="stat-value" id="act-stat-total">0</div>
            </div>
          </div>
          <div class="stat-card" style="padding:16px; border-left:4px solid #10B981;">
            <div class="stat-icon" style="background:#ECFDF5; color:#059669;">📅</div>
            <div class="stat-info">
              <div class="stat-label">Today's Activities</div>
              <div class="stat-value" id="act-stat-today" style="color:#059669;">0</div>
            </div>
          </div>
          <div class="stat-card" style="padding:16px; border-left:4px solid #3B82F6;">
            <div class="stat-icon" style="background:#EFF6FF; color:#2563EB;">🔐</div>
            <div class="stat-info">
              <div class="stat-label">Logins Today</div>
              <div class="stat-value" id="act-stat-logins" style="color:#2563EB;">0</div>
            </div>
          </div>
          <div class="stat-card" style="padding:16px; border-left:4px solid #E05A2B;">
            <div class="stat-icon" style="background:#FFF3ED; color:#E05A2B;">🧾</div>
            <div class="stat-info">
              <div class="stat-label">Order Events Today</div>
              <div class="stat-value" id="act-stat-orders" style="color:#E05A2B;">0</div>
            </div>
          </div>
        </div>

        <!-- Filter Bar -->
        <div class="filter-bar fade-in" style="background:#fff; border:1px solid #EAE4D9; border-radius:12px; padding:14px 16px; margin-bottom:16px; display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; flex:1; min-width:0;">
              <input type="text" class="form-input" id="act-search" placeholder="Search user, action, invoice, token, details..." style="flex:1; min-width:180px; max-width:340px; height:38px;">
              <select class="form-select" id="act-category" style="width:180px; height:38px;">
                <option value="all">All Categories</option>
                <option value="auth">Auth (Login / Logout)</option>
                <option value="orders">Orders (Place / Edit / Delete)</option>
                <option value="kitchen">Kitchen Display</option>
                <option value="cash_drawer">Cash Drawer</option>
                <option value="products">Menu &amp; Products</option>
                <option value="categories">Categories</option>
                <option value="tables">Tables</option>
                <option value="customers">Customers</option>
                <option value="expenses">Expenses</option>
                <option value="ingredient_costs">Ingredient Costs</option>
                <option value="supplier_payments">Suppliers</option>
                <option value="expired_wastes">Expired &amp; Waste</option>
                <option value="damaged_products">Damaged Products</option>
                <option value="users">Users &amp; Permissions</option>
                <option value="settings">Settings</option>
              </select>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:5px;">
                <span style="font-size:12px; font-weight:700; color:#64748B;">From:</span>
                <input type="date" class="form-input" id="act-from" style="height:36px; width:135px;">
              </div>
              <div style="display:flex; align-items:center; gap:5px;">
                <span style="font-size:12px; font-weight:700; color:#64748B;">To:</span>
                <input type="date" class="form-input" id="act-to" style="height:36px; width:135px;">
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-act-today" style="height:36px; font-weight:700;">Today</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-act-clear" style="height:36px; font-weight:700;">All Time</button>
            </div>
          </div>
        </div>

        <!-- Activity Table / Mobile Cards -->
        <div class="card fade-in">
          <div class="card-body" style="padding:0;">
            <div class="table-wrapper">
              <table class="data-table" id="activity-log-table">
                <thead>
                  <tr>
                    <th style="width:165px;">Date &amp; Time</th>
                    <th style="width:150px;">User</th>
                    <th style="width:165px;">Action</th>
                    <th style="width:120px;">Category</th>
                    <th>Activity Details</th>
                  </tr>
                </thead>
                <tbody id="act-tbody">
                  <tr><td colspan="5" class="text-center text-muted" style="padding:30px;">Loading activities...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Pagination (100 per page) -->
        <div class="pagination-bar fade-in" id="act-pagination" style="margin-top:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#fff; padding:12px 16px; border-radius:12px; border:1px solid #EAE4D9;"></div>
      `;

      this.bindEvents();
      await this.loadLogs();
    },

    bindEvents() {
      const H = POS.Helpers;
      const searchEl = document.getElementById('act-search');
      const catEl = document.getElementById('act-category');
      const fromEl = document.getElementById('act-from');
      const toEl = document.getElementById('act-to');

      if (searchEl) {
        searchEl.oninput = H.debounce(async (e) => {
          this.filters.search = e.target.value.trim();
          this.currentPage = 1;
          await this.loadLogs();
        }, 220);
      }

      if (catEl) {
        catEl.onchange = async () => {
          this.filters.category = catEl.value;
          this.currentPage = 1;
          await this.loadLogs();
        };
      }

      const applyDates = async () => {
        this.filters.from = fromEl ? fromEl.value : '';
        this.filters.to = toEl ? toEl.value : '';
        this.currentPage = 1;
        await this.loadLogs();
      };

      if (fromEl) fromEl.onchange = applyDates;
      if (toEl) toEl.onchange = applyDates;

      const btnToday = document.getElementById('btn-act-today');
      if (btnToday) {
        btnToday.onclick = async () => {
          const t = H.today();
          if (fromEl) fromEl.value = t;
          if (toEl) toEl.value = t;
          this.filters.from = t;
          this.filters.to = t;
          this.currentPage = 1;
          await this.loadLogs();
        };
      }

      const btnClear = document.getElementById('btn-act-clear');
      if (btnClear) {
        btnClear.onclick = async () => {
          if (searchEl) searchEl.value = '';
          if (catEl) catEl.value = 'all';
          if (fromEl) fromEl.value = '';
          if (toEl) toEl.value = '';
          this.filters = { search: '', category: 'all', from: '', to: '' };
          this.currentPage = 1;
          await this.loadLogs();
        };
      }

      const btnRefresh = document.getElementById('btn-act-refresh');
      if (btnRefresh) {
        btnRefresh.onclick = () => this.loadLogs();
      }
    },

    getActionBadgeStyle(action) {
      const a = String(action || '').toUpperCase();
      if (a === 'LOGIN') return 'background:#DCFCE7; color:#15803D; border:1px solid #86EFAC;';
      if (a === 'LOGOUT') return 'background:#F1F5F9; color:#475569; border:1px solid #CBD5E1;';
      if (a === 'PLACE_ORDER') return 'background:#ECFDF5; color:#047857; border:1px solid #6EE7B7;';
      if (a === 'EDIT_ORDER') return 'background:#FEF3C7; color:#B45309; border:1px solid #FDE68A;';
      if (a.includes('DELETE') || a.includes('WITHDRAW')) return 'background:#FEE2E2; color:#B91C1C; border:1px solid #FECACA;';
      if (a.includes('KITCHEN')) return 'background:#E0F2FE; color:#0369A1; border:1px solid #BAE6FD;';
      if (a.includes('USER') || a.includes('PASSWORD')) return 'background:#EDE9FE; color:#6D28D9; border:1px solid #DDD6FE;';
      return 'background:#F8FAFC; color:#334155; border:1px solid #E2E8F0;';
    },

    async loadLogs() {
      const H = POS.Helpers;
      const tbody = document.getElementById('act-tbody');
      const pagEl = document.getElementById('act-pagination');
      if (!tbody) return;

      const qs = new URLSearchParams({
        page: String(this.currentPage),
        limit: String(this.perPage)
      });
      if (this.filters.search) qs.set('search', this.filters.search);
      if (this.filters.category && this.filters.category !== 'all') qs.set('category', this.filters.category);
      if (this.filters.from) qs.set('from', this.filters.from);
      if (this.filters.to) qs.set('to', this.filters.to);

      try {
        const res = await fetch(`/api/activity-logs?${qs.toString()}&_t=${Date.now()}`, {
          headers: POS.Store.getHeaders()
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        const logs = Array.isArray(data.logs) ? data.logs : [];
        const total = Number(data.total) || 0;
        const totalPages = Math.max(1, Number(data.totalPages) || 1);
        const stats = data.stats || {};

        const setTxt = (id, val) => {
          const el = document.getElementById(id);
          if (el) el.textContent = String(val);
        };
        setTxt('act-stat-total', stats.totalAll || 0);
        setTxt('act-stat-today', stats.todayTotal || 0);
        setTxt('act-stat-logins', stats.todayLogins || 0);
        setTxt('act-stat-orders', stats.todayOrders || 0);

        if (logs.length === 0) {
          tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:36px;">No activities found matching your filters.</td></tr>`;
          if (pagEl) pagEl.innerHTML = `<div style="font-size:12px; color:#64748B; font-weight:600;">0 activities • 100 per page</div>`;
          return;
        }

        tbody.innerHTML = logs.map(log => {
          const badgeStyle = this.getActionBadgeStyle(log.action);
          const roleTag = log.userRole ? `<span style="font-size:10px; font-weight:700; text-transform:uppercase; color:#64748B;">${H.esc(log.userRole)}</span>` : '';
          return `
            <tr>
              <td data-label="Date & Time" style="white-space:nowrap; font-size:12.5px; color:#475569; font-weight:600;">
                ${H.formatDateTime(log.createdAt)}
              </td>
              <td data-label="User">
                <div style="font-weight:700; color:#0F172A;">${H.esc(log.userName || 'System')}</div>
                ${roleTag}
              </td>
              <td data-label="Action">
                <span class="badge" style="${badgeStyle} font-size:11px; font-weight:800; padding:3px 9px; border-radius:12px;">
                  ${H.esc(log.action)}
                </span>
              </td>
              <td data-label="Category">
                <span style="font-size:12px; font-weight:700; color:#475569; background:#F1F5F9; padding:3px 8px; border-radius:6px;">
                  ${H.esc(log.category || 'general')}
                </span>
              </td>
              <td data-label="Details" style="color:#1E293B; font-size:13px; line-height:1.4; word-break:break-word;">
                ${H.esc(log.details || '')}
              </td>
            </tr>
          `;
        }).join('');

        if (pagEl) {
          const startIdx = (this.currentPage - 1) * this.perPage + 1;
          const endIdx = Math.min(startIdx + logs.length - 1, total);
          pagEl.innerHTML = `
            <div style="font-size:12.5px; color:#475569; font-weight:700;">
              Showing ${startIdx} – ${endIdx} of ${total} activities <span style="color:#64748B; font-weight:600;">(100 per page)</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-act-prev" ${this.currentPage <= 1 ? 'disabled' : ''}>◀ Prev</button>
              <span style="font-size:13px; font-weight:800; color:#1E293B;">Page ${this.currentPage} of ${totalPages}</span>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-act-next" ${this.currentPage >= totalPages ? 'disabled' : ''}>Next ▶</button>
            </div>
          `;

          const prevBtn = document.getElementById('btn-act-prev');
          const nextBtn = document.getElementById('btn-act-next');
          if (prevBtn) {
            prevBtn.onclick = async () => {
              if (this.currentPage > 1) {
                this.currentPage--;
                await this.loadLogs();
              }
            };
          }
          if (nextBtn) {
            nextBtn.onclick = async () => {
              if (this.currentPage < totalPages) {
                this.currentPage++;
                await this.loadLogs();
              }
            };
          }
        }
      } catch (err) {
        console.error('Activity log load error:', err);
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger" style="padding:30px;">Failed to load activity logs: ${H.esc(err.message)}</td></tr>`;
      }
    }
  };

  window.POS = window.POS || {};
  window.POS.ActivityLog = ActivityLog;
})();
