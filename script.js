// ========== CONFIG & STATE ==========
const API_BASE = 'api/';
const SURVEY_LINK = 'https://docs.google.com/forms/d/e/1FAIpQLSeGwgA6z3-4j-tdiWflNhytD5_jCK4PgYJr-LiDEguKW27uZw/viewform?usp=publish-editor';

// State Variables
let reports = [];
let isLoggedIn = false;
let currentRole = null;
let currentUser = null;
let currentReportId = null;
let previousPage = 'home';
let userReportFilter = 'all';

const protectedPages = ['form', 'dashboard-user', 'dashboard-admin', 'detail'];
const adminOnlyPages = ['dashboard-admin'];
const userOnlyPages = ['dashboard-user', 'form'];

// ========== INITIALIZATION ==========
document.addEventListener('DOMContentLoaded', async () => {
  // Cek sesi login user
  await checkSession();
  
  // Load draft form jika ada
  loadDraft();
  
  // Set Survey Link
  const surveyLinks = document.querySelectorAll('[id*="SurveyLink"]');
  surveyLinks.forEach(link => link.href = SURVEY_LINK);
  
  // Event Listener untuk Counter Karakter
  const desc = document.getElementById('description');
  if (desc) {
    desc.addEventListener('input', function() {
      document.getElementById('charCount').textContent = this.value.length;
      saveDraft();
    });
  }
});

// ========== SESSION & AUTHENTICATION (API) ==========
async function checkSession() {
  try {
    const res = await fetch(`${API_BASE}auth.php?action=check`);
    const data = await res.json();
    
    if (data.loggedIn && data.user) {
      isLoggedIn = true;
      currentRole = data.user.role;
      currentUser = data.user;
      
      updateNavbar();
      updateUserInfo();
      
      // Redirect ke dashboard yang sesuai
      const targetPage = currentRole === 'admin' ? 'dashboard-admin' : 'dashboard-user';
      // Cek apakah kita di halaman home sebelum redirect agar tidak infinite loop
      if (document.getElementById('page-home').classList.contains('active')) {
        showPage(targetPage);
      }
    }
  } catch (err) {
    console.error('Session check failed:', err);
  }
}

async function handleLogin() {
  const email = document.getElementById('loginEmail')?.value.trim();
  const password = document.getElementById('loginPassword')?.value.trim();
  
  if (!email || !password) return toast('⚠️ Isi email dan password!', 'error');
  
  try {
    const res = await fetch(`${API_BASE}auth.php?action=login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    
    const data = await res.json();
    
    if (data.success && data.user) {
      isLoggedIn = true;
      currentRole = data.user.role;
      currentUser = data.user;
      
      updateNavbar();
      updateUserInfo();
      closeAuthModal();
      
      const targetPage = currentRole === 'admin' ? 'dashboard-admin' : 'dashboard-user';
      showPage(targetPage);
      
      toast(`👋 Selamat datang, ${data.user.name}!`, 'success');
    } else {
      toast(data.message || '❌ Login gagal!', 'error');
    }
  } catch (err) {
    toast('⚠️ Error koneksi server!', 'error');
    console.error(err);
  }
}

async function handleRegister() {
  const name = document.getElementById('regName')?.value.trim();
  const email = document.getElementById('regEmail')?.value.trim();
  const password = document.getElementById('regPassword')?.value.trim();
  const whatsapp = document.getElementById('regWhatsapp')?.value.trim();
  
  if (!name || !email || !password) return toast('⚠️ Isi semua field wajib!', 'error');
  if (password.length < 6) return toast('⚠️ Password minimal 6 karakter!', 'error');
  
  try {
    const res = await fetch(`${API_BASE}auth.php?action=register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, whatsapp })
    });
    
    const data = await res.json();
    
    if (data.success) {
      toast('✅ Pendaftaran berhasil! Silakan login.', 'success');
      switchAuthMode('login');
      document.getElementById('loginEmail').value = email;
    } else {
      toast(data.message || '❌ Pendaftaran gagal!', 'error');
    }
  } catch (err) {
    toast('⚠️ Error koneksi server!', 'error');
    console.error(err);
  }
}

