// =====================================================
// The Life List - script.js
// Sections: 1 Settings  2 Storage  3 Date helpers  4 Small helpers
//           5 Status rules  6 Add/edit/delete (shared)  7 Bills
//           8 Documents  9 Tasks  10 Dashboard  11 Navigation  12 Start-up
// =====================================================

// ---------- 1. Settings ----------
const EXPIRY_WARNING_DAYS = 30; // documents expiring within this many days are "soon"
const BILL_WARNING_DAYS = 7;    // unpaid bills due within this many days are "due soon"

// One entry per module. The shared add/edit/delete code reads from here.
// (The LocalStorage keys are unchanged, so your saved data keeps working.)
const modules = {
  bills:     { key: 'lifelist.bills',     noun: 'bill',     labelField: 'name',  defaults: {} },
  documents: { key: 'lifelist.documents', noun: 'document', labelField: 'name',  defaults: {} },
  tasks:     { key: 'lifelist.tasks',     noun: 'task',     labelField: 'title', defaults: { completed: false } }
};
const ACTIVITY_KEY = 'lifelist.activity';

// Which icon to show for each category (icons are defined in index.html)
const BILL_ICONS = { 'Utilities': 'zap', 'Rent': 'home', 'Subscription': 'repeat', 'Insurance': 'shield', 'Loan / EMI': 'landmark', 'Other': 'tag' };
const DOC_ICONS = { 'Identity': 'idcard', 'Travel': 'plane', 'Vehicle': 'car', 'Insurance': 'shield', 'Education': 'cap', 'Other': 'file' };

// ---------- 2. Storage ----------
// Reads a list from LocalStorage. If the data is missing or broken, return an empty list.
function loadList(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

function saveList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (error) {
    showToast('Could not save. Your browser storage may be full or blocked.', 'error');
  }
}

// All saved data lives here while the page is open.
const store = {
  bills: loadList(modules.bills.key),
  documents: loadList(modules.documents.key),
  tasks: loadList(modules.tasks.key)
};
let activity = loadList(ACTIVITY_KEY);

function addActivity(text) {
  activity.unshift({ text: text, time: new Date().toISOString() });
  activity = activity.slice(0, 8); // keep only the latest 8
  saveList(ACTIVITY_KEY, activity);
}

// ---------- 3. Date helpers ----------
// Dates are stored as "YYYY-MM-DD" text. We avoid new Date("YYYY-MM-DD")
// because it can shift the day by timezone.
function pad(number) { return String(number).padStart(2, '0'); }

function todayString() {
  const now = new Date();
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}

// Whole days from one date to another (negative if the second is earlier)
function daysBetween(fromText, toText) {
  const from = fromText.split('-').map(Number);
  const to = toText.split('-').map(Number);
  const fromMs = Date.UTC(from[0], from[1] - 1, from[2]);
  const toMs = Date.UTC(to[0], to[1] - 1, to[2]);
  return Math.round((toMs - fromMs) / 86400000);
}

function daysUntil(dateText) { return daysBetween(todayString(), dateText); }

