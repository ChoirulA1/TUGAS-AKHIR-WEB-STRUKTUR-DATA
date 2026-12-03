"use strict";

const state = {
  user: null,
  items: [],
  loans: [],
  history: [],
  dashboard: null,
  activeView: "dashboard"
};

const categoryLabels = {
  Dakwah: "Dakwah & pengajian",
  Pendidikan: "Pendidikan & perkaderan",
  Sosial: "Sosial kemasyarakatan",
  Organisasi: "Organisasi Muhammadiyah"
};
const loanLabels = {
  pending: "Menunggu persetujuan",
  queued: "Dalam antrean",
  borrowed: "Sedang dipinjam",
  returned: "Dikembalikan",
  rejected: "Ditolak"
};
const eventLabels = {
  requested: "Pengajuan dibuat",
  queued: "Masuk antrean",
  "queue-promoted": "Giliran tersedia",
  approved: "Disetujui",
  rejected: "Ditolak",
  returned: "Dikembalikan"
};
const roleLabels = { admin: "Administrator", petugas: "Petugas sarana", peminjam: "Anggota" };
let toastTimer;

const byId = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

async function api(url, options) {
  const config = { credentials: "same-origin", ...options };
  if (config.body && !(config.body instanceof FormData)) {
    config.headers = { "Content-Type": "application/json", ...config.headers };
  }
  const response = await fetch(url, config);
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(payload?.error || `Permintaan gagal (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function showToast(message, isError) {
  byId("toast-message").textContent = message;
  byId("toast").classList.toggle("toast-error", Boolean(isError));
  byId("toast").classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => byId("toast").classList.remove("show"), 3600);
}

function setAuthMessage(message, isError) {
  const element = byId("auth-message");
  element.textContent = message;
  element.classList.toggle("error", Boolean(isError));
}

function setAuthMode(mode) {
  const isRegister = mode === "register";
  byId("login-form").classList.toggle("hidden", isRegister);
  byId("register-form").classList.toggle("hidden", !isRegister);
  byId("auth-title").textContent = isRegister ? "Daftar anggota" : "Selamat datang kembali";
  byId("auth-description").textContent = isRegister
    ? "Buat akun anggota untuk mengajukan peminjaman sarana."
    : "Masuk untuk mengelola sarana dakwah dengan amanah.";
  byId("auth-switch-copy").textContent = isRegister ? "Sudah punya akun?" : "Belum punya akun?";
  byId("auth-switch").textContent = isRegister ? "Masuk" : "Daftar anggota";
  setAuthMessage("");
}

function applyRoleVisibility() {
  document.querySelectorAll("[data-role]").forEach((element) => {
    const allowedRoles = element.dataset.role.split(",").map((role) => role.trim());
    const visible = Boolean(state.user && allowedRoles.includes(state.user.role));
    element.classList.toggle("hidden", !visible);
  });
  byId("request-panel").classList.toggle("hidden", state.user.role !== "peminjam");
  byId("staff-tools").classList.toggle("hidden", state.user.role !== "admin");
}

function openApp(user) {
  state.user = user;
  byId("auth-screen").classList.add("hidden");
  byId("app-shell").classList.remove("hidden");
  byId("user-name").textContent = user.fullName;
  byId("welcome-name").textContent = user.fullName.split(/\s+/)[0];
  byId("user-role").textContent = roleLabels[user.role] || "Anggota";
  byId("user-avatar").textContent = user.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  applyRoleVisibility();
  showView(state.activeView);
}

function closeApp() {
  state.user = null;
  byId("app-shell").classList.add("hidden");
  byId("auth-screen").classList.remove("hidden");
}

function showView(viewName) {
  const target = byId(`view-${viewName}`);
  if (!target || target.classList.contains("hidden")) return;
  state.activeView = viewName;
  document.querySelectorAll(".view").forEach((view) => view.classList.toggle("active", view.id === `view-${viewName}`));
  document.querySelectorAll(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.view === viewName));
  byId("page-title").textContent = {
    dashboard: "Dashboard",
    inventory: "Data inventaris",
    requests: "Peminjaman & antrean",
    history: "Riwayat transaksi",
    reports: "Laporan"
  }[viewName] || "Dashboard";
  closeMobileMenu();
  if (viewName === "requests" || viewName === "history") refreshLoans().catch((error) => showToast(error.message, true));
  if (viewName === "reports") refreshDashboard().catch((error) => showToast(error.message, true));
}

async function refreshDashboard(data) {
  const result = data || await api("/api/dashboard");
  state.dashboard = result;
  state.dashboard = result;
  byId("total-stat").textContent = result.totalUnits;
  byId("available-stat").textContent = result.availableUnits;
  byId("borrowed-stat").textContent = result.borrowedUnits;
  byId("queue-stat").textContent = result.queuedRequests;
  byId("available-percent").textContent = `${result.totalUnits ? Math.round((result.availableUnits / result.totalUnits) * 100) : 0}%`;
  byId("pending-stat").textContent = result.pendingRequests;
  byId("overdue-stat").textContent = result.overdueLoans;
  byId("monthly-stat").textContent = result.monthlyTransactions;
  byId("pending-count").textContent = result.pendingRequests;
  byId("pending-count").classList.toggle("hidden", result.pendingRequests === 0);
  renderCategories(result.categories);
}

function renderCategories(categories) {
  const total = categories.reduce((sum, category) => sum + category.units, 0);
  byId("category-list").innerHTML = categories.length ? categories.map((category) => `
    <div class="category-row">
      <div class="category-top"><span class="category-name">${escapeHtml(categoryLabels[category.name] || category.name)}</span><span class="category-count">${category.units} unit</span></div>
      <div class="progress"><span></span></div>
    </div>`).join("") : '<div class="empty-row">Belum ada data kategori.</div>';
  byId("category-list").querySelectorAll(".category-row").forEach((row, index) => {
    const units = categories[index].units;
    row.querySelector(".progress span").style.width = `${total ? (units / total) * 100 : 0}%`;
  });
}

async function refreshItems() {
  const result = await api("/api/items");
  state.items = result.items;
  renderInventory();
}

async function refreshLoans() {
  const [loanResult, historyResult] = await Promise.all([api("/api/loans"), api("/api/history")]);
  state.loans = loanResult.loans;
  state.history = historyResult.events;
  renderLoans();
  renderHistory();
}

async function refreshAll() {
  const results = await Promise.all([
    api("/api/dashboard"),
    api("/api/items"),
    api("/api/loans"),
    api("/api/history")
  ]);
  await refreshDashboard(results[0]);
  state.items = results[1].items;
  state.loans = results[2].loans;
  state.history = results[3].events;
  renderInventory();
  renderLoans();
  renderHistory();
  renderDashboardItems();
}

function renderDashboardItems() {
  const rows = state.items.slice(0, 6);
  byId("dashboard-items").innerHTML = rows.length ? rows.map((item) => `
    <tr>
      <td><div class="item-cell"><span class="item-emoji">${escapeHtml(item.icon || "📦")}</span><div><div class="item-name">${escapeHtml(item.name)}</div><div class="item-code">${escapeHtml(item.code)}</div></div></div></td>
      <td>${escapeHtml(item.category)}</td>
      <td><span class="stock-badge ${item.available === 0 ? "none" : item.available <= 2 ? "low" : ""}">${item.available} / ${item.stock} unit</span></td>
      <td>${escapeHtml(item.condition)}</td>
      <td><span class="status ${item.available ? "available" : "borrowed"}">${item.available ? "Tersedia" : "Stok habis"}</span></td>
    </tr>`).join("") : '<tr><td class="empty-row" colspan="5">Belum ada inventaris. Tambahkan barang untuk memulai.</td></tr>';
}

function renderInventory() {
  const query = byId("search-input").value.trim().toLowerCase();
  const category = byId("category-filter").value;
  const availability = byId("availability-filter").value;
  const rows = state.items.filter((item) =>
    (!category || item.category === category) &&
    (!query || `${item.name} ${item.code} ${item.category}`.toLowerCase().includes(query)) &&
    (!availability || (availability === "tersedia" ? item.available > 0 : item.available === 0))
  );
  const staff = ["admin", "petugas"].includes(state.user.role);
  byId("inventory-body").innerHTML = rows.length ? rows.map((item) => `
    <tr>
      <td><div class="item-cell"><span class="item-emoji">${escapeHtml(item.icon || "📦")}</span><div><div class="item-name">${escapeHtml(item.name)}</div><div class="item-code">${escapeHtml(item.code)}</div></div></div></td>
      <td>${escapeHtml(item.category)}</td>
      <td><span class="stock-badge ${item.available === 0 ? "none" : item.available <= 2 ? "low" : ""}">${item.available} / ${item.stock} unit</span></td>
      <td>${escapeHtml(item.condition)}</td>
      <td><span class="status ${item.available ? "available" : "borrowed"}">${item.available ? "Tersedia" : "Stok habis"}</span></td>
      ${staff ? `<td><div class="action-group"><button class="table-action" data-item-edit="${item.id}">Ubah</button><button class="danger-action" data-item-delete="${item.id}">Hapus</button></div></td>` : ""}
    </tr>`).join("") : `<tr><td class="empty-row" colspan="${staff ? 6 : 5}">Barang tidak ditemukan.</td></tr>`;
  byId("inventory-count").textContent = `${rows.length} dari ${state.items.length} jenis sarana`;
  byId("inventory-body").dataset.staff = String(staff);
  document.querySelectorAll("#inventory-body .action-group").forEach((actions) => {
    actions.querySelectorAll("button").forEach((button) => { button.type = "button"; });
  });
  const loanSelect = byId("loan-item");
  if (loanSelect) {
    loanSelect.innerHTML = '<option value="">Pilih barang</option>' + state.items.map((item) =>
      `<option value="${item.id}">${escapeHtml(item.name)} — stok ${item.available}/${item.stock}</option>`
    ).join("");
  }
  renderDashboardItems();
}

function formatDate(value) {
  if (!value) return "-";
  const normalized = value.length === 10 ? `${value}T00:00:00` : value.replace(" ", "T") + (value.includes("Z") ? "" : "Z");
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? "-" : new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function loanStatusClass(status) {
  return { pending: "pending", queued: "queued", borrowed: "borrowed", returned: "returned", rejected: "rejected" }[status] || "";
}

function renderLoans() {
  const staff = ["admin", "petugas"].includes(state.user.role);
  const selectedStatus = byId("loan-filter").value;
  const loans = state.loans.filter((loan) => !selectedStatus || loan.status === selectedStatus);
  byId("loan-list").innerHTML = loans.length ? loans.map((loan) => {
    let actions = "";
    if (staff && loan.status === "pending") {
      actions = `<button class="table-action" data-loan-action="approve" data-loan-id="${loan.id}">Setujui</button><button class="danger-action" data-loan-action="reject" data-loan-id="${loan.id}">Tolak</button>`;
    } else if (staff && loan.status === "borrowed") {
      actions = `<button class="return-action" data-loan-action="return" data-loan-id="${loan.id}">Proses kembali</button>`;
    }
    return `<article class="loan-card">
      <div class="loan-main"><strong>${escapeHtml(loan.itemName)} · ${loan.quantity} unit</strong><span>${escapeHtml(loan.itemCode)} · ${escapeHtml(loan.borrowerName)}${staff ? ` · @${escapeHtml(loan.username)}` : ""}</span></div>
      <div class="loan-detail">${escapeHtml(loan.purpose)}<br>Diajukan ${formatDate(loan.requestedAt)} · Kembali ${formatDate(loan.dueDate)}</div>
      <div class="loan-actions"><span class="status ${loanStatusClass(loan.status)}">${escapeHtml(loanLabels[loan.status])}</span>${actions}</div>
    </article>`;
  }).join("") : '<div class="empty-row">Belum ada transaksi pada filter ini.</div>';
}

function renderHistory() {
  const rows = state.history;
  byId("history-body").innerHTML = rows.length ? rows.map((event) => `
    <tr>
      <td><div class="item-name">${escapeHtml(event.item_name)} <span class="item-code">${escapeHtml(event.item_code)}</span></div></td>
      <td>${escapeHtml(event.borrower_name)}</td>
      <td>${escapeHtml(event.note || event.purpose)}</td>
      <td>${formatDate(event.created_at)}</td>
      <td>${escapeHtml(event.condition_before || "-")}${event.condition_after ? ` → ${escapeHtml(event.condition_after)}` : ""}</td>
      <td><span class="status ${event.action === "returned" ? "returned" : event.action === "rejected" ? "rejected" : "pending"}">${escapeHtml(eventLabels[event.action] || event.action)}</span></td>
    </tr>`).join("") : '<tr><td class="empty-row" colspan="6">Belum ada riwayat transaksi.</td></tr>';
}

function openItemModal(item) {
  const form = byId("item-form");
  form.reset();
  form.elements.id.value = item?.id || "";
  form.elements.name.value = item?.name || "";
  form.elements.category.value = item?.category || "";
  form.elements.stock.value = item?.stock ?? 1;
  form.elements.condition.value = item?.condition || "Baik";
  byId("item-modal-title").textContent = item ? "Ubah barang" : "Tambah barang";
  byId("item-modal").classList.add("open");
  document.body.style.overflow = "hidden";
  form.elements.name.focus();
}

function openReturnModal(loan) {
  const form = byId("return-form");
  form.reset();
  form.elements.loanId.value = loan.id;
  form.elements.conditionAfter.value = loan.conditionBefore || "Baik";
  byId("return-item-label").textContent = `${loan.itemName} · ${loan.borrowerName} · ${loan.quantity} unit`;
  byId("return-modal").classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModals() {
  document.querySelectorAll(".modal-backdrop").forEach((modal) => modal.classList.remove("open"));
  document.body.style.overflow = "";
}

function openMobileMenu() {
  byId("sidebar").classList.add("sidebar-open");
  byId("sidebar-shade").classList.add("visible");
}

function closeMobileMenu() {
  byId("sidebar")?.classList.remove("sidebar-open");
  byId("sidebar-shade")?.classList.remove("visible");
}

async function handleLoanAction(action, id) {
  if (action === "return") {
    const loan = state.loans.find((entry) => entry.id === Number(id));
    if (loan) openReturnModal(loan);
    return;
  }
  const result = await api(`/api/loans/${id}/${action}`, { method: "POST" });
  await refreshAll();
  showToast(result.status === "queued"
    ? "Stok berubah. Pengajuan dipindahkan ke antrean."
    : action === "approve" ? "Peminjaman disetujui." : "Pengajuan ditolak.");
}

byId("auth-switch").addEventListener("click", () => {
  setAuthMode(byId("register-form").classList.contains("hidden") ? "register" : "login");
});

byId("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button[type=submit]");
  submit.disabled = true;
  try {
    const formData = new FormData(event.currentTarget);
    const result = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(formData))
    });
    openApp(result.user);
    await refreshAll();
  } catch (error) {
    setAuthMessage(error.message, true);
  } finally {
    submit.disabled = false;
  }
});

byId("register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button[type=submit]");
  submit.disabled = true;
  try {
    const formData = new FormData(event.currentTarget);
    const result = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(formData))
    });
    openApp(result.user);
    await refreshAll();
    showToast("Akun anggota berhasil dibuat.");
  } catch (error) {
    setAuthMessage(error.message, true);
  } finally {
    submit.disabled = false;
  }
});

byId("logout-btn").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
    closeApp();
    setAuthMode("login");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => showView(link.dataset.view));
});
document.querySelectorAll("[data-open-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.openView));
});
byId("new-loan-shortcut").addEventListener("click", () => showView("requests"));
byId("mobile-menu").addEventListener("click", openMobileMenu);
byId("sidebar-shade").addEventListener("click", closeMobileMenu);
byId("search-input").addEventListener("input", renderInventory);
byId("category-filter").addEventListener("change", renderInventory);
byId("availability-filter").addEventListener("change", renderInventory);
byId("loan-filter").addEventListener("change", renderLoans);

byId("add-item-btn").addEventListener("click", () => openItemModal());
byId("inventory-body").addEventListener("click", async (event) => {
  const editButton = event.target.closest("[data-item-edit]");
  const deleteButton = event.target.closest("[data-item-delete]");
  if (editButton) {
    const item = state.items.find((entry) => entry.id === Number(editButton.dataset.itemEdit));
    if (item) openItemModal(item);
  }
  if (deleteButton) {
    const item = state.items.find((entry) => entry.id === Number(deleteButton.dataset.itemDelete));
    if (!item || !window.confirm(`Arsipkan barang "${item.name}" dari daftar inventaris?`)) return;
    try {
      await api(`/api/items/${item.id}`, { method: "DELETE" });
      await refreshAll();
      showToast("Barang berhasil diarsipkan.");
    } catch (error) {
      showToast(error.message, true);
    }
  }
});

byId("item-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  const id = data.id;
  delete data.id;
  data.stock = Number(data.stock);
  try {
    await api(id ? `/api/items/${id}` : "/api/items", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(data)
    });
    closeModals();
    await refreshAll();
    showToast(id ? "Data barang berhasil diperbarui." : "Barang berhasil ditambahkan.");
  } catch (error) {
    showToast(error.message, true);
  }
});

byId("loan-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  data.itemId = Number(data.itemId);
  data.quantity = Number(data.quantity);
  try {
    const result = await api("/api/loans", { method: "POST", body: JSON.stringify(data) });
    event.currentTarget.reset();
    byId("loan-due-date").value = "";
    await refreshAll();
    showView("requests");
    showToast(result.loan.status === "queued"
      ? "Stok belum tersedia. Pengajuan dimasukkan ke antrean."
      : "Pengajuan tersimpan dan menunggu persetujuan petugas.");
  } catch (error) {
    showToast(error.message, true);
  }
});

byId("loan-list").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-loan-action]");
  if (!button) return;
  try {
    await handleLoanAction(button.dataset.loanAction, button.dataset.loanId);
  } catch (error) {
    showToast(error.message, true);
  }
});

byId("return-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    const result = await api(`/api/loans/${data.loanId}/return`, {
      method: "POST",
      body: JSON.stringify({ conditionAfter: data.conditionAfter })
    });
    closeModals();
    await refreshAll();
    showToast(result.promoted
      ? "Pengembalian dicatat. Antrean berikutnya menunggu persetujuan."
      : "Pengembalian dicatat dan stok diperbarui.");
  } catch (error) {
    showToast(error.message, true);
  }
});

byId("staff-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    await api("/api/users", { method: "POST", body: JSON.stringify({ ...data, role: "petugas" }) });
    form.reset();
    showToast("Akun petugas berhasil dibuat.");
  } catch (error) {
    showToast(error.message, true);
  }
});

byId("download-report").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/reports/loans.csv", { credentials: "same-origin" });
    if (!response.ok) {
      const payload = await response.json();
      throw new Error(payload.error || "Laporan gagal diunduh.");
    }
    const file = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = file;
    link.download = `laporan-peminjaman-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(file), 1000);
    showToast("Laporan CSV berhasil diunduh.");
  } catch (error) {
    showToast(error.message, true);
  }
});

document.querySelectorAll("[data-close-modal]").forEach((button) => button.addEventListener("click", closeModals));
document.querySelectorAll(".modal-backdrop").forEach((modal) => {
  modal.addEventListener("click", (event) => { if (event.target === modal) closeModals(); });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModals();
    closeMobileMenu();
  }
});

byId("today").textContent = new Intl.DateTimeFormat("id-ID", {
  weekday: "long", day: "numeric", month: "long", year: "numeric"
}).format(new Date());
const dueDate = new Date();
dueDate.setDate(dueDate.getDate() + 7);
byId("loan-due-date").min = new Date().toISOString().slice(0, 10);
byId("loan-due-date").value = dueDate.toISOString().slice(0, 10);

api("/api/auth/me")
  .then(async (result) => {
    if (!result.user) return;
    openApp(result.user);
    await refreshAll();
  })
  .catch((error) => {
    if (error.status !== 401) setAuthMessage(error.message, true);
  });