// FIX LOGOUT: Memanggil API untuk menghancurkan session di server
async function logout() {
  try {
    // 1. Panggil API logout PHP
    await fetch(`${API_BASE}auth.php?action=logout`, { method: 'POST' });
  } catch (err) {
    console.error('Logout API error:', err);
  }
  
  // 2. Reset state lokal
  isLoggedIn = false;
  currentRole = null;
  currentUser = null;
  
  // 3. Update UI
  updateNavbar();
  showPage('home');
  toast('👋 Berhasil logout!', 'info');
}

// ========== NAVIGATION & UI ==========
function showPage(pageId) {
  if (!checkAccess(pageId)) return;
  
  if (pageId !== 'home' && pageId !== 'detail') previousPage = pageId;
  
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(n => n.classList.remove('active'));
  
  const page = document.getElementById(`page-${pageId}`);
  if (page) page.classList.add('active');
  
  const nav = document.getElementById(`nav-${pageId}`);
  if (nav) nav.classList.add('active');
  
  // Load data based on page
  if (pageId === 'dashboard-user') renderUserReports();
  if (pageId === 'dashboard-admin') renderAdminTable();
  
  window.scrollTo({ top: 0, behavior: 'smooth' });
  closeMobileMenu();
}

function checkAccess(pageId) {
  if (pageId === 'home') return true;
  
  if (!isLoggedIn && protectedPages.includes(pageId)) {
    toast('🔒 Login diperlukan!', 'info');
    showAuthModal();
    return false;
  }
  
  if (currentRole === 'user' && adminOnlyPages.includes(pageId)) {
    toast('🚫 Akses Admin saja!', 'error');
    return false;
  }
  
  if (currentRole === 'admin' && userOnlyPages.includes(pageId)) {
    toast('⛔ Halaman User saja!', 'error');
    return false;
  }
  
  return true;
}

function updateNavbar() {
  const navLinks = document.getElementById('navLinks');
  const loginBtn = document.getElementById('nav-login');
  const logoutBtn = document.getElementById('nav-logout');
  
  // Remove dynamic nav items
  document.querySelectorAll('.nav-link.extra-nav').forEach(e => e.remove());
  
  if (isLoggedIn) {
    if (currentRole === 'admin') {
      document.getElementById('nav-form')?.style.setProperty('display', 'none');
      document.getElementById('nav-dashboard-user')?.style.setProperty('display', 'none');
      
      const adminLink = document.createElement('button');
      adminLink.className = 'nav-link extra-nav active';
      adminLink.innerHTML = '<i class="fas fa-cog"></i> Admin Panel';
      adminLink.onclick = () => showPage('dashboard-admin');
      navLinks?.insertBefore(adminLink, loginBtn);
    } else {
      document.getElementById('nav-form')?.style.setProperty('display', 'inline-flex');
      document.getElementById('nav-dashboard-user')?.style.setProperty('display', 'inline-flex');
    }
    loginBtn.style.display = 'none';
    logoutBtn.style.display = 'inline-flex';
  } else {
    document.getElementById('nav-form')?.style.setProperty('display', 'inline-flex');
    document.getElementById('nav-dashboard-user')?.style.setProperty('display', 'inline-flex');
    loginBtn.style.display = 'inline-flex';
    logoutBtn.style.display = 'none';
  }
}

function updateUserInfo() {
  if (currentUser && currentRole === 'user') {
    const nameEl = document.getElementById('userName');
    const avatarEl = document.getElementById('userAvatar');
    if (nameEl) nameEl.textContent = currentUser.name;
    if (avatarEl) avatarEl.textContent = currentUser.name.charAt(0).toUpperCase();
  }
}

// Mobile Menu
function toggleMobileMenu() {
  document.getElementById('navLinks')?.classList.toggle('active');
}
function closeMobileMenu() {
  document.getElementById('navLinks')?.classList.remove('active');
}