function formatDate(dateText) {
  if (!dateText) return '-';
  const p = dateText.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// "14:30" becomes "2:30 pm"
function formatTime(timeText) {
  if (!timeText) return '';
  const p = timeText.split(':').map(Number);
  const hour = p[0] % 12 || 12;
  return hour + ':' + pad(p[1]) + ' ' + (p[0] < 12 ? 'am' : 'pm');
}

function describeDays(days) {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? 'in ' + days + ' days' : Math.abs(days) + ' days ago';
}

// ---------- 4. Small helpers ----------
function el(id) { return document.getElementById(id); }

function makeId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function formatMoney(amount) {
  return '₹' + Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function plural(count, word) { return count + ' ' + word + (count === 1 ? '' : 's'); }

function capitalise(text) { return text.charAt(0).toUpperCase() + text.slice(1); }

// Stops user-typed text from being treated as HTML (important when using innerHTML)
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function sumAmounts(list) {
  let total = 0;
  for (let i = 0; i < list.length; i++) total += Number(list[i].amount) || 0;
  return total;
}

// Draws one of the icons defined at the top of index.html
function icon(name) {
  return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
}

function showToast(message, type) {
  const toast = document.createElement('div');
  toast.className = 'toast' + (type === 'error' ? ' error' : '');
  toast.innerHTML = icon(type === 'error' ? 'alert' : 'check') + '<span></span>';
  toast.querySelector('span').textContent = message;
  el('toasts').appendChild(toast);
  setTimeout(function () { toast.remove(); }, 3000);
}

function badge(status) { return '<span class="badge ' + status.key + '">' + status.label + '</span>'; }

// The friendly message shown when a list is empty (or when filters hide everything)
function emptyHtml(totalCount, title, text, iconName, openId, buttonLabel) {
  if (totalCount > 0) {
    return '<div class="empty"><div class="empty-icon">' + icon('search') + '</div>' +
      '<h2>No matches</h2><p>Try a different search or filter.</p></div>';
  }
  const button = openId ? '<button class="btn primary" data-open="' + openId + '">' + icon('plus') + buttonLabel + '</button>' : '';
  return '<div class="empty"><div class="empty-icon">' + icon(iconName) + '</div>' +
    '<h2>' + title + '</h2><p>' + text + '</p>' + button + '</div>';
}

// Edit / delete buttons (plus an optional extra button) for one row or card
function actionButtons(id, extraLabel, extraAction) {
  const extra = extraLabel ? '<button class="btn small" data-action="' + extraAction + '" data-id="' + id + '">' + extraLabel + '</button>' : '';
  return '<div class="item-actions">' + extra +
    '<button class="icon-btn" data-action="edit" data-id="' + id + '" title="Edit" aria-label="Edit">' + icon('pencil') + '</button>' +
    '<button class="icon-btn danger" data-action="delete" data-id="' + id + '" title="Delete" aria-label="Delete">' + icon('trash') + '</button></div>';
}

function findById(moduleName, id) {
  return store[moduleName].find(function (item) { return item.id === id; });
}

// Reads which pill is selected in a filter group, e.g. filterValue('billStatusFilter')
function filterValue(id) { return el(id).dataset.value; }

// Shows "Showing 2 of 5 bills" above a list
function setCount(id, shown, total, word) {
  el(id).textContent = total === 0 ? '' : (shown === total ? plural(total, word) : 'Showing ' + shown + ' of ' + plural(total, word));
}

// ---------- 5. Status rules (all based on today's date) ----------
function billStatus(bill) {
  if (bill.status === 'paid') return { key: 'paid', label: 'Paid' };
  const days = daysUntil(bill.dueDate);
  if (days < 0) return { key: 'overdue', label: 'Overdue' };
  if (days <= BILL_WARNING_DAYS) return { key: 'soon', label: 'Due soon' };
  return { key: 'pending', label: 'Pending' };
}

function docStatus(doc) {
  const days = daysUntil(doc.expiryDate);
  if (days < 0) return { key: 'expired', label: 'Expired' };
  if (days <= EXPIRY_WARNING_DAYS) return { key: 'soon', label: 'Expiring soon' };
  return { key: 'valid', label: 'Valid' };
}

function taskStatus(task) {
  if (task.completed) return { key: 'completed', label: 'Completed' };
  const today = todayString();
  if (task.date < today) return { key: 'overdue', label: 'Overdue' };
  if (task.date === today) return { key: 'today', label: 'Today' };
  return { key: 'upcoming', label: 'Upcoming' };
}

// ---------- 6. Add / edit / delete (shared by all three modules) ----------
// Opens a dialog. If an item is given, its values are copied into the form (edit mode).
function openForm(dialogId, item) {
  const dialog = el(dialogId);
  const form = dialog.querySelector('form');
  form.reset();
  form.querySelector('.form-error').textContent = '';
  if (item) {
    Object.keys(item).forEach(function (field) {
      const input = form.elements.namedItem(field);
      if (input) input.value = item[field];
    });
  }
  dialog.querySelector('.modal-title').textContent = (item ? 'Edit ' : 'Add ') + dialog.dataset.noun;
  dialog.showModal();

  // On big screens, put the cursor in the first field. (On phones this would pop up the keyboard.)
  if (window.matchMedia('(min-width: 821px)').matches) {
    const first = form.querySelector('input:not([type="hidden"])');
    if (first) first.focus();
  }
}

// Turns the form into a plain object, e.g. { name: "Rent", amount: "9000" }
function readForm(form) {
  const data = Object.fromEntries(new FormData(form));
  Object.keys(data).forEach(function (field) { data[field] = data[field].trim(); });
  return data;
}

// Connects a form to its module: validate, save, refresh the screen.
function setupForm(moduleName, formId, dialogId, validate, prepare) {
  const module = modules[moduleName];
  el(formId).addEventListener('submit', function (event) {
    event.preventDefault(); // stop the page from reloading
    const form = event.target;
    const data = readForm(form);

    const errorMessage = validate(data);
    if (errorMessage) {
      form.querySelector('.form-error').textContent = errorMessage;
      return;
    }
    if (prepare) prepare(data);

    let action = 'added';
    const existing = data.id ? findById(moduleName, data.id) : null;
    if (existing) {
      Object.assign(existing, data); // update the saved record
      action = 'updated';
    } else {
      data.id = makeId();
      Object.assign(data, module.defaults);
      store[moduleName].push(data);
    }

    saveList(module.key, store[moduleName]);
    addActivity(capitalise(action) + ' ' + module.noun + ' "' + data[module.labelField] + '"');
    el(dialogId).close();
    showToast(capitalise(module.noun) + ' ' + action + '.');
    renderAll();
  });
}

// A friendly "Are you sure?" dialog. The function you pass runs only if they press Delete.
let pendingConfirm = null;

function askConfirm(title, text, onYes) {
  el('confirmTitle').textContent = title;
  el('confirmText').textContent = text;
  pendingConfirm = onYes;
  el('confirmDialog').showModal();
}

function deleteRecord(moduleName, id) {
  const module = modules[moduleName];
  const item = findById(moduleName, id);
  if (!item) return;
  askConfirm('Delete this ' + module.noun + '?', '"' + item[module.labelField] + '" will be removed. This cannot be undone.', function () {
    store[moduleName] = store[moduleName].filter(function (x) { return x.id !== id; });
    saveList(module.key, store[moduleName]);
    addActivity('Deleted ' + module.noun + ' "' + item[module.labelField] + '"');
    showToast(capitalise(module.noun) + ' deleted.');
    renderAll();
  });
}

// Listens for clicks on Edit/Delete/etc. buttons inside a list
function onRowAction(containerId, handlers) {
  el(containerId).addEventListener('click', function (event) {
    const button = event.target.closest('button[data-action]');
    if (button && handlers[button.dataset.action]) handlers[button.dataset.action](button.dataset.id);
  });
}

// ---------- 7. Bills ----------
function validateBill(data) {
  if (!data.name) return 'Enter a bill name.';
  if (!data.amount || Number(data.amount) <= 0) return 'Enter an amount greater than 0.';
  if (!data.dueDate) return 'Choose a due date.';
  return '';
}

function toggleBillPaid(id) {
  const bill = findById('bills', id);
  bill.status = bill.status === 'paid' ? 'pending' : 'paid';
  saveList(modules.bills.key, store.bills);
  addActivity('Marked bill "' + bill.name + '" as ' + bill.status);
  showToast('Marked as ' + bill.status + '.');
  renderAll();
}

// "Monthly expenses" = every bill whose due date falls in the current month
function monthTotals() {
  const thisMonth = todayString().slice(0, 7); // "YYYY-MM"
  const bills = store.bills.filter(function (b) { return (b.dueDate || '').slice(0, 7) === thisMonth; });
  const unpaid = bills.filter(function (b) { return b.status !== 'paid'; });
  return { count: bills.length, total: sumAmounts(bills), unpaidTotal: sumAmounts(unpaid), paidTotal: sumAmounts(bills) - sumAmounts(unpaid) };
}

function renderBills() {
  const text = el('billSearch').value.trim().toLowerCase();
  const filter = filterValue('billStatusFilter');

  const rows = store.bills.filter(function (b) {
    const key = billStatus(b).key;
    const matchesText = (b.name + ' ' + b.category).toLowerCase().includes(text);
    const matchesStatus = filter === 'all' || (filter === 'unpaid' ? key !== 'paid' : key === filter);
    return matchesText && matchesStatus;
  }).sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); });

  // Three summary cards for this month
  const month = monthTotals();
  const paidShare = month.total > 0 ? Math.round(month.paidTotal / month.total * 100) : 0;
  el('billSummary').innerHTML =
    '<div class="summary-card"><span>' + icon('wallet') + 'Total due this month</span><strong>' + formatMoney(month.total) + '</strong><small>' + plural(month.count, 'bill') + '</small></div>' +
    '<div class="summary-card"><span>' + icon('check') + 'Paid</span><strong>' + formatMoney(month.paidTotal) + '</strong>' +
      '<small>' + paidShare + '% of this month</small><div class="progress"><span style="width:' + paidShare + '%"></span></div></div>' +
    '<div class="summary-card"><span>' + icon('clock') + 'Still to pay</span><strong>' + formatMoney(month.unpaidTotal) + '</strong><small>' + (100 - (month.total > 0 ? paidShare : 100)) + '% remaining</small></div>';

  setCount('billCount', rows.length, store.bills.length, 'bill');

  if (rows.length === 0) {
    el('billList').innerHTML = emptyHtml(store.bills.length, 'No bills yet', 'Add your rent, subscriptions and utilities to see what is due.', 'receipt', 'billDialog', 'Add your first bill');
    return;
  }
  el('billList').innerHTML = rows.map(function (b) {
    const status = billStatus(b);
    const dueNote = b.status === 'paid' ? '' : '<span>' + icon('clock') + 'Due ' + describeDays(daysUntil(b.dueDate)) + '</span>';
    return '<article class="item tone-' + status.key + '">' +
      '<div class="tile">' + icon(BILL_ICONS[b.category] || 'tag') + '</div>' +
      '<div class="item-main">' +
        '<strong class="item-title">' + escapeHtml(b.name) + '</strong>' +
        '<div class="meta"><span>' + escapeHtml(b.category) + '</span><span>' + icon('calendar') + formatDate(b.dueDate) + '</span>' + dueNote + '</div>' +
      '</div>' +
      '<div class="item-amount">' + formatMoney(b.amount) + '</div>' +
      '<div class="item-status">' + badge(status) + '</div>' +
      actionButtons(b.id, b.status === 'paid' ? 'Mark pending' : 'Mark paid', 'toggle') +
    '</article>';
  }).join('');
}

// ---------- 8. Documents ----------
function validateDocument(data) {
  if (!data.name) return 'Enter a document name.';
  if (!data.issueDate) return 'Choose an issue date.';
  if (!data.expiryDate) return 'Choose an expiry date.';
  if (data.expiryDate < data.issueDate) return 'The expiry date must be on or after the issue date.';
  return '';
}

// How much of a document's life has passed, as a percentage (for the progress bar)
function lifeUsed(doc) {
  const total = daysBetween(doc.issueDate, doc.expiryDate);
  if (total <= 0) return 100;
  const used = daysBetween(doc.issueDate, todayString());
  return Math.max(0, Math.min(100, Math.round(used / total * 100)));
}

function renderDocuments() {
  const text = el('docSearch').value.trim().toLowerCase();
  const category = el('docCategoryFilter').value;
  const filter = filterValue('docStatusFilter');

  const rows = store.documents.filter(function (d) {
    return (d.name + ' ' + d.category).toLowerCase().includes(text) &&
      (category === 'all' || d.category === category) &&
      (filter === 'all' || docStatus(d).key === filter);
  }).sort(function (a, b) { return a.expiryDate.localeCompare(b.expiryDate); });

  setCount('docCount', rows.length, store.documents.length, 'document');

  if (rows.length === 0) {
    el('docList').innerHTML = '<div class="card">' +
      emptyHtml(store.documents.length, 'No documents yet', 'Add your passport, licence or insurance to be warned before they expire.', 'file', 'docDialog', 'Add your first document') + '</div>';
    return;
  }
  el('docList').innerHTML = '<div class="doc-grid">' + rows.map(function (d) {
    const status = docStatus(d);
    const days = daysUntil(d.expiryDate);
    const note = (days < 0 ? 'Expired ' : 'Expires ') + describeDays(days);
    return '<article class="doc-card tone-' + status.key + '">' +
      '<div class="doc-top"><div class="tile">' + icon(DOC_ICONS[d.category] || 'file') + '</div>' +
        '<span class="doc-cat">' + escapeHtml(d.category) + '</span>' + badge(status) + '</div>' +
      '<h3 class="doc-name">' + escapeHtml(d.name) + '</h3>' +
      '<div class="doc-dates"><span>Issued<b>' + formatDate(d.issueDate) + '</b></span><span>Expires<b>' + formatDate(d.expiryDate) + '</b></span></div>' +
      '<div class="progress" title="' + lifeUsed(d) + '% of validity used"><span style="width:' + lifeUsed(d) + '%"></span></div>' +
      '<div class="doc-foot"><p class="doc-note">' + note + '</p>' + actionButtons(d.id) + '</div>' +
    '</article>';
  }).join('') + '</div>';
}