// Auth Modal
function showAuthModal() {
  document.getElementById('authModal')?.classList.add('show');
  switchAuthMode('login');
}
function closeAuthModal() {
  document.getElementById('authModal')?.classList.remove('show');
  document.querySelectorAll('#authModal input').forEach(i => i.value = '');
}
function switchAuthMode(mode) {
  document.getElementById('authTitle').textContent = mode === 'login' ? 'Login' : 'Daftar Akun';
  document.getElementById('authSubtitle').textContent = mode === 'login' ? 'Masuk ke akun Anda' : 'Buat akun baru';
  
  document.getElementById('btnLoginToggle')?.classList.toggle('active', mode === 'login');
  document.getElementById('btnRegisterToggle')?.classList.toggle('active', mode === 'register');
  
  document.getElementById('loginForm').style.display = mode === 'login' ? 'block' : 'none';
  document.getElementById('registerForm').style.display = mode === 'register' ? 'block' : 'none';
}

function togglePassword(id) {
  const input = document.getElementById(id);
  const icon = input?.nextElementSibling?.querySelector('i');
  if (input && icon) {
    if (input.type === 'password') {
      input.type = 'text';
      icon.className = 'fas fa-eye-slash';
    } else {
      input.type = 'password';
      icon.className = 'fas fa-eye';
    }
  }
}

function checkPasswordStrength(pass) {
  const bar = document.createElement('div');
  bar.className = 'password-strength-bar';
  document.getElementById('passwordStrength').innerHTML = '';
  
  if (pass.length < 4) bar.classList.add('weak');
  else if (pass.length < 8 || !/[A-Z]/.test(pass)) bar.classList.add('medium');
  else bar.classList.add('strong');
  
  document.getElementById('passwordStrength').appendChild(bar);
}

// ========== REPORTS MANAGEMENT (API) ==========

// Load Reports from Database
async function loadReports() {
  try {
    const res = await fetch(`${API_BASE}reports.php`);
    const data = await res.json();
    
    if (data.success && Array.isArray(data.data)) {
      reports = data.data;
      return true;
    }
    return false;
  } catch (err) {
    console.error('Load reports error:', err);
    return false;
  }
}

// Submit New Report (With Photo Upload)
async function submitReport(e) {
  e.preventDefault();
  
  if (!isLoggedIn || currentRole !== 'user') {
    return toast('🔒 Login sebagai User diperlukan.', 'error');
  }
  
  const order = document.getElementById('orderNumber')?.value.trim();
  const category = document.getElementById('category')?.value;
  const description = document.getElementById('description')?.value.trim();
  const photoInput = document.getElementById('photoUpload');
  
  if (!order || !category || !description) {
    return toast('⚠️ Semua field wajib diisi!', 'error');
  }
  
  // Buat FormData untuk upload file
  const formData = new FormData();
  formData.append('order', order);
  formData.append('category', category);
  formData.append('description', description);
  
  // Tambahkan file jika ada
  if (photoInput.files && photoInput.files[0]) {
    formData.append('photo', photoInput.files[0]);
  }
  
  try {
    // Fetch tanpa Content-Type header (biarkan browser set multipart/form-data)
    const res = await fetch(`${API_BASE}reports.php`, {
      method: 'POST',
      body: formData
    });
    
    const data = await res.json();
    
    if (data.success) {
      toast('✅ Laporan berhasil dikirim!', 'success');
      document.getElementById('reportForm')?.reset();
      document.getElementById('filePreview').innerHTML = '';
      localStorage.removeItem('laundryDraft');
      setTimeout(() => showPage('dashboard-user'), 800);
    } else {
      toast(data.message || '❌ Gagal mengirim laporan!', 'error');
    }
  } catch (err) {
    toast('⚠️ Error koneksi server!', 'error');
    console.error(err);
  }
}

// Delete Report (Admin Only)
async function deleteReport(id) {
  if (confirm('⚠️ Yakin ingin menghapus laporan ini?')) {
    try {
      const res = await fetch(`${API_BASE}reports.php?id=${id}`, {
        method: 'DELETE'
      });
      
      const data = await res.json();
      
      if (data.success) {
        toast('🗑️ Laporan berhasil dihapus!', 'success');
        renderAdminTable(); // Refresh table
      } else {
        toast('❌ Gagal menghapus.', 'error');
      }
    } catch (err) {
      toast('⚠️ Error koneksi server!', 'error');
      console.error(err);
    }
  }
}