// ---------- 9. Tasks & appointments ----------
function validateTask(data) {
  if (!data.title) return 'Enter a title.';
  if (!data.date) return 'Choose a date.';
  return '';
}

function toggleTaskDone(id) {
  const task = findById('tasks', id);
  task.completed = !task.completed;
  saveList(modules.tasks.key, store.tasks);
  addActivity((task.completed ? 'Completed "' : 'Reopened "') + task.title + '"');
  showToast(task.completed ? 'Marked as completed.' : 'Reopened.');
  renderAll();
}

function sortTasks(a, b) {
  // Not-completed first, then by date and time
  return (Number(a.completed) - Number(b.completed)) ||
    (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));
}

function renderTasks() {
  const text = el('taskSearch').value.trim().toLowerCase();
  const type = filterValue('taskTypeFilter');
  const filter = filterValue('taskStatusFilter');

  const rows = store.tasks.filter(function (t) {
    const key = taskStatus(t).key;
    const matchesStatus = filter === 'all' || (filter === 'open' ? !t.completed : key === filter);
    return (t.title + ' ' + (t.description || '')).toLowerCase().includes(text) &&
      (type === 'all' || t.type === type) && matchesStatus;
  }).sort(sortTasks);

  setCount('taskCount', rows.length, store.tasks.length, 'item');

  if (rows.length === 0) {
    el('taskList').innerHTML = emptyHtml(store.tasks.length, 'Nothing planned yet', 'Add a task or an appointment to start your list.', 'task', 'taskDialog', 'Add your first one');
    return;
  }
  el('taskList').innerHTML = rows.map(function (t) {
    const status = taskStatus(t);
    const isAppointment = t.type === 'appointment';
    const priority = t.priority || 'medium';
    const titleClass = t.completed ? ' done-text' : '';
    const description = t.description ? '<small class="item-desc">' + escapeHtml(t.description) + '</small>' : '';
    const when = formatDate(t.date) + (t.time ? ', ' + formatTime(t.time) : '');
    const dayNote = t.completed ? '' : '<span>' + describeDays(daysUntil(t.date)) + '</span>';
    const checkLabel = t.completed ? 'Reopen' : 'Mark as completed';
    return '<article class="item tone-' + status.key + '">' +
      '<button class="check' + (t.completed ? ' done' : '') + '" data-action="toggle" data-id="' + t.id + '" title="' + checkLabel + '" aria-label="' + checkLabel + '">' + icon('check') + '</button>' +
      '<div class="item-main">' +
        '<strong class="item-title' + titleClass + '">' + escapeHtml(t.title) + '</strong>' + description +
        '<div class="meta">' +
          '<span>' + icon(isAppointment ? 'calendar' : 'task') + capitalise(isAppointment ? 'appointment' : 'task') + '</span>' +
          '<span>' + icon('clock') + when + '</span>' + dayNote +
          '<span class="prio prio-' + priority + '">' + icon('flag') + capitalise(priority) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="item-status">' + badge(status) + '</div>' +
      actionButtons(t.id) +
    '</article>';
  }).join('');
}

// ---------- 10. Dashboard (every number is calculated from saved records) ----------
function miniList(containerId, items, buildItem, emptyText) {
  el(containerId).innerHTML = items.length
    ? '<ul class="mini">' + items.map(buildItem).join('') + '</ul>'
    : '<p class="mini-empty">' + emptyText + '</p>';
}

// One line in a dashboard panel: an icon tile, a title with a note, and a status badge
function miniItem(title, note, status, iconName) {
  return '<li class="tone-' + status.key + '"><span class="mini-dot">' + icon(iconName) + '</span>' +
    '<div class="mini-text"><strong>' + escapeHtml(title) + '</strong><small>' + note + '</small></div>' + badge(status) + '</li>';
}

// Shows a small number next to a sidebar link (hidden when it is 0)
function setNavCount(id, count) {
  el(id).textContent = count;
  el(id).hidden = count === 0;
}

function renderDashboard() {
  const today = todayString();
  const hour = new Date().getHours();
  el('dashGreeting').textContent = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const unpaidBills = store.bills.filter(function (b) { return b.status !== 'paid'; });
  const openTasks = store.tasks.filter(function (t) { return t.type === 'task' && !t.completed; });
  const overdueTasks = openTasks.filter(function (t) { return t.date < today; });
  const soonDocs = store.documents.filter(function (d) { return docStatus(d).key === 'soon'; });
  const expiredDocs = store.documents.filter(function (d) { return docStatus(d).key === 'expired'; });
  const month = monthTotals();

  el('dashSummary').textContent = 'You have ' + plural(openTasks.length, 'open task') + ', ' +
    plural(unpaidBills.length, 'unpaid bill') + ' and ' + plural(soonDocs.length, 'document') + ' expiring soon.';

  el('statBills').textContent = store.bills.length;
  el('statBillsSub').textContent = unpaidBills.length + ' unpaid, ' + formatMoney(sumAmounts(unpaidBills)) + ' to pay';
  el('statTasks').textContent = openTasks.length;
  el('statTasksSub').textContent = overdueTasks.length + ' overdue';
  el('statTasksSub').classList.toggle('alert', overdueTasks.length > 0);
  el('statDocs').textContent = soonDocs.length;
  el('statDocsSub').textContent = 'Within ' + EXPIRY_WARNING_DAYS + ' days, ' + expiredDocs.length + ' already expired';
  el('statDocsSub').classList.toggle('alert', expiredDocs.length > 0);
  el('statMonth').textContent = formatMoney(month.total);
  el('statMonthSub').textContent = plural(month.count, 'bill') + ', ' + formatMoney(month.unpaidTotal) + ' still to pay';
  el('statMonthBar').style.width = (month.total > 0 ? Math.round(month.paidTotal / month.total * 100) : 0) + '%';

  const appointments = store.tasks.filter(function (t) { return t.type === 'appointment' && !t.completed && t.date >= today; }).sort(sortTasks).slice(0, 5);
  miniList('listAppointments', appointments, function (t) {
    return miniItem(t.title, formatDate(t.date) + (t.time ? ', ' + formatTime(t.time) : ''), taskStatus(t), 'calendar');
  }, 'No upcoming appointments.');

  miniList('listTasks', openTasks.slice().sort(sortTasks).slice(0, 5), function (t) {
    return miniItem(t.title, formatDate(t.date), taskStatus(t), 'task');
  }, 'No open tasks. Nice and clear.');

  miniList('listBills', unpaidBills.slice().sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); }).slice(0, 5), function (b) {
    return miniItem(b.name, formatMoney(b.amount) + ', due ' + describeDays(daysUntil(b.dueDate)), billStatus(b), BILL_ICONS[b.category] || 'receipt');
  }, 'No unpaid bills.');

  const attention = store.documents.filter(function (d) { return docStatus(d).key !== 'valid'; })
    .sort(function (a, b) { return a.expiryDate.localeCompare(b.expiryDate); }).slice(0, 5);
  miniList('listDocs', attention, function (d) {
    const days = daysUntil(d.expiryDate);
    return miniItem(d.name, (days < 0 ? 'Expired ' : 'Expires ') + describeDays(days), docStatus(d), DOC_ICONS[d.category] || 'file');
  }, 'No documents expiring soon.');

  el('listActivity').innerHTML = activity.length
    ? '<ul class="mini timeline">' + activity.map(function (a) {
        const when = new Date(a.time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
        return '<li><span>' + escapeHtml(a.text) + '</span><small>' + when + '</small></li>';
      }).join('') + '</ul>'
    : '<p class="mini-empty">Nothing yet. Add a bill, document or task to get started.</p>';

  // Small numbers beside the sidebar links
  setNavCount('navBills', unpaidBills.length);
  setNavCount('navDocs', soonDocs.length + expiredDocs.length);
  setNavCount('navTasks', store.tasks.filter(function (t) { return !t.completed; }).length);
}