// ========== DASHBOARD RENDERING ==========

// Render User Dashboard Grid
async function renderUserReports() {
  const container = document.getElementById('userReportList');
  if (!container) return;
  
  const loaded = await loadReports();
  if (!loaded) {
    container.innerHTML = '<p class="text-muted">Gagal memuat data.</p>';
    return;
  }
  
  container.innerHTML = '';
  
  const filtered = userReportFilter === 'all' ? reports :
    userReportFilter === 'active' ? reports.filter(r => r.status !== 'Selesai') :
    reports.filter(r => r.status === 'Selesai');
  
  if (filtered.length === 0) {
    container.innerHTML = '<p class="text-muted">Belum ada laporan.</p>';
    updateStats();
    return;
  }
  
  filtered.forEach(r => {
    const cls = (r.status || 'Pending').toLowerCase().replace(' ', '-');
    const icon = r.status === 'Diproses' ? '🔄' : r.status === 'Selesai' ? '✅' : r.status === 'Pending' ? '⏳' : '⚠️';
    // Format date from DB or fallback
    const date = r.created_at ? new Date(r.created_at).toLocaleDateString('id-ID') : '-';
    
    container.innerHTML += `
      <div class="report-card" onclick="viewDetail('${r.id}')">
        <div class="report-header">
          <div>
            <div class="report-id">#${r.id}</div>
            <div class="report-category">${r.category || '-'}</div>
          </div>
          <span class="status-badge ${cls}">${icon} ${r.status || 'Pending'}</span>
        </div>
        <div class="report-desc">${(r.description || '').substring(0, 90)}...</div>
        <div class="report-footer">
          <div class="report-date">📅 ${date}</div>
          <button class="btn-detail">Detail →</button>
        </div>
      </div>
    `;
  });
  
  updateStats();
}

function filterUserReports(type) {
  userReportFilter = type;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  event?.target?.classList.add('active');
  renderUserReports();
}

// Render Admin Dashboard Table
async function renderAdminTable(filter = '') {
  const tbody = document.getElementById('adminTableBody');
  if (!tbody) return;
  
  const loaded = await loadReports();
  if (!loaded) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted">Gagal memuat data.</td></tr>';
    return;
  }
  
  tbody.innerHTML = '';
  
  const list = filter ? reports.filter(r => 
    (r.id || '').toLowerCase().includes(filter.toLowerCase()) || 
    (r.reporter_name || r.reporter || '').toLowerCase().includes(filter.toLowerCase()) || 
    (r.category || '').toLowerCase().includes(filter.toLowerCase())
  ) : reports;
  
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-muted">Tidak ada data.</td></tr>';
    updateStats();
    return;
  }
  
  list.forEach(r => {
    const cls = (r.status || 'Pending').toLowerCase().replace(' ', '-');
    const icon = r.status === 'Diproses' ? '🔄' : r.status === 'Selesai' ? '✅' : r.status === 'Pending' ? '⏳' : '⚠️';
    const date = r.created_at ? new Date(r.created_at).toLocaleDateString('id-ID') : '-';
    
    tbody.innerHTML += `
      <tr>
        <td class="table-id">#${r.id || '-'}</td>
        <td>${r.reporter_name || r.reporter || '-'}</td>
        <td>${r.reporter_whatsapp || '-'}</td>
        <td>${r.category || '-'}</td>
        <td><span class="status-badge ${cls}">${icon} ${r.status || 'Pending'}</span></td>
        <td class="text-muted">${date}</td>
        <td>
          <button class="btn-detail" onclick="viewDetail('${r.id}')">👁 Lihat</button>
          <button class="btn-danger btn-sm" onclick="deleteReport('${r.id}')" style="margin-left: 8px;">🗑 Hapus</button>
        </td>
      </tr>
    `;
  });
  
  updateStats();
}

function filterReports(val) {
  renderAdminTable(val);
}