function renderAll() {
  renderDashboard();
  renderBills();
  renderDocuments();
  renderTasks();
}

// ---------- 11. Navigation ----------
function showView(name) {
  if (!el('view-' + name)) name = 'dashboard';
  document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
  document.querySelectorAll('.nav-link').forEach(function (l) {
    const isActive = l.dataset.view === name;
    l.classList.toggle('active', isActive);
    if (isActive) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current');
  });
  el('view-' + name).classList.add('active');
  setMenu(false);
  history.replaceState(null, '', '#' + name); // remembers the page on refresh
  window.scrollTo(0, 0);
}

// Opens or closes the slide-in menu on small screens
function setMenu(open) {
  el('sidebar').classList.toggle('open', open);
  el('scrim').classList.toggle('show', open);
  el('menuBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
}

// ---------- 12. Start-up ----------
document.querySelectorAll('.nav-link').forEach(function (link) {
  link.addEventListener('click', function () { showView(link.dataset.view); });
});
el('menuBtn').addEventListener('click', function () { setMenu(!el('sidebar').classList.contains('open')); });
el('scrim').addEventListener('click', function () { setMenu(false); });

// One click listener for every "Add" button, "Cancel / close" button and "View all" link.
// Because it listens on the whole page, it also works for buttons we draw later (like in empty lists).
document.addEventListener('click', function (event) {
  const opener = event.target.closest('[data-open]');
  if (opener) { openForm(opener.dataset.open); return; }
  const closer = event.target.closest('[data-close]');
  if (closer) { closer.closest('dialog').close(); return; }
  const jumper = event.target.closest('[data-goto]');
  if (jumper) showView(jumper.dataset.goto);
});

// Clicking the dark area behind a dialog closes it
document.querySelectorAll('dialog').forEach(function (dialog) {
  let pressedOnBackdrop = false;
  dialog.addEventListener('mousedown', function (event) { pressedOnBackdrop = event.target === dialog; });
  dialog.addEventListener('click', function (event) {
    if (event.target === dialog && pressedOnBackdrop) dialog.close();
  });
});

// Delete confirmation buttons
el('confirmYes').addEventListener('click', function () {
  const action = pendingConfirm;
  pendingConfirm = null;
  el('confirmDialog').close();
  if (action) action();
});
el('confirmNo').addEventListener('click', function () { el('confirmDialog').close(); });
el('confirmDialog').addEventListener('close', function () { pendingConfirm = null; });

setupForm('bills', 'billForm', 'billDialog', validateBill, function (data) { data.amount = Number(data.amount); });
setupForm('documents', 'docForm', 'docDialog', validateDocument);
setupForm('tasks', 'taskForm', 'taskDialog', validateTask);

onRowAction('billList', {
  edit: function (id) { openForm('billDialog', findById('bills', id)); },
  delete: function (id) { deleteRecord('bills', id); },
  toggle: toggleBillPaid
});
onRowAction('docList', {
  edit: function (id) { openForm('docDialog', findById('documents', id)); },
  delete: function (id) { deleteRecord('documents', id); }
});
onRowAction('taskList', {
  edit: function (id) { openForm('taskDialog', findById('tasks', id)); },
  delete: function (id) { deleteRecord('tasks', id); },
  toggle: toggleTaskDone
});

// Search boxes and the category dropdown re-draw their list as you type or change them
[['billSearch', renderBills],
 ['docSearch', renderDocuments], ['docCategoryFilter', renderDocuments],
 ['taskSearch', renderTasks]
].forEach(function (pair) {
  el(pair[0]).addEventListener('input', pair[1]);
});

// Filter pills: clicking one makes it active, remembers its value, and re-draws the list
const filterGroups = {
  billStatusFilter: renderBills,
  docStatusFilter: renderDocuments,
  taskTypeFilter: renderTasks,
  taskStatusFilter: renderTasks
};
Object.keys(filterGroups).forEach(function (groupId) {
  const group = el(groupId);
  group.addEventListener('click', function (event) {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    group.dataset.value = chip.dataset.value;
    group.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('active', c === chip); });
    filterGroups[groupId]();
  });
});

const todayText = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
el('todayLabel').textContent = todayText;
el('heroDate').textContent = todayText;
renderAll();
showView(location.hash.slice(1) || 'dashboard');