function updateStats() {
  const t = reports.length;
  const d = reports.filter(r => r.status === 'Selesai').length;
  const p = reports.filter(r => r.status === 'Diproses').length;
  const pd = reports.filter(r => r.status === 'Pending').length;
  
  const els = {
    'totalReports': t, 'doneReports': d, 'processReports': p, 'pendingReports': pd,
    'adminTotal': t, 'adminProses': p, 'adminDone': d, 'adminPending': pd
  };
  
  Object.entries(els).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  });
}

// ========== DETAIL VIEW & ADMIN ACTIONS ==========

async function viewDetail(id) {
  currentReportId = id;
  
  // Cari report di array lokal (yang baru saja di-load)
  let r = reports.find(x => x.id === id);
  
  // Jika tidak ketemu, reload dari DB
  if (!r) {
    await loadReports();
    r = reports.find(x => x.id === id);
  }
  
  if (!r) return;
  
  previousPage = currentRole === 'admin' ? 'dashboard-admin' : 'dashboard-user';
  
  // Isi Data
  document.getElementById('detailTitle').textContent = `Detail #${r.id}`;
  document.getElementById('detailReporter').textContent = r.reporter_name || r.reporter || '-';
  document.getElementById('detailWhatsapp').textContent = r.reporter_whatsapp || '-';
  document.getElementById('detailOrder').textContent = r.order_time || r.order || '-';
  document.getElementById('detailCategory').textContent = r.category || '-';
  document.getElementById('detailDate').textContent = r.created_at ? new Date(r.created_at).toLocaleDateString('id-ID') : (r.date || '-');
  document.getElementById('detailDesc').textContent = `"${r.description || '-'}"`;
  
  // Tampilkan Foto jika ada
  const photoPlaceholder = document.querySelector('.photo-placeholder');
  if (photoPlaceholder) {
    if (r.photo_path && r.photo_path !== 'null' && r.photo_path !== '') {
      photoPlaceholder.innerHTML = `
        <img src="${r.photo_path}" alt="Bukti Foto" style="max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 12px;">
      `;
    } else {
      photoPlaceholder.innerHTML = `<div class="no-photo"><i class="fas fa-image"></i><p>Belum ada foto</p></div>`;
    }
  }
  
  // Badge Status
  const badge = document.getElementById('detailStatus');
  if (badge) {
    badge.textContent = r.status || 'Pending';
    badge.className = `status-badge ${(r.status || 'Pending').toLowerCase().replace(' ','-')}`;
  }
  
  // User Response View
  const userResponseView = document.getElementById('userResponseView');
  const userResponseDisplay = document.getElementById('userResponseDisplay');
  if (userResponseDisplay) {
    if (r.admin_response && r.admin_response.trim() !== '') {
      userResponseDisplay.innerHTML = `<div class="response-content">${r.admin_response}</div>`;
    } else {
      userResponseDisplay.innerHTML = `<p class="no-response">Belum ada respon dari admin</p>`;
    }
  }
  
  // Survey Inline
  const detailSurveySection = document.getElementById('detailSurveySection');
  const detailSurveyLink = document.getElementById('detailSurveyLink');
  if (detailSurveySection) {
    detailSurveySection.style.display = (r.status === 'Selesai') ? 'block' : 'none';
    if (detailSurveyLink) detailSurveyLink.href = SURVEY_LINK;
  }
  
  // Logic Role
  if (currentRole === 'admin') {
    document.getElementById('adminResponseSection').style.display = 'block';
    document.getElementById('userResponseView').style.display = 'none';
    const resp = document.getElementById('adminResponse');
    if (resp) resp.value = r.admin_response || '';
    
    // Highlight Active Button
    document.querySelectorAll('.status-btn').forEach(b => {
      b.classList.remove('active');
      if (b.textContent.includes(r.status)) b.classList.add('active');
    });
  } else {
    document.getElementById('adminResponseSection').style.display = 'none';
    document.getElementById('userResponseView').style.display = 'block';
  }
  
  showPage('detail');
}

// Update Status (Admin)
async function setStatus(btn, status) {
  if (!currentReportId) return;
  
  document.querySelectorAll('.status-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  
  try {
    const res = await fetch(`${API_BASE}update.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: currentReportId, status })
    });
    
    const data = await res.json();
    
    if (data.success) {
      const r = reports.find(x => x.id === currentReportId);
      if (r) r.status = status; // Update local cache
      
      const badge = document.getElementById('detailStatus');
      if (badge) {
        badge.textContent = status;
        badge.className = `status-badge ${status.toLowerCase().replace(' ','-')}`;
      }
      
      updateStats();
      toast('✅ Status berhasil diupdate!', 'success');
    }
  } catch (err) {
    toast('⚠️ Gagal update status!', 'error');
    console.error(err);
  }
}

// Save Admin Response
async function saveAdminResponse() {
  if (currentRole !== 'admin' || !currentReportId) {
    return toast('⛔ Hanya admin yang bisa merespon!', 'error');
  }
  
  const response = document.getElementById('adminResponse')?.value;
  
  try {
    const res = await fetch(`${API_BASE}update.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: currentReportId, admin_response: response })
    });
    
    const data = await res.json();
    
    if (data.success) {
      const r = reports.find(x => x.id === currentReportId);
      if (r) r.admin_response = response; // Update local cache
      toast('✅ Respon berhasil disimpan!', 'success');
    }
  } catch (err) {
    toast('⚠️ Gagal menyimpan respon!', 'error');
    console.error(err);
  }
}

// ========== DRAFT (LOCALSTORAGE) ==========
// Draft form tetap pakai localStorage agar data tidak hilang saat refresh
function saveDraft() {
  const draft = {
    order: document.getElementById('orderNumber')?.value || '',
    category: document.getElementById('category')?.value || '',
    desc: document.getElementById('description')?.value || '',
    wa: document.getElementById('whatsapp')?.value || ''
  };
  localStorage.setItem('laundryDraft', JSON.stringify(draft));
}

function loadDraft() {
  const draft = JSON.parse(localStorage.getItem('laundryDraft') || '{}');
  if (Object.keys(draft).length > 0) {
    if (document.getElementById('orderNumber')) document.getElementById('orderNumber').value = draft.order || '';
    if (document.getElementById('category')) document.getElementById('category').value = draft.category || '';
    if (document.getElementById('description')) {
      document.getElementById('description').value = draft.desc || '';
      document.getElementById('charCount').textContent = (draft.desc || '').length;
    }
    if (document.getElementById('whatsapp')) document.getElementById('whatsapp').value = draft.wa || '';
  }
}

// ========== FILE UPLOAD PREVIEW ==========
function handleFileUpload(input) {
  const preview = document.getElementById('filePreview');
  if (!preview) return;
  
  preview.innerHTML = '';
  
  if (input.files) {
    Array.from(input.files).forEach(file => {
      const reader = new FileReader();
      reader.onload = e => {
        const img = document.createElement('img');
        img.src = e.target.result;
        img.className = 'file-preview-item';
        preview.appendChild(img);
      };
      reader.readAsDataURL(file);
    });
  }
}

// ========== UTILS ==========
function toast(msg, type = 'info') {
  const c = document.getElementById('toastContainer');
  if (!c) return;
  
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  t.innerHTML = `<span>${icons[type] || 'ℹ️'}</span> ${msg}`;
  
  c.appendChild(t);
  
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transform = 'translateX(100px)';
    t.style.transition = '0.4s';
    setTimeout(() => t.remove(), 400);
  }, 3000);
}

function goBack() {
  showPage(previousPage || 'home');
}

function handleLaporClick() {
  if (!isLoggedIn) return toast('🔒 Silakan login sebagai User terlebih dahulu.', 'info');
  if (currentRole === 'admin') return toast('⛔ Admin tidak dapat membuat laporan.', 'error');
  showPage('form');
}

function handleCekStatusClick() {
  if (!isLoggedIn) return toast('🔒 Silakan login sebagai User terlebih dahulu.', 'info');
  if (currentRole === 'admin') return toast('⛔ Admin tidak dapat mengakses dashboard user.', 'error');
  showPage('dashboard-user');
}

function demoAdminLogin() {
  document.getElementById('loginEmail').value = 'admin@laundrydel.com';
  document.getElementById('loginPassword').value = 'admin123';
  setTimeout(() => handleLogin(), 300);
}