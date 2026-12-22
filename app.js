(function(){
  "use strict";

  /* ============================================================
     STATE
     ============================================================ */
  let appMode = "view";            // "view" (tampilan bersih) | "normal" | "backtest"
  const books = { normal: null, backtest: null };   // buku trading TERPISAH per mode (saldo, posisi, pending, riwayat)
  let pendingBacktestAfterLogin = false;
  const library = {};              // library[symbol][timeframe] = {n,time,open,high,low,close,volume,from,to}
  const TF_ORDER = ["M1","M5","M15","M30","H1","H4","D1","W1","MN"];
  let screens = [];                // {id, symbol, timeframe, view:{end,count}, replay:{active,index,playing,timer}}
  let activeScreenId = null;
  let nextScreenId = 1;
  let pickMode = false;            // pick candle to start replay from
  let pendingPickMode = false;     // pick a chart price for the pending-order ticket
  let hoverIndex = null;           // index under mouse (crosshair)
  let hoverX = null;               // posisi X mouse (px) di canvas; crosshair mengikuti seluruh area plot
  let hoverPriceY = null;          // mouse Y (px) while hovering the chart, for the crosshair price line/tag
  let dragState = null;
  let draftOrder = null;           // pending, unconfirmed order preview shown/draggable on the chart
                                    // { type, symbol, timeframe, entryPrice, sl, tp, volume, linked, rr }
  let draftLineZones = [];         // {y, type:'sl'|'tp'} drag hit-zones for the draft order lines, refreshed every draw()
  let pendingLineZones = [];       // {y, id} drag hit-zones for placed pending-order price lines
  let lastDrawMeta = null;         // for pixel<->price conversion outside draw()
  let tradeLineHitboxes = [];      // clickable close/cancel buttons drawn on the chart
  let chartType = "candle";        // "candle" | "line"
  let drawTool = "cursor";         // "cursor" | "trend" | "hline" | "rect"
  let activeDrawingDraft = null;   // in-progress drawing while placing points
  let selectedDrawingId = null;
  let drawingDragState = null;     // {id, handle:'p1'|'p2'|'body', startPx, startPy, origP1, origP2}
  let drawingHitboxes = [];        // refreshed every draw(), for hit-testing in mouse handlers
  let nextDrawingId = 1;
  let chartSettings = {            // right-click context menu settings
    showGrid: true,
    gridDensity: 6,
    showCrosshair: true,
    upColor: "#17c964",
    downColor: "#f5455c"
  };
  let candleColorsCustomized = false; // true once user manually picks a candle color; stops theme switches from overriding it
  let ctxMenuTarget = null;        // {drawingId} if the context menu was opened on top of a drawing
  let drawingsHidden = false;      // toolbar "mata" toggle — sembunyikan semua gambar tanpa menghapusnya
  // indikator chart — nonaktif sampai user aktifkan dari menu Indikator (hanya parameter yang disimpan, bukan status aktif)
  function IND_DEFAULTS(){
    return {
      ema1: { enabled:false, period:20, source:"close", color:"#2ea9ff" },
      ema2: { enabled:false, period:50, source:"close", color:"#ff9f2e" },
      sma1: { enabled:false, period:50, source:"close", color:"#c98bff" },
      rsi:  { enabled:false, period:14, source:"close", color:"#c98bff", overbought:70, oversold:30 },
      crossEma: false
    };
  }
  let indicatorSettings = IND_DEFAULTS();

  const el = (id) => document.getElementById(id);

  /* ---------- popover registry: only one of these may be open at a time ----------
     Bug fixed: each popover (Pengaturan / Pending / Indikator / Hapus-gambar) used to
     open/close independently. On narrow screens they all render at the exact same
     fixed position, so if one was left open and another got triggered, the older one
     sat visually on top and swallowed clicks meant for the new one ("kekunci di
     belakang"). closeAllPopovers() below is called before any popover opens so at
     most one is ever visible. */
  const POPOVER_IDS = ["pendingPopover", "indicatorPopover", "clearPopover", "authPopover"];
  const POPOVER_TOGGLE_BTNS = {
    pendingPopover: "pendingToggleBtn",
    indicatorPopover: "indicatorToggleBtn",
    clearPopover: "clearDrawBtn",
    authPopover: "authBtn"
  };
  function closeAllPopovers(exceptId){
    POPOVER_IDS.forEach((id) => {
      if (id === exceptId) return;
      const pop = el(id);
      if (!pop || pop.classList.contains("hidden")) return;
      pop.classList.add("hidden");
      const btnId = POPOVER_TOGGLE_BTNS[id];
      const btn = btnId && el(btnId);
      if (btn) btn.classList.remove("active");
    });
  }

  /* ============================================================
     FIREBASE AUTH — Google + Email/Kata Sandi
     Popover ini dipicu dari tombol "Trader" di topbar (id="authBtn").
     Login sepenuhnya opsional untuk memakai chart/replay/backtest —
     hanya menentukan apa yang tampil di chip akun.
     ============================================================ */
  const firebaseConfig = {
    apiKey: "AIzaSyDj1YOOGPvxGRwxy5Ecv2OVn-I3ClFKowY",
    authDomain: "web-backtest.firebaseapp.com",
    projectId: "web-backtest",
    storageBucket: "web-backtest.firebasestorage.app",
    messagingSenderId: "183370830227",
    appId: "1:183370830227:web:220338047a73a470045866",
    measurementId: "G-X7JKJZ1CEN"
  };
  let fbAuth = null;
  if (typeof firebase !== "undefined" && firebase.initializeApp){
    try{
      firebase.initializeApp(firebaseConfig);
      fbAuth = firebase.auth();
    }catch(err){ console.error("Firebase gagal diinisialisasi:", err); }
  } else {
    console.warn("Firebase SDK belum termuat (cek koneksi internet) — tombol login akan menampilkan pesan error saat dipakai.");
  }

  function authShowError(msg){
    const box = el("authError");
    box.textContent = msg;
    box.classList.remove("hidden");
  }
  function authClearError(){
    el("authError").classList.add("hidden");
    el("authError").textContent = "";
  }
  function authTranslateError(err){
    const code = (err && err.code) || "";
    const map = {
      "auth/invalid-email": "Format email tidak valid.",
      "auth/user-disabled": "Akun ini dinonaktifkan.",
      "auth/user-not-found": "Email belum terdaftar. Coba klik Daftar.",
      "auth/wrong-password": "Kata sandi salah.",
      "auth/email-already-in-use": "Email sudah terdaftar. Coba Masuk saja.",
      "auth/weak-password": "Kata sandi minimal 6 karakter.",
      "auth/invalid-credential": "Email atau kata sandi salah.",
      "auth/missing-password": "Isi kata sandi dulu.",
      "auth/too-many-requests": "Terlalu banyak percobaan. Coba lagi beberapa saat lagi.",
      "auth/popup-closed-by-user": "Jendela Google ditutup sebelum selesai.",
      "auth/unauthorized-domain": "Domain \"" + location.hostname + "\" belum diizinkan di Firebase. Buka Firebase Console → Authentication → Settings → Authorized domains → Add domain → " + location.hostname + ". (Atau buka aplikasi lewat http://localhost:PORT.)",
      "auth/popup-blocked": "Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.",
      "auth/cancelled-popup-request": "Permintaan login sebelumnya dibatalkan. Coba klik sekali lagi.",
      "auth/operation-not-allowed": "Metode login ini belum diaktifkan di Firebase Console (Authentication → Sign-in method).",
      "auth/account-exists-with-different-credential": "Email ini sudah terdaftar dengan metode lain (mis. email/kata sandi). Masuk dengan metode itu.",
      "auth/network-request-failed": "Gagal terhubung ke server. Periksa koneksi internet.",
      "permission-denied": "Akses ditolak — cek Firestore Security Rules di Firebase Console (izinkan user membaca/menulis dokumennya sendiri di users/{uid}/backtests).",
      "unavailable": "Server cloud sedang tidak bisa dijangkau. Coba lagi.",
      "unauthenticated": "Kamu belum masuk. Silakan login dulu."
    };
    return map[code] || (err && err.message) || "Terjadi kesalahan. Coba lagi.";
  }
  function updateAuthUI(user){
    const loggedOut = el("authLoggedOut");
    const loggedIn = el("authLoggedIn");
    const btn = el("authBtn");
    const label = el("authLabel");
    if (user){
      loggedOut.classList.add("hidden");
      loggedIn.classList.remove("hidden");
      btn.classList.add("logged-in");
      btn.title = user.email || user.displayName || "Akun";
      const name = user.displayName || (user.email ? user.email.split("@")[0] : "Trader");
      label.textContent = " " + name;
      el("authUserName").textContent = user.displayName || name;
      el("authUserEmail").textContent = user.email || "";
    } else {
      loggedOut.classList.remove("hidden");
      loggedIn.classList.add("hidden");
      btn.classList.remove("logged-in");
      btn.title = "Masuk";
      label.textContent = " Masuk";
    }
  }
  if (fbAuth){
    fbAuth.onAuthStateChanged((user) => { updateAuthUI(user); switchDrawAccount(user); onAuthChangedForMode(user); });
  }
  el("authBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = el("authPopover");
    const willOpen = pop.classList.contains("hidden");
    closeAllPopovers("authPopover");
    if (willOpen) authClearError();
    pop.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    const pop = el("authPopover");
    if (pop.classList.contains("hidden")) return;
    if (e.target.closest("#authPopover") || e.target.closest("#authBtn")) return;
    pop.classList.add("hidden");
  });
  el("authGoogleBtn").addEventListener("click", () => {
    if (!fbAuth){ authShowError("Login belum siap — cek koneksi internet lalu muat ulang halaman."); return; }
    authClearError();
    const provider = new firebase.auth.GoogleAuthProvider();
    fbAuth.signInWithPopup(provider)
      .then(() => { el("authPopover").classList.add("hidden"); })
      .catch((err) => { if (err.code !== "auth/popup-closed-by-user" && err.code !== "auth/cancelled-popup-request") authShowError(authTranslateError(err)); });
  });
  el("authSignInBtn").addEventListener("click", () => {
    if (!fbAuth){ authShowError("Login belum siap — cek koneksi internet lalu muat ulang halaman."); return; }
    const email = el("authEmail").value.trim();
    const pw = el("authPassword").value;
    if (!email || !pw){ authShowError("Isi email dan kata sandi dulu."); return; }
    authClearError();
    fbAuth.signInWithEmailAndPassword(email, pw)
      .then(() => { el("authPopover").classList.add("hidden"); el("authEmail").value=""; el("authPassword").value=""; })
      .catch((err) => authShowError(authTranslateError(err)));
  });
  el("authSignUpBtn").addEventListener("click", () => {
    if (!fbAuth){ authShowError("Login belum siap — cek koneksi internet lalu muat ulang halaman."); return; }
    const email = el("authEmail").value.trim();
    const pw = el("authPassword").value;
    if (!email || !pw){ authShowError("Isi email dan kata sandi dulu."); return; }
    if (pw.length < 6){ authShowError("Kata sandi minimal 6 karakter."); return; }
    authClearError();
    fbAuth.createUserWithEmailAndPassword(email, pw)
      .then(() => { el("authPopover").classList.add("hidden"); el("authEmail").value=""; el("authPassword").value=""; })
      .catch((err) => authShowError(authTranslateError(err)));
  });
  el("authSignOutBtn").addEventListener("click", () => {
    if (!fbAuth) return;
    fbAuth.signOut().then(() => { el("authPopover").classList.add("hidden"); });
  });
  [el("authEmail"), el("authPassword")].forEach(inp => {
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") el("authSignInBtn").click(); });
  });

  let fbDb = null;
  if (fbAuth && typeof firebase !== "undefined" && firebase.firestore){
    try{ fbDb = firebase.firestore(); }catch(err){ console.error("Firestore gagal diinisialisasi:", err); }
  }

  const chartCanvas = el("chart");
  const ctx = chartCanvas.getContext("2d");
  const themeVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  /* ============================================================
     MODERN ICON SET — replaces emoji glyphs with clean inline SVG
     (stroke-based, currentColor, lucide-style). Only the icons
     change here; labels/text/behavior stay exactly as before.
     ============================================================ */
  const ICONS = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    source: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    pulse: '<path d="M3 12h4l3 8 4-16 3 8h4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
    link: '<path d="M9 15 15 9"/><path d="M11 6l1-1a4 4 0 0 1 6 6l-1 1"/><path d="M13 18l-1 1a4 4 0 0 1-6-6l1-1"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>',
    candlestick: '<rect x="4" y="8" width="4" height="8" rx="1"/><path d="M6 4v4M6 16v4"/><rect x="14" y="4" width="4" height="10" rx="1"/><path d="M16 2v2M16 14v2"/>',
    linechart: '<path d="M3 17l5-5 4 4 8-9"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.1M6.5 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    cursor: '<path d="M4 3l7 17 2-7 7-2-16-8Z"/>',
    trendline: '<path d="M4 20 20 4"/>',
    hline: '<path d="M4 12h16"/>',
    rect: '<rect x="4" y="7" width="16" height="10" rx="1"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevronup: '<path d="M6 15l6-6 6 6"/>',
    chevrondown: '<path d="M6 9l6 6 6-6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 0 1-.7-8.94A5.5 5.5 0 0 1 17.2 8.06 4 4 0 0 1 17 18H7Z"/>',
    google: '<path d="M21.35 11.1h-9.17v2.98h5.24c-.23 1.4-1.6 4.1-5.24 4.1-3.15 0-5.72-2.6-5.72-5.8s2.57-5.8 5.72-5.8c1.8 0 3 .77 3.68 1.43l2.5-2.42C16.9 3.99 14.7 3 12.18 3 7.13 3 3 7.03 3 12s4.13 9 9.18 9c5.3 0 8.82-3.72 8.82-8.96 0-.6-.07-1.06-.15-1.94Z"/>',
    grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
    skipback: '<path d="M19 20 9 12l10-8v16Z"/><path d="M5 19V5"/>',
    play: '<path d="M7 5v14l12-7Z"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
    skipforward: '<path d="M5 4l10 8-10 8V4Z"/><path d="M19 5v14"/>',
    rotateccw: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v6h6"/>',
    ray: '<path d="M4 19 21 5"/><circle cx="4" cy="19" r="1.8"/>',
    extendedline: '<path d="M2 21 22 3"/><circle cx="9" cy="15" r="1.5"/><circle cx="15" cy="9.6" r="1.5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    layers: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="M3 13l9 5 9-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.5-1.9-.3-1 .4-2.1 1.5-2.1H17a4 4 0 0 0 4-4c0-5-4-10-9-10Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7"/><path d="M12 17h.01"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v6h6"/><path d="M12 8v5l3 2"/>',
    trendingup: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    barchart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 19h16"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.6 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.6 1Z"/>'
  };
  function iconSvg(name, size){
    size = size || 16;
    const p = ICONS[name];
    if (!p) return "";
    return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  }
  function mountIcons(){
    document.querySelectorAll("[data-icon]").forEach(node => {
      const name = node.getAttribute("data-icon");
      const size = node.getAttribute("data-icon-size") || 16;
      node.innerHTML = iconSvg(name, size);
    });
  }


  function fmtPrice(v, digits){
    if (v === undefined || v === null || isNaN(v)) return "-";
    if (digits === undefined) digits = 2;
    return v.toLocaleString("id-ID", {minimumFractionDigits:digits, maximumFractionDigits:digits});
  }
  function fmtMoney(v){
    if (v === undefined || v === null || isNaN(v)) return "$0.00";
    const sign = v < 0 ? "-" : "";
    return sign + "$" + Math.abs(v).toLocaleString("id-ID", {minimumFractionDigits:2, maximumFractionDigits:2});
  }

  /* ============================================================
     DATE HELPERS (tampil dalam WIB = UTC+7, sesuai script python)
     ============================================================ */
  const BULAN_ID = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
  /* Zona waktu tampilan: bawaan Pontianak (WIB, UTC+7); bisa diganti dari menu AL-HAZA > Waktu. */
  const TZ_KEY = "alhaza_timezone_v1";
  const TZ_DEFAULT = "Asia/Pontianak";
  function validTz(tz){ try{ new Intl.DateTimeFormat("id-ID", { timeZone: tz }); return true; }catch(err){ return false; } }
  function loadTz(){
    try{ const v = localStorage.getItem(TZ_KEY); if (v && validTz(v)) return v; }catch(err){ /* ignore */ }
    return TZ_DEFAULT;
  }
  let displayTz = loadTz();
  const tzFmtCache = {};
  function tzFormatter(tz){
    return tzFmtCache[tz] || (tzFmtCache[tz] = new Intl.DateTimeFormat("id-ID", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
      hour: "2-digit", minute: "2-digit", timeZoneName: "short" }));
  }
  function tzParts(unixSeconds, tz){
    const o = {};
    tzFormatter(tz || displayTz).formatToParts(new Date(unixSeconds * 1000)).forEach(p => { o[p.type] = p.value; });
    return { day:+o.day, month:+o.month - 1, year:+o.year, hh:String(o.hour).padStart(2,"0"), mm:String(o.minute).padStart(2,"0"), name:o.timeZoneName || "" };
  }
  function tzOffsetSeconds(unixSeconds, tz){
    const p = tzParts(unixSeconds, tz);
    return Date.UTC(p.year, p.month, p.day, +p.hh, +p.mm) / 1000 - Math.floor(unixSeconds / 60) * 60;
  }
  // 00:00 pada tanggal kalender (y, m = 1..12, d) di zona tampilan -> epoch detik
  function zonedMidnightToEpoch(y, m, d, tz){
    const guess = Date.UTC(y, m - 1, d) / 1000;
    let t = guess - tzOffsetSeconds(guess, tz);
    t = guess - tzOffsetSeconds(t, tz);
    return t;
  }
  function fmtDateShort(unixSeconds){
    if (!unixSeconds) return "—";
    const p = tzParts(unixSeconds);
    return `${p.day} ${BULAN_ID[p.month]}, ${p.hh}:${p.mm}`;
  }
  function fmtDateFull(unixSeconds){
    const p = tzParts(unixSeconds);
    return `${p.day} ${BULAN_ID[p.month]} ${p.year}, ${p.hh}:${p.mm} ${p.name}`;
  }
  // Label waktu crosshair (ala TradingView): intraday "Sab 14 Des '26  23:04", D1/W1 "Sab 14 Des '26", MN "Des 2026"
  const tzWdCache = {};
  function fmtCrosshairTime(unixSeconds, tf){
    const tz = displayTz;
    const f = tzWdCache[tz] || (tzWdCache[tz] = new Intl.DateTimeFormat("id-ID", {
      timeZone: tz, weekday: "short", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }));
    const o = {};
    f.formatToParts(new Date(unixSeconds * 1000)).forEach(p => { o[p.type] = p.value; });
    const mon = BULAN_ID[(+o.month || 1) - 1];
    if (tf === "MN") return `${mon} ${o.year}`;
    const base = `${String(o.weekday || "").replace(".", "")} ${+o.day} ${mon} '${String(o.year).slice(-2)}`;
    if (tf === "D1" || tf === "W1") return base;
    return `${base}  ${String(o.hour).padStart(2, "0")}:${String(o.minute).padStart(2, "0")}`;
  }
  function fmtAxisTime(unixSeconds, tf){
    if (!unixSeconds) return "—";
    const p = tzParts(unixSeconds);
    if (tf === "MN") return `${BULAN_ID[p.month]} ${p.year}`;
    if (tf === "D1" || tf === "W1") return `${p.day} ${BULAN_ID[p.month]} ${p.year}`;
    return `${p.day} ${BULAN_ID[p.month]}, ${p.hh}:${p.mm}`;
  }

  /* ============================================================
     SYMBOL / CONTRACT SPECS (dipakai untuk hitung P/L & jumlah desimal)
     ============================================================ */
  function getSpec(symbol){
    const s = (symbol || "").toUpperCase();
    if (s.startsWith("XAU")) return { contractSize:100, digits:2, pip:0.1 };
    if (s.startsWith("XAG")) return { contractSize:5000, digits:3, pip:0.01 };
    if (s.startsWith("BTC")) return { contractSize:1, digits:2, pip:1 };
    if (s.startsWith("ETH")) return { contractSize:1, digits:2, pip:0.1 };
    if (s.startsWith("US30") || s.startsWith("NAS") || s.startsWith("SPX")) return { contractSize:1, digits:2, pip:1 };
    if (/JPY/.test(s)) return { contractSize:100000, digits:3, pip:0.01 };
    return { contractSize:100000, digits:5, pip:0.0001 }; // default forex
  }

  /* ============================================================
     TRADING ENGINE STATE
     ============================================================ */
  let account = { balance: 10000 };
  let positions = [];       // open positions
  let pendingOrders = [];   // pending limit/stop orders
  let history = [];         // closed positions
  let nextOrderId = 1;
  let currentTermTab = "positions";

  function calcPnL(pos, price){
    if (price === undefined || price === null || isNaN(price)) return 0;
    const spec = getSpec(pos.symbol);
    const diff = pos.type === "buy" ? (price - pos.openPrice) : (pos.openPrice - price);
    return diff * spec.contractSize * pos.volume;
  }

  /* ---------- jam replay & helper pencarian (dipakai engine order + replay sub-bar M1) ---------- */
  function lowerBound(arr, x, lo, hi){ while (lo < hi){ const mid = (lo + hi) >> 1; if (arr[mid] < x) lo = mid + 1; else hi = mid; } return lo; }
  function upperBound(arr, x, lo, hi){ while (lo < hi){ const mid = (lo + hi) >> 1; if (arr[mid] <= x) lo = mid + 1; else hi = mid; } return lo; }
  function getM1(symbol){ const l = library[symbol]; return l && l.M1 && l.M1.n > 0 ? l.M1 : null; }
  // candle yang sedang terbentuk di mode sub-bar (OHLC dari M1 yang sudah tampil saja); null di luar mode itu
  function subLive(scr){ return scr && scr.replay.active && scr.replay.sub ? scr.replay.live : null; }
  function scrForSymbol(sym){
    return screens.find(s => s.symbol === sym && s.replay.active) || screens.find(s => s.symbol === sym) || null;
  }

  function currentPriceOf(scr){
    if (!scr || !scr.symbol || !library[scr.symbol] || !library[scr.symbol][scr.timeframe]) return null;
    const d = library[scr.symbol][scr.timeframe];
    const lv = subLive(scr);
    if (lv) return lv.c;
    const idx = scr.replay.active ? scr.replay.index : d.n - 1;
    return d.close[idx];
  }

  // "Sekarang" menurut layar: waktu candle M1 terakhir (mode sub-bar) atau waktu candle terakhir yang tampil.
  function replayTimeOf(scr){
    if (!scr || !scr.symbol || !library[scr.symbol] || !library[scr.symbol][scr.timeframe]) return null;
    const d = library[scr.symbol][scr.timeframe];
    if (scr.replay.active && scr.replay.sub && scr.replay.m1 >= 0){
      const m = getM1(scr.symbol);
      if (m) return m.time[scr.replay.m1];
    }
    return d.time[scr.replay.active ? scr.replay.index : d.n - 1];
  }

  // Harga live posisi: ikut layar replay milik simbolnya, kalau tidak ada pakai candle terakhir.
  function priceForPosition(p){
    const scr = scrForSymbol(p.symbol);
    if (scr){
      const price = currentPriceOf(scr);
      if (price !== null) return price;
    }
    const l = library[p.symbol];
    const tf = l && TF_ORDER.find(t => l[t]);
    if (tf) return l[tf].close[l[tf].n - 1];
    return p.openPrice;
  }

  function closePosition(p, price, time, reason){
    p.status = "closed";
    p.closePrice = price;
    p.closeTime = time;
    p.closeReason = reason || "MANUAL";
    p.pnl = calcPnL(p, price);
    p.pointsMoved = p.type === "buy" ? (price - p.openPrice) : (p.openPrice - price);
    const risk = p.slAtOpen != null ? Math.abs(p.openPrice - p.slAtOpen) : 0;
    p.rMultiple = risk > 0 ? p.pointsMoved / risk : null;
    account.balance += p.pnl;
    history.push(p);
    positions = positions.filter(x => x !== p);
  }

  function closeTimeFor(p){
    const t = replayTimeOf(scrForSymbol(p.symbol));
    return t != null ? t : (p.__lastBarTime || Date.now()/1000);
  }

  function manualClosePosition(id){
    const p = positions.find(x => x.id === id);
    if (!p) return;
    closePosition(p, priceForPosition(p), closeTimeFor(p), "MANUAL");
    refreshTradingUI();
  }

  function closeAllPositions(){
    if (positions.length === 0) return;
    [...positions].forEach(p => closePosition(p, priceForPosition(p), closeTimeFor(p), "MANUAL"));
    refreshTradingUI();
  }

  function cancelPendingOrder(id){
    const o = pendingOrders.find(x => x.id === id);
    if (o) o.status = "cancelled";
    pendingOrders = pendingOrders.filter(x => x.status === "pending");
    refreshTradingUI();
  }

  // Order & posisi milik SIMBOL (bukan satu timeframe), supaya tetap konsisten saat timeframe
  // diganti dan saat replay memproses candle M1. bar = {h, l, t}.
  function processBar(symbol, bar){
    pendingOrders.filter(o => o.status === "pending" && o.symbol === symbol && bar.t > o.createdTime).forEach(o => {
      const t = o.type;
      const hit = (t === "buy_limit" && bar.l <= o.price) || (t === "sell_limit" && bar.h >= o.price) ||
                  (t === "buy_stop" && bar.h >= o.price) || (t === "sell_stop" && bar.l <= o.price);
      if (!hit) return;
      o.status = "triggered";
      positions.push({
        id: nextOrderId++, symbol, timeframe: o.timeframe, type: t.startsWith("buy") ? "buy" : "sell",
        volume: o.volume, openPrice: o.price, openTime: bar.t, sl: o.sl, tp: o.tp, slAtOpen: o.sl, tpAtOpen: o.tp,
        status: "open", fromPending: true, __lastBarTime: bar.t, __openedAt: performance.now()
      });
    });
    pendingOrders = pendingOrders.filter(o => o.status === "pending");

    positions.filter(p => p.status === "open" && p.symbol === symbol).forEach(p => {
      // jangan proses candle yang sudah lewat sebelum posisi dibuka (mis. setelah scrub mundur)
      if (bar.t < p.openTime || (bar.t === p.openTime && !p.fromPending)) return;
      p.__lastBarTime = bar.t;
      let hitPrice = null, reason = null;
      if (p.type === "buy"){
        if (p.sl != null && bar.l <= p.sl){ hitPrice = p.sl; reason = "SL"; }
        else if (p.tp != null && bar.h >= p.tp){ hitPrice = p.tp; reason = "TP"; }
      } else {
        if (p.sl != null && bar.h >= p.sl){ hitPrice = p.sl; reason = "SL"; }
        else if (p.tp != null && bar.l <= p.tp){ hitPrice = p.tp; reason = "TP"; }
      }
      if (hitPrice != null) closePosition(p, hitPrice, bar.t, reason);
    });
  }

  function hasWork(symbol){
    return pendingOrders.some(o => o.status === "pending" && o.symbol === symbol) ||
           positions.some(p => p.status === "open" && p.symbol === symbol);
  }

  // Memproses candle (fromIdx, toIdx] satu per satu agar tidak ada SL/TP yang terlewat.
  function processBarsForward(symbol, timeframe, fromIdx, toIdx){
    const d = library[symbol] && library[symbol][timeframe];
    if (!d) return;
    const last = Math.min(toIdx, d.n - 1);
    for (let i = Math.max(0, fromIdx + 1); i <= last && hasWork(symbol); i++){
      processBar(symbol, { h:d.high[i], l:d.low[i], t:d.time[i] });
    }
  }
  function processM1Forward(symbol, fromIdx, toIdx){
    const m = getM1(symbol);
    if (!m) return;
    const last = Math.min(toIdx, m.n - 1);
    for (let i = Math.max(0, fromIdx + 1); i <= last && hasWork(symbol); i++){
      processBar(symbol, { h:m.high[i], l:m.low[i], t:m.time[i] });
    }
  }

  // Briefly keeps re-drawing the chart so the "just opened" pulse animation on a fresh
  // position actually animates, instead of only showing a single static frame.
  function pulseAnimation(durationMs){
    const t0 = performance.now();
    function step(){
      requestDraw();
      if (performance.now() - t0 < durationMs) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ============================================================
     DRAFT ORDER: pressing BELI/JUAL no longer fires instantly — it opens
     a draggable preview (entry/SL/TP lines + on-chart ticket) that the
     user confirms with KIRIM or discards with ✕ / Esc.
     ============================================================ */
  function fmtPoin(v){
    if (v === undefined || v === null || isNaN(v)) return "-";
    return Math.abs(v).toLocaleString("id-ID", {minimumFractionDigits:0, maximumFractionDigits:2});
  }

  function startDraftOrder(type){
    if (appMode === "view"){ toast("Pilih MODE dulu untuk membuka Buy / Sell."); return; }
    const scr = getActiveScreen();
    if (!scr || !scr.symbol){ alert("Pilih pair terlebih dahulu di tab PAIRS."); return; }
    const price = currentPriceOf(scr);
    const spec = getSpec(scr.symbol);
    const spread = spec.pip * 2;
    const entry = type === "buy" ? price + spread/2 : price - spread/2;
    const vol = Math.max(0.01, parseFloat(el("volInput").value) || 0.01);

    const autoSL = el("autoSlChk").checked;
    let sl = null, tp = null, linked = false;
    const rr = Math.max(0.01, parseFloat(el("rrInput").value) || 1);

    if (autoSL){
      const slPts = Math.max(0.00001, parseFloat(el("slPointsInput").value) || 0);
      sl = type === "buy" ? entry - slPts : entry + slPts;
      tp = type === "buy" ? entry + slPts*rr : entry - slPts*rr;
      linked = true;
    } else {
      sl = el("slInput").value ? parseFloat(el("slInput").value) : null;
      tp = el("tpInput").value ? parseFloat(el("tpInput").value) : null;
    }

    draftOrder = { kind:"market", type, symbol: scr.symbol, timeframe: scr.timeframe, entryPrice: entry, sl, tp, volume: vol, linked, rr };
    el("dtQty").value = vol.toFixed(2);
    updateDraftTicketLabel();
    requestDraw();
  }

  // Pending order: same draggable draft-preview flow as market orders, but the "entry"
  // line becomes the pending order's trigger price and is itself draggable.
  function startDraftPending(){
    if (appMode === "view"){ toast("Pilih MODE dulu untuk membuka Buy / Sell."); return; }
    const scr = getActiveScreen();
    if (!scr || !scr.symbol){ alert("Pilih pair terlebih dahulu di tab PAIRS."); return; }
    const curPrice = currentPriceOf(scr);
    const pendingType = el("pendingType").value; // buy_limit | sell_limit | buy_stop | sell_stop
    const type = pendingType.startsWith("buy") ? "buy" : "sell";
    const spec = getSpec(scr.symbol);
    let entry = parseFloat(el("pendingPrice").value);
    if (!entry || isNaN(entry)){
      const off = spec.pip * 50;
      entry = pendingType === "buy_limit" ? curPrice - off
            : pendingType === "sell_limit" ? curPrice + off
            : pendingType === "buy_stop" ? curPrice + off
            : curPrice - off;
    }
    const vol = Math.max(0.01, parseFloat(el("volInput").value) || 0.01);
    const autoSL = el("autoSlChk").checked;
    let sl = null, tp = null, linked = false;
    const rr = Math.max(0.01, parseFloat(el("rrInput").value) || 1);
    if (autoSL){
      const slPts = Math.max(0.00001, parseFloat(el("slPointsInput").value) || 0);
      sl = type === "buy" ? entry - slPts : entry + slPts;
      tp = type === "buy" ? entry + slPts*rr : entry - slPts*rr;
      linked = true;
    } else {
      sl = el("slInput").value ? parseFloat(el("slInput").value) : null;
      tp = el("tpInput").value ? parseFloat(el("tpInput").value) : null;
    }
    draftOrder = { kind:"pending", pendingType, type, symbol: scr.symbol, timeframe: scr.timeframe,
      entryPrice: entry, sl, tp, volume: vol, linked, rr };
    el("dtQty").value = vol.toFixed(2);
    updateDraftTicketLabel();
    requestDraw();
  }

  function updateTpReadout(){
    const slPts = Math.max(0, parseFloat(el("slPointsInput").value) || 0);
    const rr = Math.max(0, parseFloat(el("rrInput").value) || 0);
    el("tpPointsReadout").textContent = fmtPoin(slPts * rr);
  }

  function updateDraftEntry(newPrice){
    if (!draftOrder || draftOrder.kind !== "pending") return;
    const spec = getSpec(draftOrder.symbol);
    const oldEntry = draftOrder.entryPrice;
    const delta = newPrice - oldEntry;
    draftOrder.entryPrice = newPrice;
    if (draftOrder.linked){
      const slPts = Math.max(0.00001, parseFloat(el("slPointsInput").value) || 0);
      const rr = draftOrder.rr || Math.max(0.01, parseFloat(el("rrInput").value) || 1);
      draftOrder.sl = draftOrder.type === "buy" ? newPrice - slPts : newPrice + slPts;
      draftOrder.tp = draftOrder.type === "buy" ? newPrice + slPts*rr : newPrice - slPts*rr;
    } else {
      if (draftOrder.sl != null) draftOrder.sl += delta;
      if (draftOrder.tp != null) draftOrder.tp += delta;
      if (draftOrder.sl != null) el("slInput").value = draftOrder.sl.toFixed(spec.digits);
      if (draftOrder.tp != null) el("tpInput").value = draftOrder.tp.toFixed(spec.digits);
    }
    el("pendingPrice").value = newPrice.toFixed(spec.digits);
    updateDraftTicketLabel();
  }

  function updateDraftSL(newPrice){
    if (!draftOrder) return;
    const entry = draftOrder.entryPrice;
    if (draftOrder.type === "buy" && newPrice >= entry) newPrice = entry - 0.00001;
    if (draftOrder.type === "sell" && newPrice <= entry) newPrice = entry + 0.00001;
    draftOrder.sl = newPrice;
    const slPts = Math.abs(entry - newPrice);
    if (draftOrder.linked){
      const rr = draftOrder.rr || 2;
      draftOrder.tp = draftOrder.type === "buy" ? entry + slPts*rr : entry - slPts*rr;
      el("slPointsInput").value = slPts.toFixed(2);
      updateTpReadout();
    } else {
      el("slInput").value = newPrice.toFixed(getSpec(draftOrder.symbol).digits);
    }
    updateDraftTicketLabel();
  }

  function updateDraftTP(newPrice){
    if (!draftOrder) return;
    const entry = draftOrder.entryPrice;
    if (draftOrder.type === "buy" && newPrice <= entry) newPrice = entry + 0.00001;
    if (draftOrder.type === "sell" && newPrice >= entry) newPrice = entry - 0.00001;
    draftOrder.tp = newPrice;
    const tpPts = Math.abs(entry - newPrice);
    if (draftOrder.linked){
      const rr = draftOrder.rr || 2;
      const slPts = tpPts / rr;
      draftOrder.sl = draftOrder.type === "buy" ? entry - slPts : entry + slPts;
      el("slPointsInput").value = slPts.toFixed(2);
      updateTpReadout();
    } else {
      el("tpInput").value = newPrice.toFixed(getSpec(draftOrder.symbol).digits);
    }
    updateDraftTicketLabel();
  }

  function updateDraftTicketLabel(){
    const bar = el("draftTicketBar");
    if (!draftOrder){ bar.classList.add("hidden"); return; }
    bar.classList.remove("hidden");
    bar.classList.toggle("dt-buy", draftOrder.type === "buy");
    bar.classList.toggle("dt-sell", draftOrder.type === "sell");
    const spec = getSpec(draftOrder.symbol);
    const entry = draftOrder.entryPrice;
    const slPts = draftOrder.sl != null ? Math.abs(entry - draftOrder.sl) : null;
    const tpPts = draftOrder.tp != null ? Math.abs(entry - draftOrder.tp) : null;
    const rrTxt = (slPts != null && tpPts != null && slPts > 0) ? (tpPts/slPts).toFixed(1) : "-";
    const kindTxt = draftOrder.kind === "pending" ? draftOrder.pendingType.toUpperCase().replace("_"," ") : (draftOrder.type === "buy" ? "BUY" : "SELL");
    const parts = [kindTxt + " " + fmtPrice(entry, spec.digits)];
    if (slPts != null) parts.push("SL " + fmtPoin(slPts) + " poin");
    if (tpPts != null) parts.push("TP " + fmtPoin(tpPts) + " poin");
    parts.push("R/R 1:" + rrTxt);
    el("dtLabel").textContent = parts.join(" · ");
    el("dtSend").textContent = draftOrder.kind === "pending" ? "PASANG" : "KIRIM";
    el("dtAddSl").classList.toggle("hidden", draftOrder.sl != null);
    el("dtAddTp").classList.toggle("hidden", draftOrder.tp != null);
  }

  function sendDraftOrder(){
    if (!draftOrder) return;
    const scr = getActiveScreen();
    if (!scr || scr.symbol !== draftOrder.symbol || scr.timeframe !== draftOrder.timeframe){
      alert("Pindah dulu ke chart pair yang sama dengan draft order ini."); return;
    }
    const nowT = replayTimeOf(scr);
    const entry = draftOrder.entryPrice;

    if (draftOrder.sl != null){
      if (draftOrder.type === "buy" && draftOrder.sl >= entry){ alert("SL untuk BUY harus di bawah harga entry."); return; }
      if (draftOrder.type === "sell" && draftOrder.sl <= entry){ alert("SL untuk SELL harus di atas harga entry."); return; }
    }
    if (draftOrder.tp != null){
      if (draftOrder.type === "buy" && draftOrder.tp <= entry){ alert("TP untuk BUY harus di atas harga entry."); return; }
      if (draftOrder.type === "sell" && draftOrder.tp >= entry){ alert("TP untuk SELL harus di bawah harga entry."); return; }
    }

    const vol = Math.max(0.01, parseFloat(el("dtQty").value) || draftOrder.volume);

    if (draftOrder.kind === "pending"){
      pendingOrders.push({
        id: nextOrderId++, symbol: draftOrder.symbol, timeframe: draftOrder.timeframe,
        type: draftOrder.pendingType, volume: vol, price: entry, sl: draftOrder.sl, tp: draftOrder.tp,
        status: "pending", createdTime: nowT
      });
    } else {
      positions.push({
        id: nextOrderId++, symbol: draftOrder.symbol, timeframe: draftOrder.timeframe, type: draftOrder.type,
        volume: vol, openPrice: entry, openTime: nowT, slAtOpen: draftOrder.sl, tpAtOpen: draftOrder.tp,
        sl: draftOrder.sl, tp: draftOrder.tp, status: "open", __lastBarTime: nowT, __openedAt: performance.now()
      });
      pulseAnimation(850);
    }
    draftOrder = null;
    el("slInput").value = ""; el("tpInput").value = ""; el("pendingPrice").value = "";
    updateDraftTicketLabel();
    refreshTradingUI();
  }

  function cancelDraftOrder(){
    draftOrder = null;
    updateDraftTicketLabel();
    requestDraw();
  }

  el("buyBtn").addEventListener("click", () => startDraftOrder("buy"));
  el("sellBtn").addEventListener("click", () => startDraftOrder("sell"));
  el("dtSend").addEventListener("click", sendDraftOrder);
  el("dtCancel").addEventListener("click", cancelDraftOrder);
  function addDraftLevel(kind){
    if (!draftOrder) return;
    const spec = getSpec(draftOrder.symbol);
    const pts = Math.max(0.00001, parseFloat(el("slPointsInput").value) || spec.pip * 50);
    const rr = Math.max(0.01, parseFloat(el("rrInput").value) || 1);
    const e = draftOrder.entryPrice, buy = draftOrder.type === "buy";
    if (kind === "sl"){ draftOrder.sl = buy ? e - pts : e + pts; el("slInput").value = draftOrder.sl.toFixed(spec.digits); }
    else { draftOrder.tp = buy ? e + pts*rr : e - pts*rr; el("tpInput").value = draftOrder.tp.toFixed(spec.digits); }
    updateDraftTicketLabel();
    requestDraw();
  }
  el("dtAddSl").addEventListener("click", () => addDraftLevel("sl"));
  el("dtAddTp").addEventListener("click", () => addDraftLevel("tp"));
  el("dtQty").addEventListener("change", () => {
    const v = Math.max(0.01, parseFloat(el("dtQty").value) || 0.01);
    el("dtQty").value = v.toFixed(2);
    el("volInput").value = v.toFixed(2);
    if (draftOrder) draftOrder.volume = v;
  });

  /* ---------- Atur SL/TP settings (points + R/R lock) ---------- */
  el("autoSlChk").addEventListener("change", () => {
    if (draftOrder) draftOrder.linked = el("autoSlChk").checked;
    updateDraftTicketLabel();
  });
  el("slPointsInput").addEventListener("input", () => {
    updateTpReadout();
    if (draftOrder && draftOrder.linked){
      const slPts = Math.max(0.00001, parseFloat(el("slPointsInput").value) || 0);
      const rr = Math.max(0.01, parseFloat(el("rrInput").value) || 1);
      const entry = draftOrder.entryPrice;
      draftOrder.rr = rr;
      draftOrder.sl = draftOrder.type === "buy" ? entry - slPts : entry + slPts;
      draftOrder.tp = draftOrder.type === "buy" ? entry + slPts*rr : entry - slPts*rr;
      updateDraftTicketLabel();
      requestDraw();
    }
  });
  el("rrInput").addEventListener("input", () => {
    updateTpReadout();
    if (draftOrder && draftOrder.linked && draftOrder.sl != null){
      const rr = Math.max(0.01, parseFloat(el("rrInput").value) || 1);
      const entry = draftOrder.entryPrice;
      const slPts = Math.abs(entry - draftOrder.sl);
      draftOrder.rr = rr;
      draftOrder.tp = draftOrder.type === "buy" ? entry + slPts*rr : entry - slPts*rr;
      updateDraftTicketLabel();
      requestDraw();
    }
  });
  updateTpReadout();

  el("placePendingBtn").addEventListener("click", startDraftPending);

  el("editBalanceBtn").addEventListener("click", () => {
    const val = prompt("Masukkan saldo awal baru (USD):", account.balance.toFixed(2));
    if (val !== null && !isNaN(parseFloat(val))){
      account.balance = parseFloat(val);
      refreshTradingUI();
    }
  });

  el("pickPriceBtn").addEventListener("click", () => {
    pendingPickMode = !pendingPickMode;
    el("pickPriceBtn").classList.toggle("active", pendingPickMode);
    chartCanvas.classList.toggle("picking", pendingPickMode);
  });

  /* ---------- pending popover (top bar) ---------- */
  el("pendingToggleBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = el("pendingPopover");
    const willOpen = pop.classList.contains("hidden");
    closeAllPopovers("pendingPopover");
    pop.classList.toggle("hidden");
    el("pendingToggleBtn").classList.toggle("active", willOpen);
  });
  document.addEventListener("click", (e) => {
    const pop = el("pendingPopover");
    if (pop.classList.contains("hidden")) return;
    if (e.target.closest("#pendingPopover") || e.target.closest("#pendingToggleBtn")) return;
    pop.classList.add("hidden");
    el("pendingToggleBtn").classList.remove("active");
  });

  /* ============================================================
     MENU SIDEBAR (klik logo AL-HAZA): Data · Tampilan · Waktu · Bantuan
     ============================================================ */
  let menuSection = "data", menuCloseTimer = null;
  function isMenuOpen(){ return !el("menuDrawer").classList.contains("hidden"); }
  function showMenuSection(name){
    menuSection = name;
    document.querySelectorAll(".md-nav").forEach(b => b.classList.toggle("active", b.dataset.menu === name));
    document.querySelectorAll(".md-section").forEach(sec => sec.classList.toggle("hidden", sec.dataset.menuPanel !== name));
    el("menuDrawer").querySelector(".md-content").scrollTop = 0;
    if (name === "data" || name === "time") refreshMt5Status();
    if (name === "data"){ const sc = getActiveScreen(); if (!el("hcSymbol").value && sc && sc.symbol) el("hcSymbol").value = sc.symbol; }
    if (name === "time") updateTimePreview();
  }
  function openMenu(section){
    closeAllPopovers();
    clearTimeout(menuCloseTimer);
    el("menuScrim").classList.remove("hidden");
    el("menuDrawer").classList.remove("hidden");
    el("brandBtn").setAttribute("aria-expanded", "true");
    showMenuSection(section || menuSection);
    requestAnimationFrame(() => {
      el("menuScrim").classList.add("open");
      el("menuDrawer").classList.add("open");
      el("menuCloseBtn").focus();
    });
  }
  function closeMenu(){
    if (!isMenuOpen()) return;
    el("menuScrim").classList.remove("open");
    el("menuDrawer").classList.remove("open");
    el("brandBtn").setAttribute("aria-expanded", "false");
    menuCloseTimer = setTimeout(() => {
      el("menuScrim").classList.add("hidden");
      el("menuDrawer").classList.add("hidden");
    }, 270);
    el("brandBtn").focus();
  }
  function initMenu(){
    el("brandBtn").addEventListener("click", () => { if (isMenuOpen()) closeMenu(); else openMenu(); });
    el("menuCloseBtn").addEventListener("click", closeMenu);
    el("menuScrim").addEventListener("click", closeMenu);
    document.querySelectorAll(".md-nav").forEach(b => b.addEventListener("click", () => showMenuSection(b.dataset.menu)));
    el("emptyMenuBtn").addEventListener("click", () => openMenu("data"));
  }

  /* ============================================================
     WAKTU: zona tampilan (bawaan Pontianak/WIB) + jam server broker
     ============================================================ */
  const TZ_QUICK = [["WIB · Pontianak","Asia/Pontianak"],["WITA · Makassar","Asia/Makassar"],["WIT · Jayapura","Asia/Jayapura"],["UTC","UTC"]];
  const TZ_FALLBACK = ["UTC","Asia/Jakarta","Asia/Pontianak","Asia/Makassar","Asia/Jayapura","Asia/Singapore","Asia/Kuala_Lumpur","Asia/Bangkok",
    "Asia/Hong_Kong","Asia/Tokyo","Asia/Dubai","Europe/London","Europe/Paris","Europe/Berlin","America/New_York","America/Chicago",
    "America/Los_Angeles","Australia/Sydney","Pacific/Auckland"];
  const BROKER_PRESETS = [["UTC+0", 0, false], ["UTC+2 / +3 (DST AS)", 2, true], ["UTC+3", 3, false]];
  let lastStatus = null, mt5DatesInit = false;

  function allTimeZones(){
    let z = [];
    try{ z = Intl.supportedValuesOf("timeZone"); }catch(err){ /* browser lama */ }
    if (!z.length) z = TZ_FALLBACK.slice();
    if (!z.includes("UTC")) z.push("UTC");
    return z;
  }
  function fmtUtcOffset(h){
    const a = Math.abs(h), hh = Math.floor(a), mm = Math.round((a - hh) * 60);
    return "UTC" + (h < 0 ? "−" : "+") + hh + (mm ? ":" + String(mm).padStart(2, "0") : "");
  }
  function updateTzChips(){
    el("tzQuick").querySelectorAll(".wl-tf-chip").forEach(c => c.classList.toggle("loaded", c.dataset.tz === displayTz));
  }
  function updateTimePreview(){
    const now = Date.now() / 1000, p = tzParts(now);
    el("tzInfo").textContent = displayTz.replace(/_/g, " ") + " · " + p.name + " · " + fmtUtcOffset(tzOffsetSeconds(now) / 3600) + " · sekarang " + p.hh + ":" + p.mm;
  }
  function setDisplayTz(tz){
    if (!validTz(tz)) return;
    displayTz = tz;
    try{ localStorage.setItem(TZ_KEY, tz); }catch(err){ /* ignore */ }
    if (![...el("tzSelect").options].some(o => o.value === tz)){
      const o = document.createElement("option"); o.value = tz; o.textContent = tz.replace(/_/g, " "); el("tzSelect").appendChild(o);
    }
    el("tzSelect").value = tz;
    updateTzChips(); updateTimePreview();
    requestDraw(); updateReplayUI(); renderBacktestBody();
  }
  function brokerTodayIso(){ return lastStatus && lastStatus.broker_today ? lastStatus.broker_today : isoDay(Date.now()); }
  function initMt5DatesOnce(st){
    if (mt5DatesInit || !st.broker_today) return;
    mt5DatesInit = true;
    el("mt5To").value = st.broker_today;
    el("mt5From").value = addDays(st.broker_today, -30);
  }
  function renderBrokerUI(st){
    const cfg = st.settings || {};
    if (document.activeElement !== el("brokerOffset")) el("brokerOffset").value = cfg.server_utc_offset_hours;
    el("brokerModeFixed").checked = !cfg.broker_dst;
    el("brokerModeDst").checked = !!cfg.broker_dst;
    const txt = st.broker_now ? "Waktu broker sekarang: " + st.broker_now + " (" + fmtUtcOffset(st.broker_offset_now_h) + ")" : "";
    el("brokerNow").textContent = txt;
    el("mt5BrokerHint").textContent = st.broker_now ? "· jam broker, sekarang " + st.broker_now.slice(11) : "";
  }
  async function saveBrokerSettings(){
    const v = parseFloat(el("brokerOffset").value);
    if (isNaN(v) || v < -12 || v > 14){ toast("Offset harus antara -12 dan 14 jam."); return; }
    try{
      await apiJson("/settings", "POST", { server_utc_offset_hours: v, broker_dst: el("brokerModeDst").checked });
      toast("Jam broker tersimpan — berlaku untuk tarik data & impor berikutnya.");
      await refreshMt5Status();
    }catch(err){ toast(err.message); }
  }
  function initTimeSettings(){
    const sel = el("tzSelect");
    const indo = ["Asia/Pontianak","Asia/Jakarta","Asia/Makassar","Asia/Jayapura"];
    const group = (label, arr) => {
      const g = document.createElement("optgroup"); g.label = label;
      arr.forEach(z => { const o = document.createElement("option"); o.value = z; o.textContent = z.replace(/_/g, " "); g.appendChild(o); });
      sel.appendChild(g);
    };
    group("Indonesia", indo);
    group("Semua zona waktu", allTimeZones().filter(z => !indo.includes(z)));
    if (![...sel.options].some(o => o.value === displayTz)){ const o = document.createElement("option"); o.value = displayTz; o.textContent = displayTz; sel.appendChild(o); }
    sel.value = displayTz;
    sel.addEventListener("change", () => setDisplayTz(sel.value));
    TZ_QUICK.forEach(([label, tz]) => {
      const chip = document.createElement("span");
      chip.className = "wl-tf-chip"; chip.dataset.tz = tz; chip.textContent = label;
      chip.addEventListener("click", () => setDisplayTz(tz));
      el("tzQuick").appendChild(chip);
    });
    BROKER_PRESETS.forEach(([label, off, dst]) => {
      const chip = document.createElement("span");
      chip.className = "wl-tf-chip"; chip.textContent = label;
      chip.addEventListener("click", () => {
        el("brokerOffset").value = off;
        el("brokerModeDst").checked = dst; el("brokerModeFixed").checked = !dst;
      });
      el("brokerPresets").appendChild(chip);
    });
    el("brokerSaveBtn").addEventListener("click", saveBrokerSettings);
    updateTzChips(); updateTimePreview();
  }

  /* ============================================================
     MODE: Lihat (bersih) · Normal · Backtest
       - Lihat    : hanya melihat chart (tanpa Buy/Sell/Pending, akun, replay)
       - Normal   : Buy/Sell/Pending pada data terbaru
       - Backtest : replay + Buy/Sell/Pending; WAJIB akun agar hasil bisa disimpan
     Normal & Backtest punya buku trading terpisah (saldo/posisi/pending/riwayat).
     ============================================================ */
  const MODE_INFO = {
    view:     { badge:"",         title:"TAMPILAN BERSIH", sub:"Hanya melihat chart" },
    normal:   { badge:"Normal",   title:"MODE NORMAL",     sub:"Buy · Sell · Pending pada data terbaru" },
    backtest: { badge:"Backtest", title:"MODE BACKTEST",   sub:"Replay candle · hasil tersimpan ke akunmu" }
  };
  books.normal = { account, positions, pendingOrders, history };
  books.backtest = { account:{ balance:10000 }, positions:[], pendingOrders:[], history:[] };
  function stashBook(mode){ if (books[mode]) books[mode] = { account, positions, pendingOrders, history }; }
  function swapBook(mode){ const b = books[mode]; account = b.account; positions = b.positions; pendingOrders = b.pendingOrders; history = b.history; }
  function backtestHistory(){ return appMode === "backtest" ? history : books.backtest.history; }
  function isLoggedIn(){ return !!(fbAuth && fbAuth.currentUser); }

  function updateModeUI(){
    const b = el("modeBtn");
    b.classList.remove("mode-view", "mode-normal", "mode-backtest");
    b.classList.add("mode-" + appMode);
    const badge = el("modeBadge");
    badge.textContent = MODE_INFO[appMode].badge;
    badge.classList.toggle("hidden", appMode === "view");
    b.title = appMode === "view" ? "Pilih mode: Backtest / Normal" : "Mode aktif: " + MODE_INFO[appMode].badge + " — klik untuk ganti";
    el("btModeTag").textContent = appMode === "backtest" ? "REPLAY" : "NORMAL";
  }
  let fxTimer = null;
  function playModeTransition(mode){
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const fx = el("modeFx");
    fx.className = "mode-fx mfx-" + mode;
    el("modeFxTitle").textContent = MODE_INFO[mode].title;
    el("modeFxSub").textContent = MODE_INFO[mode].sub;
    void fx.offsetWidth;                       // restart animasi
    fx.classList.add("play");
    clearTimeout(fxTimer);
    fxTimer = setTimeout(() => { fx.className = "mode-fx hidden"; }, 1300);
  }
  function openModeModal(){
    el("modeStagePick").classList.remove("hidden");
    el("modeStageLogin").classList.add("hidden");
    ["modeCardBacktest","modeCardNormal"].forEach(id => el(id).classList.remove("mc-pulse"));
    el("modeCardBacktest").classList.toggle("current", appMode === "backtest");
    el("modeCardNormal").classList.toggle("current", appMode === "normal");
    el("modeViewBtn").classList.toggle("hidden", appMode === "view");
    el("modeModal").classList.remove("hidden");
    document.querySelectorAll(".mode-card").forEach(c => { c.style.animation = "none"; void c.offsetWidth; c.style.animation = ""; });
  }
  function closeModeModal(keepPending){
    el("modeModal").classList.add("hidden");
    if (!keepPending) pendingBacktestAfterLogin = false;
  }
  function showModeLogin(note){
    pendingBacktestAfterLogin = true;
    el("modeStagePick").classList.add("hidden");
    el("modeStageLogin").classList.remove("hidden");
    const n = el("modeLoginNote");
    n.textContent = note || "";
    n.classList.toggle("hidden", !note);
  }
  function applyMode(next){
    const prev = appMode;
    if (prev === next) return;
    if (prev === "backtest"){   // keluar dari backtest: akhiri replay di semua layar
      screens.forEach(s => {
        stopPlaying(s);
        const d = s.symbol && library[s.symbol] && library[s.symbol][s.timeframe];
        if (d){ resetReplayState(s); s.view.end = d.n - 1; }
      });
      setPickMode(false);
    }
    if (draftOrder){ draftOrder = null; updateDraftTicketLabel(); }
    stashBook(prev);
    appMode = next;
    document.body.dataset.mode = next;
    onDrawScopeChanged();
    if (next !== "view") swapBook(next);
    if (next === "view" && !el("wlPanelBacktest").classList.contains("hidden")) closeSidePanels();
    updateModeUI();
    const scr = getActiveScreen();
    const hasChart = !!(scr && scr.symbol);
    if (next === "backtest" && hasChart && !scr.replay.active) setPickMode(true);
    playModeTransition(next);
    refreshTradingUI(); updateReplayUI();
    if (next !== "view" && !hasChart) toast("Pilih simbol & timeframe dulu (menu AL-HAZA → Data, atau Watchlist di kanan).");
  }
  function requestMode(next){
    if (next === appMode){ closeModeModal(); return; }
    if (next === "backtest" && !isLoggedIn()){
      showModeLogin(fbAuth ? "" : "Layanan login tidak tersedia — periksa koneksi internet lalu muat ulang halaman.");
      return;
    }
    const go = () => applyMode(next);
    if (appMode === "backtest" && unsavedCount() > 0){ closeModeModal(); openExitSaveModal(go); return; }
    closeModeModal();
    go();
  }
  function onAuthChangedForMode(user){
    if (user && pendingBacktestAfterLogin){
      pendingBacktestAfterLogin = false;
      closeModeModal();
      toast("Berhasil masuk — membuka mode Backtest…");
      applyMode("backtest");
      return;
    }
    if (!user && appMode === "backtest"){
      toast("Kamu keluar dari akun — mode Backtest ditutup.");
      requestMode("view");
    }
  }
  function initModes(){
    el("modeBtn").addEventListener("click", openModeModal);
    el("modeCta").addEventListener("click", openModeModal);
    el("modeCloseBtn").addEventListener("click", () => closeModeModal());
    el("modeModal").addEventListener("click", (e) => { if (e.target === el("modeModal")) closeModeModal(); });
    [["modeCardBacktest","backtest"],["modeCardNormal","normal"]].forEach(([id, m]) => {
      el(id).addEventListener("click", () => {
        el(id).classList.add("mc-pulse");
        setTimeout(() => requestMode(m), 170);
      });
    });
    el("modeViewBtn").addEventListener("click", () => requestMode("view"));
    el("modeLoginBtn").addEventListener("click", (e) => {
      e.stopPropagation();                       // jangan sampai klik ini langsung menutup popover akun
      closeModeModal(true);
      closeAllPopovers();
      el("authPopover").classList.remove("hidden");
    });
    el("modeLoginBackBtn").addEventListener("click", () => {
      pendingBacktestAfterLogin = false;
      el("modeStageLogin").classList.add("hidden");
      el("modeStagePick").classList.remove("hidden");
    });
    updateModeUI();
  }
  // pintasan replay (hanya mode Backtest & fokus tidak di kolom isian / dialog terbuka)
  window.addEventListener("keydown", (e) => {
    if (appMode !== "backtest") return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(tag)) return;
    if (isMenuOpen() || !el("modeModal").classList.contains("hidden") || !el("exitSaveModal").classList.contains("hidden")) return;
    if (e.code === "Space"){ e.preventDefault(); el("playBtn").click(); }
    else if (e.key === "ArrowRight"){ e.preventDefault(); el("stepFwdBtn").click(); }
    else if (e.key === "ArrowLeft"){ e.preventDefault(); el("stepBackBtn").click(); }
  });
  // panel replay yang sudah digeser jangan keluar layar saat jendela diubah ukurannya
  window.addEventListener("resize", () => {
    const p = el("replayFloat"), w = el("chartWrap");
    if (p.classList.contains("hidden") || !p.style.left) return;
    p.style.left = Math.max(4, Math.min(w.clientWidth - p.offsetWidth - 4, parseFloat(p.style.left) || 4)) + "px";
    p.style.top = Math.max(4, Math.min(w.clientHeight - p.offsetHeight - 4, parseFloat(p.style.top) || 4)) + "px";
  });

  /* ---------- trade ticket / account UI ---------- */
  function updateAccountUI(){
    let floating = 0;
    positions.forEach(p => { floating += calcPnL(p, priceForPosition(p)); });
    const equity = account.balance + floating;
    el("acctBalance").textContent = fmtMoney(account.balance);
    el("acctEquity").textContent = fmtMoney(equity);
    el("acctFloating").textContent = fmtMoney(floating);
    el("acctFloating").className = floating >= 0 ? "pos" : "neg";

    el("ticketBalance").textContent = fmtMoney(account.balance);
    el("ticketEquity").textContent = fmtMoney(equity);
    const tf = el("ticketFloating");
    tf.textContent = fmtMoney(floating);
    tf.className = floating >= 0 ? "pos" : "neg";

    const openCount = positions.length + pendingOrders.filter(o=>o.status==="pending").length;
    const badge = el("backtestBadge");
    if (openCount > 0){ badge.textContent = openCount; badge.classList.remove("hidden"); }
    else { badge.classList.add("hidden"); }
  }

  function updateTicketUI(){
    const scr = getActiveScreen();
    if (!scr || !scr.symbol){
      el("ticketSymbol").textContent = "— pilih pair —";
      el("ticketBid").textContent = "-"; el("ticketAsk").textContent = "-";
      el("buyPrice").textContent = "-"; el("sellPrice").textContent = "-";
      return;
    }
    el("ticketSymbol").textContent = `${scr.symbol} · ${scr.timeframe}`;
    const price = currentPriceOf(scr);
    const spec = getSpec(scr.symbol);
    const spread = spec.pip * 2;
    const bid = price - spread/2, ask = price + spread/2;
    el("ticketBid").textContent = fmtPrice(bid, spec.digits);
    el("ticketAsk").textContent = fmtPrice(ask, spec.digits);
    el("buyPrice").textContent = fmtPrice(ask, spec.digits);
    el("sellPrice").textContent = fmtPrice(bid, spec.digits);
  }

  /* ============================================================
     BACKTEST PANEL: Posisi / Riwayat / Atur
     ============================================================ */
  let currentBtTab = "posisi";
  let showTrails = false;
  el("showTrailsChk").addEventListener("change", () => { showTrails = el("showTrailsChk").checked; requestDraw(); });

  document.querySelectorAll(".bt-subtab[data-bt]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".bt-subtab[data-bt]").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentBtTab = btn.dataset.bt;
      ["posisi","riwayat","cloud","atur"].forEach(t => el("btPanel" + t[0].toUpperCase()+t.slice(1)).classList.toggle("hidden", t !== currentBtTab));
      renderBacktestBody();
    });
  });

  function renderPosisiPanel(){
    const wrap = el("btPanelPosisi");
    let html = "";
    if (positions.length === 0){
      html += '<div class="term-empty">Belum ada posisi terbuka. Buka lewat BUY/SELL di topbar.</div>';
    } else {
      const rows = positions.map(p => {
        const price = priceForPosition(p);
        const pnl = calcPnL(p, price);
        const spec = getSpec(p.symbol);
        return `<tr>
          <td>${p.symbol} <span style="color:var(--muted)">${p.timeframe}</span></td>
          <td class="${p.type==='buy'?'tag-buy':'tag-sell'}">${p.type==='buy'?'BUY':'SELL'}</td>
          <td>${p.volume.toFixed(2)}</td>
          <td>${fmtPrice(p.openPrice, spec.digits)}</td>
          <td>${p.sl!=null?fmtPrice(p.sl, spec.digits):'-'}</td>
          <td>${p.tp!=null?fmtPrice(p.tp, spec.digits):'-'}</td>
          <td>${fmtPrice(price, spec.digits)}</td>
          <td class="${pnl>=0?'pnl-pos':'pnl-neg'}">${pnl>=0?'+':''}${pnl.toFixed(2)}</td>
          <td><button class="term-close-btn" data-close="${p.id}">Tutup</button></td>
        </tr>`;
      }).join("");
      html += `<table class="term-table"><thead><tr>
        <th>Symbol</th><th>Tipe</th><th>Lot</th><th>Entry</th><th>SL</th><th>TP</th><th>Skrg</th><th>P/L</th><th></th>
      </tr></thead><tbody>${rows}</tbody></table>`;
      html += `<button id="closeAllBtn" class="mini-btn danger">Tutup Semua Posisi (${positions.length})</button>`;
    }

    const pend = pendingOrders.filter(o => o.status === "pending");
    html += '<div class="term-subhead">Pending Order</div>';
    if (pend.length === 0){
      html += '<div class="term-empty">Tidak ada pending order.</div>';
    } else {
      const rows2 = pend.map(o => {
        const spec = getSpec(o.symbol);
        return `<tr>
          <td>${o.symbol} <span style="color:var(--muted)">${o.timeframe}</span></td>
          <td>${o.type.toUpperCase().replace("_"," ")}</td>
          <td>${o.volume.toFixed(2)}</td>
          <td>${fmtPrice(o.price, spec.digits)}</td>
          <td><button class="term-close-btn" data-cancel="${o.id}">Batalkan</button></td>
        </tr>`;
      }).join("");
      html += `<table class="term-table"><thead><tr>
        <th>Symbol</th><th>Tipe</th><th>Lot</th><th>Harga</th><th></th>
      </tr></thead><tbody>${rows2}</tbody></table>`;
    }

    wrap.innerHTML = html;
    wrap.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => manualClosePosition(parseInt(b.dataset.close,10))));
    wrap.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", () => cancelPendingOrder(parseInt(b.dataset.cancel,10))));
    const closeAll = el("closeAllBtn");
    if (closeAll) closeAll.addEventListener("click", () => {
      if (positions.length === 0) return;
      if (!confirm(`Tutup semua ${positions.length} posisi terbuka?`)) return;
      closeAllPositions();
    });
  }

  function renderRiwayatPanel(){
    const wrap = el("btPanelRiwayat");
    if (history.length === 0){
      wrap.innerHTML = '<div class="term-empty">Belum ada trade selesai. Riwayat muncul setelah posisi ditutup (TP/SL/manual).</div>';
      return;
    }
    const ordered = [...history].reverse();
    let html = `<div class="rw-head"><span>${history.length} trade selesai</span><button id="rwClearAll">Hapus semua</button></div>`;
    html += ordered.map(p => {
      const spec = getSpec(p.symbol);
      const rTxt = p.rMultiple != null ? (p.rMultiple>=0?"+":"") + p.rMultiple.toFixed(2) + "R" : (p.pnl>=0?"+":"") + "$"+Math.abs(p.pnl).toFixed(2);
      const rCls = (p.rMultiple != null ? p.rMultiple : p.pnl) >= 0 ? "pos" : "neg";
      const pip = p.pointsMoved != null ? p.pointsMoved.toFixed(1) : "-";
      const dateTxt = fmtDateShort(p.openTime).split(",")[0];
      return `<div class="rw-card">
        <span class="rw-badge ${p.type==='buy'?'buy':'sell'}">${p.type==='buy'?'BUY':'SELL'}</span>
        <div class="rw-mid">
          <div class="rw-sym">${p.symbol}<span class="rw-tf">${p.timeframe} · ${p.closeReason||'MANUAL'}</span></div>
          <div class="rw-range">${dateTxt} · ${fmtPrice(p.openPrice,spec.digits)} → ${fmtPrice(p.closePrice,spec.digits)}</div>
        </div>
        <div class="rw-right">
          <div class="rw-r ${rCls}">${rTxt}</div>
          <div class="rw-pip">${p.pnl>=0?'+':''}${pip} poin</div>
        </div>
        <button class="rw-del" data-del="${p.id}" title="Hapus dari riwayat">${iconSvg("close",12)}</button>
      </div>`;
    }).join("");
    wrap.innerHTML = html;
    wrap.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => {
      const id = parseInt(b.dataset.del,10);
      const i = history.findIndex(x => x.id === id);
      if (i !== -1) history.splice(i,1);
      renderBacktestBody(); updateSummaryUI();
    }));
    const clearBtn = el("rwClearAll");
    if (clearBtn) clearBtn.addEventListener("click", () => {
      if (!confirm("Hapus semua riwayat trade?")) return;
      history.length = 0;
      if (appMode === "backtest"){ cloudSessionDoc = null; decidedIds.clear(); }
      renderBacktestBody(); updateSummaryUI();
    });
  }

  function renderCloudPanel(){
    const wrap = el("btPanelCloud");
    const user = fbAuth && fbAuth.currentUser;
    if (!user){
      wrap.innerHTML = `<div class="cloud-login-prompt">
        <div>Masuk dulu untuk menyimpan &amp; melihat hasil backtest kamu di cloud, bisa diakses dari perangkat mana saja.</div>
        <button id="cloudLoginPromptBtn" class="place-btn">Masuk / Daftar</button>
      </div>`;
      const btn = el("cloudLoginPromptBtn");
      if (btn) btn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeAllPopovers();
        el("authPopover").classList.remove("hidden");
      });
      el("btCloudCount").textContent = "0";
      return;
    }
    if (!fbDb){
      wrap.innerHTML = '<div class="term-empty">Cloud belum siap — cek koneksi internet lalu muat ulang halaman.</div>';
      return;
    }
    wrap.innerHTML = '<div class="term-empty">Memuat riwayat cloud…</div>';
    fbDb.collection("users").doc(user.uid).collection("backtests")
      .orderBy("savedAt", "desc").limit(30).get()
      .then(snap => {
        if (currentBtTab !== "cloud") return; // user switched tabs before this resolved
        el("btCloudCount").textContent = String(snap.size);
        if (snap.empty){
          wrap.innerHTML = '<div class="term-empty">Belum ada hasil backtest yang disimpan. Klik "Simpan ke Cloud" di atas.</div>';
          return;
        }
        let html = "";
        snap.forEach(doc => {
          const d = doc.data();
          const s = d.stats || {};
          const savedAt = d.savedAt && d.savedAt.toDate ? d.savedAt.toDate() : null;
          const dateTxt = savedAt ? fmtDateFull(savedAt.getTime() / 1000) : "—";
          const totalR = typeof s.totalR === "number" ? s.totalR : 0;
          const rTxt = (totalR>=0?"+":"") + totalR.toFixed(2) + "R";
          const rCls = totalR >= 0 ? "pos" : "neg";
          const winRate = typeof s.winRate === "number" ? s.winRate.toFixed(0) : "0";
          html += `<div class="rw-card cloud-card">
            <span class="rw-badge ${totalR>=0?'buy':'sell'}">${d.symbol||"—"}</span>
            <div class="rw-mid">
              <div class="rw-sym">${d.timeframe||""} <span class="rw-tf">${d.tradeCount||0} trade · WR ${winRate}%</span></div>
              <div class="rw-range">${dateTxt}</div>
            </div>
            <div class="rw-right">
              <div class="rw-r ${rCls}">${rTxt}</div>
            </div>
            <button class="rw-del" data-clouddel="${doc.id}" title="Hapus dari cloud">${iconSvg("close",12)}</button>
          </div>`;
        });
        wrap.innerHTML = html;
        wrap.querySelectorAll("[data-clouddel]").forEach(b => b.addEventListener("click", () => {
          if (!confirm("Hapus hasil backtest ini dari cloud?")) return;
          const id = b.dataset.clouddel;
          fbDb.collection("users").doc(user.uid).collection("backtests").doc(id).delete()
            .then(() => renderCloudPanel())
            .catch(err => alert("Gagal menghapus: " + (err && err.message ? err.message : err)));
        }));
      })
      .catch(err => {
        if (currentBtTab !== "cloud") return;
        wrap.innerHTML = `<div class="term-empty">Gagal memuat riwayat cloud: ${authTranslateError(err)}</div>`;
      });
  }

  function btCloudStatus(msg, ok){
    const box = el("btCloudSaveStatus");
    box.textContent = msg;
    box.classList.remove("ok","err");
    box.classList.add(ok ? "ok" : "err", "show");
    clearTimeout(btCloudStatus._t);
    btCloudStatus._t = setTimeout(() => box.classList.remove("show"), 4000);
  }
  /* ---------- simpan hasil backtest ke cloud (dipakai tombol "Simpan ke Cloud" & dialog keluar replay) ---------- */
  const MAX_CLOUD_TRADES = 2000;     // jaga dokumen Firestore tetap jauh di bawah 1 MB
  const decidedIds = new Set();      // id trade yang sudah disimpan / sengaja tidak disimpan
  let cloudSessionDoc = null;        // {uid, id}: dokumen sesi ini; simpan berikutnya memperbarui dokumen yang sama
  function unsavedCount(){ return backtestHistory().filter(p => !decidedIds.has(p.id)).length; }
  function markHistoryDecided(){ backtestHistory().forEach(p => decidedIds.add(p.id)); }
  function tradeToCloud(p){
    return { symbol:p.symbol, timeframe:p.timeframe, type:p.type, volume:p.volume, openPrice:p.openPrice, closePrice:p.closePrice,
      openTime:p.openTime, closeTime:p.closeTime, sl:p.slAtOpen ?? null, tp:p.tpAtOpen ?? null, pnl:p.pnl,
      pointsMoved:p.pointsMoved ?? null, rMultiple:p.rMultiple ?? null, reason:p.closeReason || "MANUAL" };
  }
  // Firestore menolak undefined; angka tak hingga (mis. profit factor ∞) diganti null
  function cleanForFirestore(v){
    if (v === undefined) return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    if (Array.isArray(v)) return v.map(cleanForFirestore);
    if (v && typeof v === "object"){ const o = {}; Object.keys(v).forEach(k => { o[k] = cleanForFirestore(v[k]); }); return o; }
    return v;
  }
  async function saveBacktestToCloud(){
    const user = fbAuth && fbAuth.currentUser;
    if (!user) return { ok:false, message:"Kamu belum masuk." };
    if (!fbDb) return { ok:false, message:"Cloud belum siap — cek koneksi internet." };
    if (appMode !== "backtest") return { ok:false, message:"Simpan ke cloud hanya tersedia di mode Backtest." };
    if (history.length === 0) return { ok:false, message:"Belum ada trade untuk disimpan." };
    const scr = getActiveScreen();
    const stats = computeStats();
    const payload = Object.assign({ savedAt: firebase.firestore.FieldValue.serverTimestamp() }, cleanForFirestore({
      symbol: (scr && scr.symbol) || "—", timeframe: (scr && scr.timeframe) || "—",
      tradeCount: stats.n, balance: account.balance, stats,
      trades: history.slice(-MAX_CLOUD_TRADES).map(tradeToCloud)
    }));
    try{
      const col = fbDb.collection("users").doc(user.uid).collection("backtests");
      if (cloudSessionDoc && cloudSessionDoc.uid === user.uid) await col.doc(cloudSessionDoc.id).set(payload);
      else { const ref = await col.add(payload); cloudSessionDoc = { uid:user.uid, id:ref.id }; }
      markHistoryDecided();
      return { ok:true };
    }catch(err){
      return { ok:false, message: authTranslateError(err) };
    }
  }
  window.addEventListener("beforeunload", (e) => {
    if (unsavedCount() > 0){ e.preventDefault(); e.returnValue = ""; }
  });

  el("btSaveCloudBtn").addEventListener("click", async (e) => {
    e.stopPropagation();
    const user = fbAuth && fbAuth.currentUser;
    if (!user){
      closeAllPopovers();
      el("authPopover").classList.remove("hidden");
      return;
    }
    const btn = el("btSaveCloudBtn");
    btn.disabled = true;
    const r = await saveBacktestToCloud();
    btn.disabled = false;
    if (r.ok){
      btCloudStatus("Tersimpan ke cloud.", true);
      btn.classList.add("saved");
      setTimeout(() => btn.classList.remove("saved"), 1500);
      if (currentBtTab === "cloud") renderCloudPanel();
    } else {
      btCloudStatus(r.message, false);
    }
  });

  function renderBacktestBody(){
    if (currentBtTab === "posisi") renderPosisiPanel();
    else if (currentBtTab === "riwayat") renderRiwayatPanel();
    else if (currentBtTab === "cloud") renderCloudPanel();
    el("btPosCount").textContent = positions.length;
    el("btHistCount").textContent = history.length;
  }

  /* ============================================================
     STATISTIK: hitung metrik performa (R-multiple based) dari riwayat trade
     ============================================================ */
  function computeStats(){
    const n = history.length;
    const withR = history.filter(p => p.rMultiple != null);
    const wins = history.filter(p => p.pnl > 0);
    const losses = history.filter(p => p.pnl < 0);
    const breakeven = n - wins.length - losses.length;
    const grossProfit = wins.reduce((s,p) => s + p.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((s,p) => s + p.pnl, 0));
    const winRate = n ? (wins.length / n * 100) : 0;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);
    const totalPnl = history.reduce((s,p) => s + p.pnl, 0);

    const totalR = withR.reduce((s,p) => s + p.rMultiple, 0);
    const winsR = withR.filter(p => p.rMultiple > 0);
    const lossesR = withR.filter(p => p.rMultiple < 0);
    const avgWinR = winsR.length ? winsR.reduce((s,p)=>s+p.rMultiple,0)/winsR.length : 0;
    const avgLossR = lossesR.length ? lossesR.reduce((s,p)=>s+p.rMultiple,0)/lossesR.length : 0;
    const expectancyR = withR.length ? totalR / withR.length : 0;

    const totalPoints = history.reduce((s,p) => s + (p.pointsMoved||0), 0);
    const avgPoints = n ? totalPoints / n : 0;

    // R equity curve & max drawdown (in R), walked in close order
    const ordered = [...history].sort((a,b) => (a.closeTime||0) - (b.closeTime||0));
    let running = 0, peak = 0, maxDD = 0;
    const curveR = [0];
    ordered.forEach(p => {
      if (p.rMultiple == null) return;
      running += p.rMultiple;
      curveR.push(running);
      if (running > peak) peak = running;
      const dd = peak - running;
      if (dd > maxDD) maxDD = dd;
    });

    // win/loss streaks
    let curStreak = 0, curSign = 0, bestWinStreak = 0, worstLossStreak = 0;
    ordered.forEach(p => {
      const sign = p.pnl > 0 ? 1 : (p.pnl < 0 ? -1 : 0);
      if (sign === curSign) curStreak++;
      else { curStreak = 1; curSign = sign; }
      if (sign > 0) bestWinStreak = Math.max(bestWinStreak, curStreak);
      else if (sign < 0) worstLossStreak = Math.max(worstLossStreak, curStreak);
    });

    // biggest single-trade share of total profit (for the insight sentence)
    let dominantShare = 0;
    if (totalR > 0 && withR.length){
      const maxSingle = Math.max(...withR.map(p => p.rMultiple));
      dominantShare = maxSingle / totalR;
    }

    return { n, wins: wins.length, losses: losses.length, breakeven, winRate, profitFactor, totalPnl,
      totalR, avgWinR, avgLossR, expectancyR, totalPoints, avgPoints, maxDD, bestWinStreak, worstLossStreak,
      curveR, withRCount: withR.length, dominantShare };
  }

  function fmtSigned(v, dec){
    dec = dec===undefined?2:dec;
    return (v>=0?"+":"") + v.toFixed(dec).replace(".", ",");
  }

  function drawSparkline(curveR){
    const canvas = el("btSpark");
    const c = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    c.clearRect(0,0,w,h);
    if (!curveR || curveR.length < 2) return;
    const lo = Math.min(...curveR), hi = Math.max(...curveR);
    const range = (hi - lo) || 1;
    const stepX = w / (curveR.length - 1);
    const up = curveR[curveR.length-1] >= curveR[0];
    c.strokeStyle = up ? chartSettings.upColor : chartSettings.downColor;
    c.lineWidth = 1.6;
    c.beginPath();
    curveR.forEach((v,i) => {
      const x = i*stepX;
      const y = h - ((v - lo) / range) * (h-4) - 2;
      if (i===0) c.moveTo(x,y); else c.lineTo(x,y);
    });
    c.stroke();
    c.lineTo(w, h); c.lineTo(0, h); c.closePath();
    c.fillStyle = up ? (chartSettings.upColor + "1f") : (chartSettings.downColor + "1f");
    c.fill();
  }

  function updateSummaryUI(){
    const s = computeStats();
    const totalREl = el("btTotalR");
    totalREl.textContent = fmtSigned(s.totalR) ;
    totalREl.classList.toggle("neg", s.totalR < 0);
    el("btTotalRSub").textContent = `${s.n} trade ber-SL`.replace(s.n, s.withRCount) ;
    el("btTotalRSub").textContent = `${s.withRCount} trade ber-SL`;
    el("btProgressFill").style.width = Math.max(0, Math.min(100, s.winRate)) + "%";
    el("btWinRate").textContent = s.n ? s.winRate.toFixed(0) + "%" : "0%";
    el("btExpect").textContent = fmtSigned(s.expectancyR);
    el("btPF").textContent = isFinite(s.profitFactor) ? s.profitFactor.toFixed(2).replace(".",",") : "∞";
    el("btDD").textContent = "-" + s.maxDD.toFixed(2).replace(".",",");
    el("btWLB").textContent = `${s.wins}/${s.breakeven}/${s.losses}`;
    el("btAvgWin").textContent = fmtSigned(s.avgWinR);
    el("btAvgLoss").textContent = fmtSigned(s.avgLossR);
    el("btLossStreak").textContent = s.worstLossStreak;
    el("btTotalPip").textContent = fmtSigned(s.totalPoints, 1);
    el("btAvgPip").textContent = fmtSigned(s.avgPoints, 1);
    const scr = getActiveScreen();
    el("btPipNote").textContent = `poin ${scr && scr.symbol ? scr.symbol : ""} · dari ${s.n} trade`;

    const insightEl = el("btInsight");
    if (s.n >= 3 && s.dominantShare > 0.5){
      insightEl.textContent = "Lebih dari separuh hasil datang dari satu trade.";
      insightEl.classList.remove("hidden");
    } else if (s.n >= 5 && s.winRate < 40 && s.profitFactor >= 1.2){
      insightEl.textContent = "Win rate di bawah 40%, tapi tetap profitable — kemenangan kamu jauh lebih besar dari kekalahan.";
      insightEl.classList.remove("hidden");
    } else {
      insightEl.classList.add("hidden");
    }

    drawSparkline(s.curveR);
  }

  el("btDownloadBtn").addEventListener("click", downloadRecapCard);

  function downloadRecapCard(){
    const s = computeStats();
    const cw = 640, ch = 420;
    const canvas = document.createElement("canvas");
    canvas.width = cw; canvas.height = ch;
    const c = canvas.getContext("2d");
    c.fillStyle = "#10141c"; c.fillRect(0,0,cw,ch);
    c.strokeStyle = "#1f2530"; c.lineWidth = 2; c.strokeRect(1,1,cw-2,ch-2);
    c.fillStyle = "#7b8496"; c.font = "700 12px sans-serif"; c.fillText("UJI MAJU · REPLAY", 28, 36);
    c.fillStyle = s.totalR>=0 ? "#17c964" : "#f5455c";
    c.font = "800 46px ui-monospace, monospace";
    c.fillText(fmtSigned(s.totalR), 28, 96);
    c.fillStyle = "#7b8496"; c.font = "12px sans-serif";
    c.fillText(`${s.withRCount} trade ber-SL · ${s.n} total trade`, 28, 118);

    const stats = [
      ["WIN RATE", s.winRate.toFixed(0)+"%"], ["EKSPEKTANSI", fmtSigned(s.expectancyR)],
      ["PROFIT FACTOR", isFinite(s.profitFactor)?s.profitFactor.toFixed(2):"∞"], ["PENURUNAN", "-"+s.maxDD.toFixed(2)],
      ["M/IMPAS/K", `${s.wins}/${s.breakeven}/${s.losses}`], ["RATA MENANG", fmtSigned(s.avgWinR)],
      ["RATA KALAH", fmtSigned(s.avgLossR)], ["RUNTUN KALAH", String(s.worstLossStreak)]
    ];
    const colW = (cw-56)/4;
    stats.forEach((st,i) => {
      const col = i % 4, row = Math.floor(i/4);
      const x = 28 + col*colW, y = 160 + row*70;
      c.fillStyle = "#7b8496"; c.font = "700 10px sans-serif"; c.fillText(st[0], x, y);
      c.fillStyle = "#e6e9ef"; c.font = "700 18px ui-monospace, monospace"; c.fillText(st[1], x, y+24);
    });

    c.fillStyle = "#7b8496"; c.font = "700 10px sans-serif";
    c.fillText(`TOTAL POIN ${fmtSigned(s.totalPoints,1)}   ·   RATA POIN ${fmtSigned(s.avgPoints,1)}`, 28, 330);

    c.fillStyle = "#4d5566"; c.font = "11px sans-serif";
    c.fillText("PNG berwatermark al-haza.id · " + new Date().toLocaleDateString("id-ID"), 28, ch-20);
    c.font = "700 12px sans-serif"; c.fillStyle = "#4f8cff"; c.textAlign = "right";
    c.fillText("AL-HAZA", cw-28, ch-20);
    c.textAlign = "left";

    const a = document.createElement("a");
    a.download = "kartu-rekap-backtest.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  }

  function refreshTradingUI(){
    updateAccountUI();
    updateTicketUI();
    renderBacktestBody();
    updateSummaryUI();
    draw();
  }

  /* ---------- right rail: Watchlist / Backtest side panels ---------- */
  function openSidePanel(id){
    ["wlPanelPairs","wlPanelBacktest"].forEach(p => el(p).classList.toggle("hidden", p !== id));
    el("railWatchlistBtn").classList.toggle("active", id === "wlPanelPairs");
    el("railBacktestBtn").classList.toggle("active", id === "wlPanelBacktest");
    if (id === "wlPanelBacktest"){ updateTicketUI(); renderBacktestBody(); updateSummaryUI(); }
    requestAnimationFrame(resizeCanvas);
  }
  function closeSidePanels(){
    el("wlPanelPairs").classList.add("hidden");
    el("wlPanelBacktest").classList.add("hidden");
    el("railWatchlistBtn").classList.remove("active");
    el("railBacktestBtn").classList.remove("active");
    requestAnimationFrame(resizeCanvas);
  }
  el("railWatchlistBtn").addEventListener("click", () => {
    el("wlPanelPairs").classList.contains("hidden") ? openSidePanel("wlPanelPairs") : closeSidePanels();
  });
  el("railBacktestBtn").addEventListener("click", () => {
    el("wlPanelBacktest").classList.contains("hidden") ? openSidePanel("wlPanelBacktest") : closeSidePanels();
  });
  el("closeWlBtn").addEventListener("click", closeSidePanels);
  el("closeBtBtn").addEventListener("click", closeSidePanels);

  /* ============================================================
     AUTO-LOAD (langsung baca folder sejajar dengan index.html
     lewat fetch(), tanpa perlu klik apa-apa)
     ============================================================ */
  const AUTO_SYMBOLS = ["XAUUSDc", "BTCUSDc"];
  const AUTO_TIMEFRAMES = TF_ORDER;
  const AUTO_START = { year: 2025, month: 1 }; // sesuaikan dgn TANGGAL_MULAI di script python

  const BULAN_FULL_UPPER = ["JANUARI","FEBRUARI","MARET","APRIL","MEI","JUNI","JULI","AGUSTUS","SEPTEMBER","OKTOBER","NOVEMBER","DESEMBER"];

  // Data dibaca dari server lokal (backend/data lewat /_index.json), relatif terhadap halaman ini.
  async function resolveDataBase(){
    const base = "./";
    const idx = await tryFetchJson(base + "_index.json");
    return { base, index: Array.isArray(idx) ? idx : null };
  }

  function buildMonthList(){
    const now = new Date();
    const list = [];
    let y = AUTO_START.year, m = AUTO_START.month;
    while (y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth()+1)){
      list.push({ year:y, month:m });
      m++; if (m>12){ m=1; y++; }
    }
    return list;
  }

  async function tryFetchJson(url){
    try{
      const res = await fetch(url, { cache:"no-store" });
      if (!res.ok) return null;
      return await res.json();
    }catch(err){
      return null; // file tidak ada / fetch diblokir browser (mode file://)
    }
  }

  async function autoLoad(){
    el("loadingOverlay").classList.remove("hidden");
    el("loadingOverlay").textContent = "Mencoba memuat otomatis…";

    const staging = {};
    let anyFound = false;

    const { base, index } = await resolveDataBase();

    if (Array.isArray(index)){   // ada _index.json (mungkin kosong) -> tidak perlu menebak nama file
      let done = 0;
      for (const entry of index){
        const url = `${base}${entry.folder}/${entry.file}`;
        const data = await tryFetchJson(url);
        done++;
        el("loadingOverlay").textContent = `Memuat ${done} / ${index.length} file (via _index.json)…`;
        if (data && data.symbol && data.timeframe && Array.isArray(data.candles) && data.candles.length){
          anyFound = true;
          if (!staging[data.symbol]) staging[data.symbol] = {};
          if (!staging[data.symbol][data.timeframe]) staging[data.symbol][data.timeframe] = [];
          staging[data.symbol][data.timeframe].push(...data.candles);
        }
        if (done % 5 === 0) await new Promise(r => setTimeout(r,0));
      }
    } else {
      const months = buildMonthList();
      const combos = [];
      AUTO_SYMBOLS.forEach(sym => AUTO_TIMEFRAMES.forEach(tf => months.forEach(mo => {
        combos.push({ sym, tf, mo });
      })));
      let done = 0;
      const batchSize = 24;
      for (let i=0;i<combos.length;i+=batchSize){
        const batch = combos.slice(i, i+batchSize);
        const results = await Promise.all(batch.map(async ({sym,tf,mo}) => {
          const folder = `${sym}-${tf}`.toLowerCase();
          const bulanNama = BULAN_FULL_UPPER[mo.month-1];
          const filename = `${sym}_${tf}_${bulanNama}_${mo.year}.json`;
          const data = await tryFetchJson(`${base}${folder}/${filename}`);
          return { sym, tf, data };
        }));
        results.forEach(({sym,tf,data}) => {
          if (data && Array.isArray(data.candles) && data.candles.length){
            anyFound = true;
            if (!staging[sym]) staging[sym] = {};
            if (!staging[sym][tf]) staging[sym][tf] = [];
            staging[sym][tf].push(...data.candles);
          }
        });
        done += batch.length;
        el("loadingOverlay").textContent = `Mencari data${base.startsWith("http")?" di GitHub":""}… (${Math.min(done,combos.length)} / ${combos.length} kombinasi dicoba)`;
      }
    }

    if (anyFound){
      const snap = snapshotScreens();
      for (const sym of Object.keys(staging)){
        for (const tf of Object.keys(staging[sym])){
          const merged = staging[sym][tf];
          merged.sort((a,b) => (a.timestamp||0) - (b.timestamp||0));
          const dedup = [];
          let lastTs = null;
          for (const c of merged){
            if (c.timestamp !== lastTs){ dedup.push(c); lastTs = c.timestamp; }
          }
          storeIntoLibrary({ symbol: sym, timeframe: tf, candles: dedup });
        }
      }
      renderWatchlist();
      const firstSymbol = Object.keys(library)[0];
      if (screens.length === 0) addScreen();
      restoreScreens(snap);
      const act = getActiveScreen();
      if (firstSymbol && (!act || !act.symbol || !library[act.symbol])){
        const firstTf = TF_ORDER.find(tf => library[firstSymbol][tf]) || Object.keys(library[firstSymbol])[0];
        loadIntoActiveScreen(firstSymbol, firstTf);
      } else {
        renderTabs(); updateTopbarForActiveScreen(); refreshTradingUI();
      }
      el("emptyState").classList.add("hidden");
      el("loadingOverlay").classList.add("hidden");
      scheduleHealthCheck();
    } else {
      el("loadingOverlay").classList.add("hidden");
      el("emptyState").classList.remove("hidden");
      el("emptyState").innerHTML = `
        <div class="big">Belum ada data candle</div>
        <div class="small">
          Buka menu <b>AL-HAZA → Data</b> untuk menarik data dari MetaTrader 5, atau muat folder data yang sudah ada.<br><br>
          Kalau halaman ini dibuka lewat <b>file://</b>, jalankan <code>./start.sh</code> lalu buka alamat yang tampil di terminal.
        </div>
        <div class="empty-actions">
          <button id="emptyMenuBtn2">${iconSvg("menu")} Buka Menu Data</button>
          <button id="emptyLoadBtn2">${iconSvg("folder")} Muat Folder Data</button>
        </div>
      `;
      document.getElementById("emptyMenuBtn2").addEventListener("click", () => openMenu("data"));
      document.getElementById("emptyLoadBtn2").addEventListener("click", () => el("folderInput").click());
    }
  }

  /* ============================================================
     LOAD DATA (folder picker -> JSON files -> typed arrays)
     ============================================================ */
  el("loadBtn").addEventListener("click", () => el("folderInput").click());
  el("emptyLoadBtn").addEventListener("click", () => el("folderInput").click());
  el("folderInput").addEventListener("change", handleFiles);

  async function handleFiles(e){
    const files = Array.from(e.target.files || [])
      .filter(f => f.name.toLowerCase().endsWith(".json") && !(f.webkitRelativePath || f.name).split("/").some(seg => seg.startsWith("_")));
    if (files.length === 0){
      alert("Tidak ada file .json ditemukan di folder yang dipilih (termasuk di dalam subfolder).");
      return;
    }
    files.sort((a,b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath));

    el("loadingOverlay").classList.remove("hidden");
    el("loadingOverlay").textContent = `Memuat 0 / ${files.length} file…`;

    const staging = {};

    let loaded = 0;
    let gagal = 0;
    for (const file of files){
      try{
        const text = await file.text();
        const data = JSON.parse(text);
        if (data && data.symbol && data.timeframe && Array.isArray(data.candles) && data.candles.length > 0){
          if (!staging[data.symbol]) staging[data.symbol] = {};
          if (!staging[data.symbol][data.timeframe]) staging[data.symbol][data.timeframe] = [];
          staging[data.symbol][data.timeframe].push(...data.candles);
        }
      }catch(err){
        gagal++;
        console.warn("Gagal parse", file.webkitRelativePath || file.name, err);
      }
      loaded++;
      el("loadingOverlay").textContent = `Memuat ${loaded} / ${files.length} file…`;
      if (loaded % 3 === 0) await new Promise(r => setTimeout(r, 0));
    }
    if (gagal > 0) console.warn(`${gagal} file gagal dibaca, lihat console untuk detail.`);

    const snap = snapshotScreens();
    el("loadingOverlay").textContent = "Menggabungkan & mengurutkan data…";
    await new Promise(r => setTimeout(r, 0));
    for (const sym of Object.keys(staging)){
      for (const tf of Object.keys(staging[sym])){
        const merged = staging[sym][tf];
        merged.sort((a,b) => (a.timestamp||0) - (b.timestamp||0));
        const dedup = [];
        let lastTs = null;
        for (const c of merged){
          if (c.timestamp !== lastTs){ dedup.push(c); lastTs = c.timestamp; }
        }
        storeIntoLibrary({ symbol: sym, timeframe: tf, candles: dedup });
      }
    }

    el("loadingOverlay").classList.add("hidden");
    renderWatchlist();
    restoreScreens(snap);

    if (screens.length === 0){
      const firstSymbol = Object.keys(library)[0];
      addScreen();
      if (firstSymbol){
        const firstTf = TF_ORDER.find(tf => library[firstSymbol][tf]) || Object.keys(library[firstSymbol])[0];
        loadIntoActiveScreen(firstSymbol, firstTf);
      }
    }
    el("emptyState").classList.toggle("hidden", Object.keys(library).length > 0);
  }

  function storeIntoLibrary(data){
    const raw = data.candles;
    const n = raw.length;
    const time = new Float64Array(n), open = new Float64Array(n), high = new Float64Array(n),
          low = new Float64Array(n), close = new Float64Array(n), volume = new Float64Array(n);
    for (let i=0;i<n;i++){
      const c = raw[i];
      time[i] = c.timestamp !== undefined ? c.timestamp : Math.floor(new Date(c.time).getTime()/1000);
      open[i] = c.open; high[i] = c.high; low[i] = c.low; close[i] = c.close; volume[i] = c.volume || 0;
    }
    if (!library[data.symbol]) library[data.symbol] = {};
    library[data.symbol][data.timeframe] = {
      n, time, open, high, low, close, volume,
      from: n ? new Date(time[0]*1000).toISOString() : null,
      to: n ? new Date(time[n-1]*1000).toISOString() : null,
      count: n
    };
  }

  el("clearBtn").addEventListener("click", () => {
    if (!confirm("Hapus semua data yang sudah dimuat dari memori?")) return;
    Object.keys(library).forEach(k => delete library[k]);
    screens = [];
    activeScreenId = null;
    renderWatchlist();
    renderTabs();
    updateTopbarForActiveScreen();
    draw();
    el("emptyState").classList.remove("hidden");
  });

  /* ============================================================
     WATCHLIST UI
     ============================================================ */
  function renderWatchlist(){
    const list = el("wlList");
    list.innerHTML = "";
    const symbols = Object.keys(library).sort();
    if (symbols.length === 0){
      list.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:10px;">Belum ada data. Muat folder "data" terlebih dulu.</div>';
      return;
    }
    symbols.forEach(sym => {
      const wrap = document.createElement("div");
      wrap.className = "wl-symbol";

      const head = document.createElement("div");
      head.className = "wl-symbol-head";
      const tfCount = Object.keys(library[sym]).length;
      head.innerHTML = `<span class="name">${sym}</span><span class="count">${tfCount} timeframe</span>`;
      wrap.appendChild(head);

      const row = document.createElement("div");
      row.className = "wl-tfrow";
      TF_ORDER.filter(tf => library[sym][tf]).forEach(tf => {
        const chip = document.createElement("span");
        chip.className = "wl-tf-chip";
        const active = getActiveScreen() && getActiveScreen().symbol === sym && getActiveScreen().timeframe === tf;
        if (active) chip.classList.add("loaded");
        chip.textContent = tf;
        chip.title = `${library[sym][tf].count.toLocaleString("id-ID")} candle`;
        chip.addEventListener("click", (ev) => {
          ev.stopPropagation();
          loadIntoActiveScreen(sym, tf);
        });
        row.appendChild(chip);
      });
      wrap.appendChild(row);
      head.addEventListener("click", () => { row.style.display = row.style.display === "none" ? "flex" : "none"; });
      list.appendChild(wrap);
    });
  }

  /* ============================================================
     SCREENS / TABS
     ============================================================ */
  function addScreen(){
    const scr = {
      id: nextScreenId++,
      symbol: null,
      timeframe: null,
      view: { end: 0, count: 140 },
      replay: { active:false, index:0, playing:false, timer:null, sub:false, m1:-1, live:null }
    };
    screens.push(scr);
    activeScreenId = scr.id;
    renderTabs();
    updateTopbarForActiveScreen();
    draw();
    return scr;
  }

  function closeScreen(id){
    const idx = screens.findIndex(s => s.id === id);
    if (idx === -1) return;
    stopPlaying(screens[idx]);
    screens.splice(idx,1);
    if (screens.length === 0){
      addScreen();
      return;
    }
    if (activeScreenId === id) activeScreenId = screens[Math.max(0, idx-1)].id;
    selectedDrawingId = null;
    closeContextMenu();
    renderTabs();
    updateTopbarForActiveScreen();
    draw();
  }

  function getActiveScreen(){
    return screens.find(s => s.id === activeScreenId) || null;
  }

  function renderTabs(){
    const bar = el("tabsbarInner");
    bar.innerHTML = "";
    screens.forEach((s, i) => {
      const tab = document.createElement("div");
      tab.className = "tab" + (s.id === activeScreenId ? " active" : "");
      const label = s.symbol ? `${s.symbol.replace(/c$/,"")} · ${s.timeframe}` : `Layar ${i+1}`;
      tab.innerHTML = `<span>${i+1}</span><span>${label}</span><span class="close">${iconSvg("close",12)}</span>`;
      tab.addEventListener("click", (ev) => {
        if (ev.target.classList.contains("close")){
          closeScreen(s.id);
          return;
        }
        activeScreenId = s.id;
        selectedDrawingId = null;
        closeContextMenu();
        renderTabs();
        updateTopbarForActiveScreen();
        renderWatchlist();
        draw();
      });
      bar.appendChild(tab);
    });
    const addBtn = document.createElement("div");
    addBtn.id = "addTab";
    addBtn.textContent = "+";
    addBtn.title = "Tambah layar baru";
    addBtn.addEventListener("click", addScreen);
    bar.appendChild(addBtn);
  }

  function loadIntoActiveScreen(symbol, timeframe){
    let scr = getActiveScreen();
    if (!scr) scr = addScreen();
    if (!library[symbol] || !library[symbol][timeframe]) return;
    const keepT = (scr.replay.active && scr.symbol === symbol) ? replayTimeOf(scr) : null;
    stopPlaying(scr);
    scr.symbol = symbol;
    scr.timeframe = timeframe;
    const n = library[symbol][timeframe].n;
    scr.view.end = n - 1;
    scr.view.count = Math.min(140, n);
    resetReplayState(scr);
    if (keepT !== null) startReplayAtTime(scr, keepT, false);
    renderTabs();
    updateTopbarForActiveScreen();
    renderWatchlist();
    refreshTradingUI();
  }

  /* ============================================================
     TIMEFRAME BUTTONS
     ============================================================ */
  function renderTfButtons(){
    const wrap = el("tfButtons");
    wrap.innerHTML = "";
    const scr = getActiveScreen();
    TF_ORDER.forEach(tf => {
      const btn = document.createElement("button");
      btn.className = "tfbtn";
      btn.textContent = tf;
      const available = scr && scr.symbol && library[scr.symbol] && library[scr.symbol][tf];
      if (!available) btn.classList.add("disabled");
      if (scr && scr.timeframe === tf) btn.classList.add("active");
      btn.addEventListener("click", () => {
        if (!scr || !scr.symbol) return;
        if (!library[scr.symbol][tf]) return;
        loadIntoActiveScreen(scr.symbol, tf);
      });
      wrap.appendChild(btn);
    });
  }

  function updateTopbarForActiveScreen(){
    const scr = getActiveScreen();
    el("symName").textContent = scr && scr.symbol ? scr.symbol : "— pilih pair —";
    el("symTf").textContent = scr && scr.timeframe ? scr.timeframe : "—";
    renderTfButtons();
    updateReplayUI();
    updateTicketUI();
  }

  /* ============================================================
     CHART DRAWING
     ============================================================ */
  function resizeCanvas(){
    const wrap = el("chartWrap");
    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    chartCanvas.width = Math.floor(w * dpr);
    chartCanvas.height = Math.floor(h * dpr);
    chartCanvas.style.width = w + "px";
    chartCanvas.style.height = h + "px";
    ctx.setTransform(dpr,0,0,dpr,0,0);
    draw();
  }
  window.addEventListener("resize", resizeCanvas);

  // Computes the (possibly fractional) candle window currently in view: startF/endF are the
  // exact float positions used for smooth, TradingView-style sub-candle panning & zooming;
  // start/end are the integer index bounds to actually iterate over when drawing.
  // endF is allowed to run past the last real candle (up to half a screen of empty space) so
  // the chart can be panned freely and doesn't feel "stuck" once it reaches the latest candle —
  // just like TradingView. `end` (used to actually iterate candles) stays hard-clamped so we
  // never try to draw data that doesn't exist / hasn't played yet during replay.
  function getViewGeom(scr, plotW){
    const d = library[scr.symbol][scr.timeframe];
    const lastIdx = scr.replay.active ? scr.replay.index : d.n - 1;
    const count = Math.max(20, Math.min(scr.view.count, d.n));
    const maxEndF = lastIdx + count * 0.5;
    let endF = Math.min(scr.view.end, maxEndF);
    endF = Math.max(Math.min(count - 1, lastIdx), endF);
    const startF = endF - count + 1;
    const start = Math.max(0, Math.floor(startF));
    const end = Math.min(lastIdx, Math.ceil(endF));
    const candleW = plotW / count;
    return { d, start, end, startF, endF, count, candleW, lastIdx };
  }

  // While replay is active, the viewport must never scroll past the current replay candle
  // (that would leak "future" candles that haven't played yet); once replay ends, the full
  // dataset is fair game. Either way we allow panning a bit past the last visible candle
  // (half a screen's worth) so the view never feels "stuck" at the edge — you can always
  // keep dragging freely, same as TradingView.
  function maxViewEnd(scr, d){
    const base = scr.replay.active ? scr.replay.index : d.n - 1;
    const count = Math.max(20, Math.min(scr.view.count, d.n));
    return base + count * 0.5;
  }

  // Batches redraws into the next animation frame so rapid-fire events (mousemove while
  // dragging, wheel zoom, touchmove) never queue up more than one draw per frame — this is
  // what makes panning/zooming feel smooth instead of janky.
  let drawScheduled = false;
  function requestDraw(){
    if (drawScheduled) return;
    drawScheduled = true;
    requestAnimationFrame(() => { drawScheduled = false; draw(); });
  }

  /* ============================================================
     INDICATORS — EMA / SMA / RSI. Dihitung sekali per dataset lalu
     di-cache di objek data (d.__ind), baru dihitung ulang kalau
     panjang datanya berubah (mis. reload folder data).
     ============================================================ */
  function clampNum(v, lo, hi, def){ v = parseFloat(v); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def; }

  const IND_SOURCES = [["close","Close"],["open","Open"],["high","High"],["low","Low"],["hl2","HL/2"],["hlc3","HLC/3"],["ohlc4","OHLC/4"]];
  const IND_META = [
    { key:"ema1", type:"ema", title:"EMA 1", minPeriod:1 },
    { key:"ema2", type:"ema", title:"EMA 2", minPeriod:1 },
    { key:"sma1", type:"sma", title:"SMA",   minPeriod:1 },
    { key:"rsi",  type:"rsi", title:"RSI",   minPeriod:2 }
  ];
  const IND_OVERLAYS = [["ema1","ema"],["ema2","ema"],["sma1","sma"]];

  function computeEMA(src, period){
    const n = src.length, out = new Array(n).fill(NaN);
    if (n < period) return out;
    const k = 2 / (period + 1);
    let sum = 0;
    for (let i=0;i<period;i++) sum += src[i];
    let prev = sum / period;
    out[period-1] = prev;
    for (let i=period;i<n;i++){ prev = src[i]*k + prev*(1-k); out[i] = prev; }
    return out;
  }
  function computeSMA(src, period){
    const n = src.length, out = new Array(n).fill(NaN);
    let sum = 0;
    for (let i=0;i<n;i++){
      sum += src[i];
      if (i >= period) sum -= src[i-period];
      if (i >= period-1) out[i] = sum / period;
    }
    return out;
  }
  // RSI Wilder. Rata-rata gain/loss disimpan di out.ag / out.al agar nilai live candle terakhir bisa dihitung.
  function computeRSI(src, period){
    const n = src.length, out = new Array(n).fill(NaN);
    out.ag = new Float64Array(n).fill(NaN); out.al = new Float64Array(n).fill(NaN);
    if (n < period + 1) return out;
    let gain = 0, loss = 0;
    for (let i=1;i<=period;i++){
      const diff = src[i] - src[i-1];
      if (diff >= 0) gain += diff; else loss -= diff;
    }
    let avgGain = gain/period, avgLoss = loss/period;
    out.ag[period] = avgGain; out.al[period] = avgLoss;
    out[period] = avgLoss === 0 ? 100 : 100 - (100/(1+avgGain/avgLoss));
    for (let i=period+1;i<n;i++){
      const diff = src[i] - src[i-1];
      const g = diff > 0 ? diff : 0, l = diff < 0 ? -diff : 0;
      avgGain = (avgGain*(period-1) + g) / period;
      avgLoss = (avgLoss*(period-1) + l) / period;
      out.ag[i] = avgGain; out.al[i] = avgLoss;
      out[i] = avgLoss === 0 ? 100 : 100 - (100/(1+avgGain/avgLoss));
    }
    return out;
  }

  function getSourceSeries(d, name){
    if (name === "open") return d.open;
    if (name === "high") return d.high;
    if (name === "low") return d.low;
    if (name !== "hl2" && name !== "hlc3" && name !== "ohlc4") return d.close;
    d.__src = d.__src || {};
    let a = d.__src[name];
    if (a && a.length === d.n) return a;
    a = new Float64Array(d.n);
    for (let i=0;i<d.n;i++){
      a[i] = name === "hl2" ? (d.high[i] + d.low[i]) / 2
           : name === "hlc3" ? (d.high[i] + d.low[i] + d.close[i]) / 3
           : (d.open[i] + d.high[i] + d.low[i] + d.close[i]) / 4;
    }
    d.__src[name] = a;
    return a;
  }
  // cache per dataset, kunci = tipe:periode:sumber; dihitung ulang hanya bila panjang data berubah
  function getIndSeries(d, type, cfg){
    d.__ind = d.__ind || {};
    const key = type + ":" + cfg.period + ":" + cfg.source;
    const hit = d.__ind[key];
    if (hit && hit.length === d.n) return hit;
    if (Object.keys(d.__ind).length > 16) d.__ind = {};
    const src = getSourceSeries(d, cfg.source);
    const arr = type === "ema" ? computeEMA(src, cfg.period) : type === "sma" ? computeSMA(src, cfg.period) : computeRSI(src, cfg.period);
    d.__ind[key] = arr;
    return arr;
  }

  function liveSrc(name, lv){
    switch (name){
      case "open": return lv.o;
      case "high": return lv.h;
      case "low": return lv.l;
      case "hl2": return (lv.h + lv.l) / 2;
      case "hlc3": return (lv.h + lv.l + lv.c) / 3;
      case "ohlc4": return (lv.o + lv.h + lv.l + lv.c) / 4;
      default: return lv.c;
    }
  }
  // Nilai indikator untuk candle yang SEDANG terbentuk (mode sub-bar): hanya memakai candle sebelumnya + OHLC live.
  function liveIndValue(d, type, cfg, lv){
    const i = lv.i, p = cfg.period;
    if (i < 1) return NaN;
    const src = getSourceSeries(d, cfg.source), x = liveSrc(cfg.source, lv);
    const ser = getIndSeries(d, type, cfg);
    if (type === "ema"){
      const prev = ser[i-1];
      if (!isFinite(prev)) return NaN;
      const k = 2 / (p + 1);
      return x*k + prev*(1-k);
    }
    if (type === "sma"){
      if (i < p - 1) return NaN;
      let sum = x;
      for (let j=i-p+1;j<i;j++) sum += src[j];
      return sum / p;
    }
    if (!ser.ag || !isFinite(ser[i-1])) return NaN;
    const diff = x - src[i-1];
    const g = diff > 0 ? diff : 0, l = diff < 0 ? -diff : 0;
    const ag = (ser.ag[i-1]*(p-1) + g) / p, al = (ser.al[i-1]*(p-1) + l) / p;
    return al === 0 ? 100 : 100 - (100/(1+ag/al));
  }

  function drawOverlayLine(series, color, start, end, startF, candleW, padL, priceToY, liveIdx, liveVal){
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    let started = false;
    for (let i=start;i<=end;i++){
      const v = series[i];
      if (v === undefined || v === null || isNaN(v)){ started = false; continue; }
      const x = padL + (i - startF + 0.5) * candleW;
      const y = priceToY(v);
      if (!started){ ctx.moveTo(x,y); started = true; } else ctx.lineTo(x,y);
    }
    if (started && liveIdx >= 0 && isFinite(liveVal)) ctx.lineTo(padL + (liveIdx - startF + 0.5) * candleW, priceToY(liveVal));
    ctx.stroke();
    ctx.restore();
  }
  function drawCrossMarkers(s1, s2, d, start, end, startF, candleW, padL, priceToY){
    ctx.save();
    for (let i=Math.max(1,start); i<=end; i++){
      const a = s1[i], b = s2[i], a0 = s1[i-1], b0 = s2[i-1];
      if (!isFinite(a) || !isFinite(b) || !isFinite(a0) || !isFinite(b0)) continue;
      const up = a0 <= b0 && a > b, dn = a0 >= b0 && a < b;
      if (!up && !dn) continue;
      const x = padL + (i - startF + 0.5) * candleW;
      ctx.fillStyle = up ? chartSettings.upColor : chartSettings.downColor;
      ctx.beginPath();
      if (up){ const y = priceToY(d.low[i]) + 10; ctx.moveTo(x,y-7); ctx.lineTo(x-5,y+2); ctx.lineTo(x+5,y+2); }
      else { const y = priceToY(d.high[i]) - 10; ctx.moveTo(x,y+7); ctx.lineTo(x-5,y-2); ctx.lineTo(x+5,y-2); }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function drawRsiPanel(series, cfg, start, end, startF, candleW, padL, w, padR, top, bottom, liveIdx, liveVal){
    const panelH = bottom - top;
    const valToY = (v) => top + (100 - v) / 100 * panelH;
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--mono");
    ctx.save();
    ctx.fillStyle = themeVar("--chart-panel-bg");
    ctx.fillRect(padL, top, w - padL - padR, panelH);
    ctx.strokeStyle = themeVar("--chart-grid");
    ctx.lineWidth = 1;
    ctx.font = "10px " + mono;
    [cfg.oversold, 50, cfg.overbought].forEach(lvl => {
      const y = valToY(lvl);
      ctx.beginPath();
      ctx.setLineDash(lvl === 50 ? [] : [3,3]);
      ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.fillStyle = themeVar("--chart-axis");
      ctx.fillText(String(lvl), w - padR + 8, y + 3);
    });
    ctx.setLineDash([]);
    ctx.fillStyle = themeVar("--chart-axis");
    ctx.fillText("RSI " + cfg.period, padL + 4, top + 11);
    ctx.strokeStyle = cfg.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let started = false;
    for (let i=start;i<=end;i++){
      const v = series[i];
      if (v === undefined || v === null || isNaN(v)){ started = false; continue; }
      const x = padL + (i - startF + 0.5) * candleW;
      const y = valToY(v);
      if (!started){ ctx.moveTo(x,y); started = true; } else ctx.lineTo(x,y);
    }
    if (started && liveIdx >= 0 && isFinite(liveVal)) ctx.lineTo(padL + (liveIdx - startF + 0.5) * candleW, valToY(liveVal));
    ctx.stroke();
    ctx.restore();
  }

  function draw(){
    const w = chartCanvas.clientWidth, h = chartCanvas.clientHeight;
    ctx.clearRect(0,0,w,h);
    const scr = getActiveScreen();
    lastDrawMeta = null;
    tradeLineHitboxes = [];
    pendingLineZones = [];
    if (!scr || !scr.symbol || !library[scr.symbol] || !library[scr.symbol][scr.timeframe]){
      return;
    }
    const padL = 8, padR = 68, padT = 16, padBBase = 26;
    const rsiActive = !!indicatorSettings.rsi.enabled;
    const rsiPanelH = 60, rsiGap = 10;
    const padB = padBBase + (rsiActive ? rsiPanelH + rsiGap : 0);
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const geo = getViewGeom(scr, plotW);
    const { d, start, end, startF, candleW } = geo;
    if (end - start < 0) return;
    const spec = getSpec(scr.symbol);
    // mode sub-bar: candle terakhir memakai OHLC hasil gabungan M1 yang sudah tampil (tanpa data masa depan)
    const lv = subLive(scr);
    const bO = (i) => (lv && lv.i === i) ? lv.o : d.open[i];
    const bH = (i) => (lv && lv.i === i) ? lv.h : d.high[i];
    const bL = (i) => (lv && lv.i === i) ? lv.l : d.low[i];
    const bC = (i) => (lv && lv.i === i) ? lv.c : d.close[i];
    const liveVisible = !!lv && end >= lv.i;
    const indEnd = liveVisible ? end - 1 : end; // indikator tidak boleh memakai close candle yang belum selesai

    // price range: candles first...
    let lo = Infinity, hi = -Infinity;
    for (let i=start;i<=end;i++){
      if (bL(i) < lo) lo = bL(i);
      if (bH(i) > hi) hi = bH(i);
    }
    if (!isFinite(lo) || !isFinite(hi)) return;

    // ...then widen to always include open positions / SL / TP / pending orders for THIS
    // symbol+timeframe, so a trade line is never silently clipped off-canvas.
    const relevantPositions = positions.filter(p => appMode !== "view" && p.status === "open" && p.symbol === scr.symbol);
    const relevantPending = pendingOrders.filter(o => appMode !== "view" && o.status === "pending" && o.symbol === scr.symbol);
    relevantPositions.forEach(p => {
      lo = Math.min(lo, p.openPrice); hi = Math.max(hi, p.openPrice);
      if (p.sl != null){ lo = Math.min(lo, p.sl); hi = Math.max(hi, p.sl); }
      if (p.tp != null){ lo = Math.min(lo, p.tp); hi = Math.max(hi, p.tp); }
    });
    relevantPending.forEach(o => { lo = Math.min(lo, o.price); hi = Math.max(hi, o.price); });
    if (draftOrder && draftOrder.symbol === scr.symbol && draftOrder.timeframe === scr.timeframe){
      lo = Math.min(lo, draftOrder.entryPrice); hi = Math.max(hi, draftOrder.entryPrice);
      if (draftOrder.sl != null){ lo = Math.min(lo, draftOrder.sl); hi = Math.max(hi, draftOrder.sl); }
      if (draftOrder.tp != null){ lo = Math.min(lo, draftOrder.tp); hi = Math.max(hi, draftOrder.tp); }
    }

    const pad = (hi - lo) * 0.10 || 1;
    lo -= pad; hi += pad;

    // manual (drag-to-scale) price axis overrides the auto-fit range computed above,
    // like right-click-drag on a TradingView price axis
    if (scr.priceScale && scr.priceScale.mode === "manual"){
      lo = scr.priceScale.lo; hi = scr.priceScale.hi;
    }
    if (hi <= lo) hi = lo + 1;
    const priceToY = (p) => padT + (hi - p) / (hi - lo) * plotH;

    lastDrawMeta = { lo, hi, padT, padB, padL, padR, plotH, plotW, w, h, startF, candleW, start, end };

    // grid + price axis
    ctx.strokeStyle = themeVar("--chart-grid");
    ctx.fillStyle = themeVar("--chart-axis");
    ctx.font = "11px " + getComputedStyle(document.documentElement).getPropertyValue("--mono");
    ctx.lineWidth = 1;
    const gridLines = chartSettings.gridDensity;
    for (let g=0; g<=gridLines; g++){
      const price = lo + (hi - lo) * g / gridLines;
      const y = priceToY(price);
      if (chartSettings.showGrid){
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
      }
      ctx.fillText(fmtPrice(price, spec.digits), w - padR + 8, y + 3);
    }

    // candles / line
    if (chartType === "line"){
      ctx.save();
      ctx.strokeStyle = themeVar("--accent") || "#4f8cff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      const fillPts = [];
      for (let i=start;i<=end;i++){
        const xCenter = padL + (i - startF + 0.5) * candleW;
        const y = priceToY(bC(i));
        if (!started){ ctx.moveTo(xCenter,y); started = true; } else ctx.lineTo(xCenter,y);
        fillPts.push([xCenter,y]);
      }
      ctx.stroke();
      if (fillPts.length > 1){
        const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
        grad.addColorStop(0, "rgba(79,140,255,.28)");
        grad.addColorStop(1, "rgba(79,140,255,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(fillPts[0][0], h - padB);
        fillPts.forEach(p => ctx.lineTo(p[0], p[1]));
        ctx.lineTo(fillPts[fillPts.length-1][0], h - padB);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else {
      for (let i=start;i<=end;i++){
        const xCenter = padL + (i - startF + 0.5) * candleW;
        if (xCenter < -candleW || xCenter > w + candleW) continue;
        const isUp = bC(i) >= bO(i);
        ctx.strokeStyle = isUp ? chartSettings.upColor : chartSettings.downColor;
        ctx.fillStyle = isUp ? chartSettings.upColor : chartSettings.downColor;

        ctx.beginPath();
        ctx.moveTo(xCenter, priceToY(bH(i)));
        ctx.lineTo(xCenter, priceToY(bL(i)));
        ctx.stroke();

        const yOpen = priceToY(bO(i));
        const yClose = priceToY(bC(i));
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1, Math.abs(yClose - yOpen));
        const bw = Math.max(1, candleW * 0.62);
        ctx.fillRect(xCenter - bw/2, bodyTop, bw, bodyH);
      }
    }

    // indikator: nonaktif default, tergambar hanya bila diaktifkan lewat menu Indikator.
    // Mode sub-bar: titik terakhir dihitung dari OHLC live (tanpa close yang belum terjadi).
    const liveVis = liveVisible ? lv : null;
    IND_OVERLAYS.forEach(([key, type]) => {
      const cfg = indicatorSettings[key];
      if (!cfg.enabled) return;
      drawOverlayLine(getIndSeries(d, type, cfg), cfg.color, start, indEnd, startF, candleW, padL, priceToY,
        liveVis ? liveVis.i : -1, liveVis ? liveIndValue(d, type, cfg, liveVis) : NaN);
    });
    if (indicatorSettings.crossEma && indicatorSettings.ema1.enabled && indicatorSettings.ema2.enabled){
      drawCrossMarkers(getIndSeries(d, "ema", indicatorSettings.ema1), getIndSeries(d, "ema", indicatorSettings.ema2),
        d, start, indEnd, startF, candleW, padL, priceToY);
    }
    if (rsiActive){
      const cfg = indicatorSettings.rsi;
      const rsiTop = h - padBBase - rsiPanelH;
      const rsiBottom = h - padBBase - 2;
      drawRsiPanel(getIndSeries(d, "rsi", cfg), cfg, start, indEnd, startF, candleW, padL, w, padR, rsiTop, rsiBottom,
        liveVis ? liveVis.i : -1, liveVis ? liveIndValue(d, "rsi", cfg, liveVis) : NaN);
    }

    // live "current price" line — dashed, spans the chart, with a highlighted axis tag
    // (mirrors the last visible close on this screen; matches typical live platforms)
    const lastCloseIdx = geo.lastIdx;
    if (lastCloseIdx >= start - 1 && lastCloseIdx <= end + 1){
      const li = Math.min(lastCloseIdx, d.n - 1);
      const curPrice = bC(li);
      const curColor = bC(li) >= bO(li) ? chartSettings.upColor : chartSettings.downColor;
      const y = priceToY(curPrice);
      ctx.save();
      ctx.strokeStyle = curColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([2,3]);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.setLineDash([]);
      const boxH = 18, boxW = padR - 4;
      const clampedY = Math.max(4, Math.min(h-4, y));
      ctx.fillStyle = curColor;
      ctx.fillRect(w - padR + 2, clampedY - boxH/2, boxW, boxH);
      ctx.fillStyle = "#0a0d13";
      ctx.font = "bold 11px " + getComputedStyle(document.documentElement).getPropertyValue("--mono");
      ctx.textAlign = "left";
      ctx.fillText(fmtPrice(curPrice, spec.digits), w - padR + 7, clampedY + 4);
      ctx.restore();
    }

    // user drawings (trend lines / horizontal lines / rectangles)
    drawUserDrawings(priceToY, w, h, padL, padR, padT, padB);

    // open positions / pending orders belonging to this symbol+timeframe
    if (appMode !== "view"){   // tampilan bersih: tanpa garis posisi/order/draft
      drawTradingLines(scr, priceToY, w, h, padL, padR, spec, start, end, startF, candleW);
      if (showTrails) drawTradeTrails(scr, d, start, end, startF, candleW, padL, priceToY);
      drawDraftOrder(scr, priceToY, w, h, padL, padR, padT, padB, spec);
    }

    // crosshair: mengikuti kursor di SELURUH area plot (termasuk ruang kosong di kanan), snap ke candle;
    // label harga di sumbu kanan, label waktu di sumbu bawah (format mengikuti timeframe)
    const plotBottom = h - padB;
    const inPlot = hoverX !== null && hoverPriceY !== null && hoverX >= padL && hoverX <= w - padR && hoverPriceY >= padT && hoverPriceY <= plotBottom;
    let timeTag = null;
    if (chartSettings.showCrosshair && inPlot){
      const si = Math.floor(startF + (hoverX - padL) / candleW);       // indeks candle di bawah kursor (boleh di luar data)
      const xCenter = padL + (si - startF + 0.5) * candleW;
      ctx.strokeStyle = themeVar("--chart-crosshair");
      ctx.setLineDash([3,3]);
      ctx.beginPath(); ctx.moveTo(xCenter, padT); ctx.lineTo(xCenter, plotBottom); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(padL, hoverPriceY); ctx.lineTo(w - padR, hoverPriceY); ctx.stroke();
      ctx.setLineDash([]);
      updateOhlcReadout(d, Math.max(start, Math.min(end, si)), spec, lv);
      const mono = getComputedStyle(document.documentElement).getPropertyValue("--mono");

      // label harga di sumbu kanan
      const hoverPrice = yToPrice(hoverPriceY);
      if (hoverPrice !== null){
        const boxH = 18, boxW = padR - 4;
        const clampedY = Math.max(4, Math.min(h-4, hoverPriceY));
        ctx.save();
        ctx.fillStyle = themeVar("--chart-tag-bg");
        ctx.fillRect(w - padR + 2, clampedY - boxH/2, boxW, boxH);
        ctx.fillStyle = themeVar("--chart-tag-text");
        ctx.font = "bold 11px " + mono;
        ctx.textAlign = "left";
        ctx.fillText(fmtPrice(hoverPrice, spec.digits), w - padR + 7, clampedY + 4);
        ctx.restore();
      }
      timeTag = { label: fmtCrosshairTime(idxToTime(d, si), scr.timeframe), x: xCenter, mono };   // digambar setelah label sumbu
    } else {
      updateOhlcReadout(d, end, spec, lv);
    }

    // x-axis time labels (a handful, evenly spaced)
    ctx.fillStyle = themeVar("--chart-axis");
    const labelCount = Math.min(6, end - start + 1);
    for (let k=0;k<labelCount;k++){
      const idx = start + Math.floor((end-start) * k/(labelCount-1 || 1));
      const x = padL + (idx - startF + 0.5) * candleW;
      ctx.fillText(fmtAxisTime(d.time[idx], scr.timeframe), Math.min(Math.max(x-26,padL), w-padR-70), h-8);
    }

    // label waktu crosshair di sumbu bawah (di atas label sumbu biasa)
    if (timeTag){
      ctx.save();
      ctx.font = "bold 11px " + timeTag.mono;
      ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
      const m = ctx.measureText(timeTag.label);
      const tw = (m && m.width) || timeTag.label.length * 7;
      const bw = tw + 14, bx = Math.max(padL, Math.min(w - padR - bw, timeTag.x - bw / 2)), by = h - padBBase + 2;
      ctx.fillStyle = themeVar("--chart-tag-bg");
      ctx.fillRect(bx, by, bw, 20);
      ctx.fillStyle = themeVar("--chart-tag-text");
      ctx.fillText(timeTag.label, bx + 7, by + 14);
      ctx.restore();
    }
  }

  function drawTradingLines(scr, priceToY, w, h, padL, padR, spec, start, end, startF, candleW){
    if (!scr || !scr.symbol) return;
    const relevantPositions = positions.filter(p => appMode !== "view" && p.status === "open" && p.symbol === scr.symbol);
    const relevantPending = pendingOrders.filter(o => appMode !== "view" && o.status === "pending" && o.symbol === scr.symbol);
    if (relevantPositions.length === 0 && relevantPending.length === 0) return;

    const now = performance.now();
    const xForIndex = (idx) => padL + (Math.max(start, Math.min(end, idx)) - startF + 0.5) * candleW;
    const dTf = library[scr.symbol][scr.timeframe];
    const idxOf = (t) => Math.max(0, upperBound(dTf.time, t, 0, dTf.n) - 1);

    function drawLine(fromX, price, color, dashed, label, hitId, hitType, bold){
      const y = priceToY(price);
      const clampedY = Math.max(4, Math.min(h - 4, y)); // clamp label so it's always readable even if price is extreme
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = bold ? 1.6 : 1;
      ctx.setLineDash(dashed ? [5,4] : []);
      ctx.beginPath();
      ctx.moveTo(Math.max(padL, Math.min(w - padR, fromX)), y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const boxH = 18;
      const boxW = padR - 4;
      const boxX = w - padR + 2, boxY = clampedY - boxH/2;
      ctx.fillStyle = color;
      ctx.fillRect(boxX, boxY, boxW - 14, boxH);
      ctx.fillStyle = "#0a0d13";
      ctx.font = "bold 10px " + getComputedStyle(document.documentElement).getPropertyValue("--mono");
      ctx.textAlign = "left";
      ctx.fillText(label, boxX+4, boxY+13);
      ctx.fillStyle = "rgba(0,0,0,.32)";
      ctx.fillRect(boxX+boxW-14, boxY, 14, boxH);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText("✕", boxX+boxW-7, boxY+13);
      ctx.textAlign = "left";
      ctx.restore();

      tradeLineHitboxes.push({ x1:boxX+boxW-14, y1:boxY, x2:boxX+boxW, y2:boxY+boxH, id:hitId, type:hitType });
    }

    function drawEntryMarker(x, y, type, color, ageMs){
      ctx.save();
      if (ageMs !== null && ageMs < 800){
        const t = ageMs / 800;
        ctx.globalAlpha = (1 - t) * 0.55;
        ctx.beginPath();
        ctx.arc(x, y, 7 + t*16, 0, Math.PI*2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      if (type === "buy"){ ctx.moveTo(x,y-9); ctx.lineTo(x-6,y+3); ctx.lineTo(x+6,y+3); }
      else { ctx.moveTo(x,y+9); ctx.lineTo(x-6,y-3); ctx.lineTo(x+6,y-3); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#0a0d13"; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }

    relevantPositions.forEach(p => {
      const color = p.type === "buy" ? chartSettings.upColor : chartSettings.downColor;
      const entryX = xForIndex(idxOf(p.openTime));
      const entryY = priceToY(p.openPrice);
      const pnl = calcPnL(p, priceForPosition(p));
      const pnlTxt = (pnl >= 0 ? "+$" : "-$") + Math.abs(pnl).toFixed(2);
      const label = `${p.type==="buy"?"BUY":"SELL"} ${p.volume.toFixed(2)}  ${pnlTxt}`;
      drawLine(entryX, p.openPrice, color, false, label, p.id, "close-pos", true);
      const ageMs = p.__openedAt !== undefined ? (now - p.__openedAt) : null;
      drawEntryMarker(entryX, entryY, p.type, color, ageMs);
      if (p.sl != null) drawLine(entryX, p.sl, chartSettings.downColor, true, "SL "+fmtPrice(p.sl, spec.digits), p.id, "close-pos", false);
      if (p.tp != null) drawLine(entryX, p.tp, chartSettings.upColor, true, "TP "+fmtPrice(p.tp, spec.digits), p.id, "close-pos", false);
    });
    relevantPending.forEach(o => {
      drawLine(padL, o.price, themeVar("--amber") || "#ffb020", true, `${o.type.toUpperCase().replace("_"," ")} ${o.volume.toFixed(2)}`, o.id, "cancel-pending", false);
      pendingLineZones.push({ y: priceToY(o.price), id: o.id });
    });
  }

  // Jejak trade yang sudah selesai (entry -> exit); hanya yang sudah "terjadi" menurut jam replay layar ini.
  function drawTradeTrails(scr, d, start, end, startF, candleW, padL, priceToY){
    const now = replayTimeOf(scr);
    const idxOf = (t) => Math.max(0, upperBound(d.time, t, 0, d.n) - 1);
    ctx.save();
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4,3]);
    history.forEach(p => {
      if (p.symbol !== scr.symbol || p.closeTime == null || (now != null && p.closeTime > now)) return;
      const i1 = idxOf(p.openTime), i2 = idxOf(p.closeTime);
      if (i2 < start || i1 > end) return;
      const x1 = padL + (i1 - startF + 0.5) * candleW, x2 = padL + (i2 - startF + 0.5) * candleW;
      const y2 = priceToY(p.closePrice);
      ctx.strokeStyle = ctx.fillStyle = p.pnl >= 0 ? chartSettings.upColor : chartSettings.downColor;
      ctx.beginPath(); ctx.moveTo(x1, priceToY(p.openPrice)); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.beginPath(); ctx.arc(x2, y2, 2.5, 0, Math.PI*2); ctx.fill();
    });
    ctx.restore();
  }

  // Draws the (unconfirmed) draft order preview: entry line + draggable SL/TP lines,
  // and positions the floating HTML ticket bar (#draftTicketBar) next to the entry line.
  function drawDraftOrder(scr, priceToY, w, h, padL, padR, padT, padB, spec){
    draftLineZones = [];
    const bar = el("draftTicketBar");
    if (!draftOrder || !scr || draftOrder.symbol !== scr.symbol || draftOrder.timeframe !== scr.timeframe){
      bar.classList.add("hidden");
      return;
    }

    function dashLine(price, color, label, dragType, bold){
      const y = priceToY(price);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = bold ? 1.6 : 1.2;
      ctx.setLineDash(bold ? [] : [6,4]);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.setLineDash([]);

      const clampedY = Math.max(4, Math.min(h - 4, y));
      const boxH = 18, boxW = padR - 4;
      const boxX = w - padR + 2, boxY = clampedY - boxH/2;
      ctx.fillStyle = color;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.fillStyle = "#0a0d13";
      ctx.font = "bold 10px " + getComputedStyle(document.documentElement).getPropertyValue("--mono");
      ctx.textAlign = "left";
      ctx.fillText(label, boxX+4, boxY+13);
      ctx.textAlign = "left";
      ctx.restore();

      if (dragType) draftLineZones.push({ y, type: dragType });
      return y;
    }

    const color = draftOrder.type === "buy" ? chartSettings.upColor : chartSettings.downColor;
    const entryDragType = draftOrder.kind === "pending" ? "entry" : null;
    const entryLabel = (draftOrder.kind === "pending" ? draftOrder.pendingType.toUpperCase().replace("_"," ") : (draftOrder.type==="buy"?"BUY":"SELL")) + " " + fmtPrice(draftOrder.entryPrice, spec.digits);
    dashLine(draftOrder.entryPrice, themeVar("--accent") || "#4f8cff", entryLabel, entryDragType, true);
    let slY = null, tpY = null;
    if (draftOrder.sl != null) slY = dashLine(draftOrder.sl, chartSettings.downColor, "SL "+fmtPrice(draftOrder.sl, spec.digits), "sl", false);
    if (draftOrder.tp != null) tpY = dashLine(draftOrder.tp, chartSettings.upColor, "TP "+fmtPrice(draftOrder.tp, spec.digits), "tp", false);

    // × button on the entry line to discard the draft, reusing the shared hitbox click-router
    const entryY = priceToY(draftOrder.entryPrice);
    const closeSize = 16;
    const closeX = w - padR - closeSize - 3, closeY = Math.max(4, Math.min(h-4, entryY)) - closeSize/2;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.fillRect(closeX, closeY, closeSize, closeSize);
    ctx.fillStyle = "#fff";
    ctx.font = "11px " + getComputedStyle(document.documentElement).getPropertyValue("--mono");
    ctx.textAlign = "center";
    ctx.fillText("✕", closeX+closeSize/2, closeY+12);
    ctx.textAlign = "left";
    ctx.restore();
    tradeLineHitboxes.push({ x1:closeX, y1:closeY, x2:closeX+closeSize, y2:closeY+closeSize, id:null, type:"cancel-draft" });

    // position the floating HTML ticket bar near the entry line
    bar.classList.remove("hidden");
    const barTop = Math.max(padT + 4, Math.min(h - padB - 34, entryY - 17));
    bar.style.top = barTop + "px";
    bar.style.left = (padL + 24) + "px";
    bar.style.transform = "none";
  }

  function updateOhlcReadout(d, idx, spec, lv){
    if (idx === undefined || idx < 0 || idx >= d.n) return;
    const live = lv && lv.i === idx;
    const o = live ? lv.o : d.open[idx], h = live ? lv.h : d.high[idx];
    const l = live ? lv.l : d.low[idx], c = live ? lv.c : d.close[idx];
    el("ohO").textContent = fmtPrice(o, spec.digits);
    el("ohH").textContent = fmtPrice(h, spec.digits);
    el("ohL").textContent = fmtPrice(l, spec.digits);
    el("ohC").textContent = fmtPrice(c, spec.digits);
    const chg = c - o;
    const pct = o !== 0 ? (chg / o * 100) : 0;
    const chgEl = el("ohChg");
    chgEl.textContent = (chg>=0?"+":"") + fmtPrice(chg, spec.digits) + " (" + (pct>=0?"+":"") + pct.toFixed(2) + "%)";
    chgEl.className = chg >= 0 ? "chg-up" : "chg-down";
  }

  function yToPrice(y){
    if (!lastDrawMeta) return null;
    const m = lastDrawMeta;
    return m.hi - (y - m.padT) / m.plotH * (m.hi - m.lo);
  }
  function priceToYPx(price){
    if (!lastDrawMeta) return null;
    const m = lastDrawMeta;
    return m.padT + (m.hi - price) / (m.hi - m.lo) * m.plotH;
  }
  function xToIdxF(x){
    if (!lastDrawMeta) return null;
    const m = lastDrawMeta;
    return m.startF + (x - m.padL) / m.candleW;
  }
  function idxToXPx(idx){
    if (!lastDrawMeta) return null;
    const m = lastDrawMeta;
    return m.padL + (idx - m.startF + 0.5) * m.candleW;
  }

  /* ============================================================
     DRAWING TOOLS (trend line / horizontal line / rectangle)
     ============================================================ */
  // Gambar disimpan per SIMBOL dan berjangkar WAKTU (bukan indeks candle), sehingga tetap di tempat yang benar
  // saat timeframe diganti atau data dimuat ulang, dan ikut tersimpan di browser.
  // Gambar disimpan per AKUN (uid, atau "tamu" bila belum masuk) dan per MODE:
  //   scope "live"     = mode Lihat + Normal (berbagi)
  //   scope "backtest" = mode Backtest (terpisah; hilang dari tampilan di mode lain)
  // Titik gambar berjangkar WAKTU (bukan indeks candle) supaya tetap benar saat timeframe diganti.
  function drawScope(){ return appMode === "backtest" ? "backtest" : "live"; }
  function getDrawings(){
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return [];
    const sd = drawBag.drawings[drawScope()];
    return sd[scr.symbol] || (sd[scr.symbol] = []);
  }
  function clearActiveDrawings(){
    const scr = getActiveScreen();
    if (scr && scr.symbol) drawBag.drawings[drawScope()][scr.symbol] = [];
  }
  function curData(){
    const scr = getActiveScreen();
    return scr && scr.symbol && library[scr.symbol] ? library[scr.symbol][scr.timeframe] || null : null;
  }
  function idxToTime(d, f){
    const n = d.n;
    if (n === 0) return 0;
    if (n === 1) return d.time[0];
    if (f <= 0) return d.time[0] + f * (d.time[1] - d.time[0]);
    if (f >= n - 1) return d.time[n-1] + (f - (n - 1)) * (d.time[n-1] - d.time[n-2]);
    const i = Math.floor(f);
    return d.time[i] + (f - i) * (d.time[i+1] - d.time[i]);
  }
  function timeToIdx(d, t){
    const n = d.n;
    if (n <= 1) return 0;
    if (t <= d.time[0]) return (t - d.time[0]) / (d.time[1] - d.time[0]);
    if (t >= d.time[n-1]) return (n - 1) + (t - d.time[n-1]) / (d.time[n-1] - d.time[n-2]);
    const i = upperBound(d.time, t, 0, n) - 1, span = d.time[i+1] - d.time[i];
    return i + (span > 0 ? (t - d.time[i]) / span : 0);
  }
  function xToTime(x){
    const d = curData(), f = xToIdxF(x);
    return d && f !== null ? idxToTime(d, f) : null;
  }
  const DRAW_STORE_KEY = "alhaza_drawstore_v2";
  const DRAW_KEY_V1 = "alhaza_drawings_v1", TOOL_DEFAULTS_KEY_V1 = "alhaza_tool_defaults_v1";   // format lama (dimigrasi ke akun tamu)
  const DRAW_TYPES = ["trend","hline","rect","fib","ray","extended"];
  let drawAccount = "guest";
  let drawBag = newDrawBag();      // data akun aktif: gambar per scope, template, bawaan per tool
  let lastDrawSave = "", cloudPushTimer = null, drawCloudReady = false, drawCloudWarned = false;
  function newDrawBag(){ return { updatedAt:0, drawings:{ live:{}, backtest:{} }, templates:{}, defaults:{} }; }
  function validDrawing(dr){
    const ok = (p) => p && isFinite(p.t) && isFinite(p.price);
    return !!(dr && typeof dr.id === "number" && DRAW_TYPES.includes(dr.type) && ok(dr.p1) && ok(dr.p2));
  }
  function readDrawStore(){
    try{ const r = JSON.parse(localStorage.getItem(DRAW_STORE_KEY) || "null"); if (r && r.v === 2 && r.accounts) return r; }catch(err){ /* rusak */ }
    return { v:2, accounts:{} };
  }
  function sanitizeBag(raw){
    const bag = newDrawBag();
    if (!raw || typeof raw !== "object") return bag;
    bag.updatedAt = +raw.updatedAt || 0;
    ["live","backtest"].forEach(sc => {
      const src = raw.drawings && raw.drawings[sc];
      if (!src || typeof src !== "object") return;
      Object.keys(src).forEach(sym => { if (Array.isArray(src[sym])) bag.drawings[sc][sym] = src[sym].filter(validDrawing).map(withDefaults); });
    });
    DRAW_TYPES.forEach(t => {
      if (raw.templates && Array.isArray(raw.templates[t]))
        bag.templates[t] = raw.templates[t].filter(x => x && typeof x.name === "string" && x.settings && typeof x.settings === "object")
          .slice(0, 30).map(x => ({ name:x.name.slice(0, 40), settings: normalizeSettings(t, deepClone(x.settings)) }));
      if (raw.defaults && raw.defaults[t] && typeof raw.defaults[t] === "object") bag.defaults[t] = raw.defaults[t];
    });
    return bag;
  }
  function serializeBag(){
    drawBag.defaults = toolDefaults;
    return JSON.stringify({ drawings:drawBag.drawings, templates:drawBag.templates, defaults:drawBag.defaults });
  }
  function applyBag(bag){
    drawBag = bag;
    toolDefaults = mergeDefaults(bag.defaults);
    let maxId = 0;
    ["live","backtest"].forEach(sc => Object.keys(bag.drawings[sc]).forEach(sym => bag.drawings[sc][sym].forEach(dr => { if (dr.id > maxId) maxId = dr.id; })));
    if (maxId >= nextDrawingId) nextDrawingId = maxId + 1;
    selectedDrawingId = null; activeDrawingDraft = null;
    lastDrawSave = serializeBag();
    requestDraw();
  }
  function migrateV1(){
    const bag = newDrawBag();
    try{
      const raw = JSON.parse(localStorage.getItem(DRAW_KEY_V1) || "null");
      if (raw && raw.v === 1 && raw.items) Object.keys(raw.items).forEach(sym => { if (Array.isArray(raw.items[sym])) bag.drawings.live[sym] = raw.items[sym].filter(validDrawing); });
      const td = JSON.parse(localStorage.getItem(TOOL_DEFAULTS_KEY_V1) || "null");
      if (td && typeof td === "object") DRAW_TYPES.forEach(t => { if (td[t]) bag.defaults[t] = td[t]; });
    }catch(err){ /* abaikan */ }
    return sanitizeBag(bag);
  }
  function loadDrawStore(uid){
    drawAccount = uid || "guest";
    const raw = readDrawStore().accounts[drawAccount];
    applyBag(raw ? sanitizeBag(raw) : (drawAccount === "guest" ? migrateV1() : newDrawBag()));
  }
  function writeLocalStore(json, updatedAt){
    try{
      const st = readDrawStore();
      st.accounts[drawAccount] = Object.assign({ updatedAt }, JSON.parse(json));
      localStorage.setItem(DRAW_STORE_KEY, JSON.stringify(st));
    }catch(err){ /* penyimpanan penuh / diblokir */ }
  }
  function saveDrawingsIfChanged(){
    const json = serializeBag();
    if (json === lastDrawSave) return;
    lastDrawSave = json;
    drawBag.updatedAt = Date.now();
    writeLocalStore(json, drawBag.updatedAt);
    scheduleCloudPush();
  }
  // ---- sinkron cloud: users/{uid}/settings/drawings  (butuh Security Rules; lihat README)
  function drawCloudRef(){
    const user = fbAuth && fbAuth.currentUser;
    return user && fbDb ? fbDb.collection("users").doc(user.uid).collection("settings").doc("drawings") : null;
  }
  function drawCloudError(err){
    drawCloudReady = false;
    if (drawCloudWarned) return;
    drawCloudWarned = true;
    toast("Sinkron gambar ke cloud gagal (" + authTranslateError(err) + "). Gambar tetap tersimpan di browser ini — periksa Security Rules Firestore (lihat README).");
  }
  function scheduleCloudPush(){
    if (!drawCloudReady) return;
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(pushDrawCloud, 2500);
  }
  async function pushDrawCloud(){
    const ref = drawCloudRef();
    if (!ref) return;
    const json = serializeBag();
    if (json.length > 900000){ toast("Data gambar terlalu besar untuk disinkron ke cloud (batas ~1 MB) — hapus sebagian gambar."); return; }
    try{ await ref.set({ json, updatedAt: drawBag.updatedAt || Date.now() }); }
    catch(err){ drawCloudError(err); }
  }
  function bagHasData(){
    return DRAW_TYPES.some(t => (drawBag.templates[t] || []).length || drawBag.defaults[t]) ||
      ["live","backtest"].some(sc => Object.keys(drawBag.drawings[sc]).some(sym => drawBag.drawings[sc][sym].length));
  }
  async function pullDrawCloud(){
    const ref = drawCloudRef();
    if (!ref) return;
    try{
      const snap = await ref.get();
      if (snap.exists){
        const d = snap.data(), cloudAt = +d.updatedAt || 0;
        if (cloudAt > drawBag.updatedAt){
          const bag = sanitizeBag(JSON.parse(d.json));
          bag.updatedAt = cloudAt;
          applyBag(bag);
          writeLocalStore(serializeBag(), cloudAt);
        } else if (cloudAt < drawBag.updatedAt){
          drawCloudReady = true; await pushDrawCloud();
        }
      } else if (bagHasData()){
        drawCloudReady = true; await pushDrawCloud();
      }
      drawCloudReady = true;
    }catch(err){ drawCloudError(err); }
  }
  // ganti akun (login / logout): simpan akun lama, muat data akun baru
  function switchDrawAccount(user){
    saveDrawingsIfChanged();
    clearTimeout(cloudPushTimer);
    drawCloudReady = false; drawCloudWarned = false;
    loadDrawStore(user ? user.uid : "guest");
    if (user) pullDrawCloud();
  }
  function onDrawScopeChanged(){   // pindah mode: seleksi/draf/dialog gambar tidak ikut terbawa
    selectedDrawingId = null; activeDrawingDraft = null;
    if (dsState) dsCancel();
    if (drawTool !== "cursor") setDrawTool("cursor");
    requestDraw();
  }
  function setDrawTool(tool){
    drawTool = tool;
    activeDrawingDraft = null;
    document.querySelectorAll(".dtool[data-tool]").forEach(b => b.classList.toggle("active", b.dataset.tool === tool));
    chartCanvas.classList.toggle("drawing", tool !== "cursor");
    if (tool !== "cursor") selectedDrawingId = null;
    if (typeof refreshToolStyleBtn === "function") refreshToolStyleBtn();
    requestDraw();
  }
  document.querySelectorAll(".dtool[data-tool]").forEach(btn => {
    btn.addEventListener("click", () => setDrawTool(btn.dataset.tool));
  });
  /* ---------- hide/show all drawings (toolbar "mata") ---------- */
  el("toggleDrawingsBtn").addEventListener("click", () => {
    drawingsHidden = !drawingsHidden;
    el("toggleDrawingsBtn").classList.toggle("active", drawingsHidden);
    el("toggleDrawingsBtn").title = drawingsHidden ? "Tampilkan semua gambar" : "Sembunyikan / tampilkan semua gambar";
    const iconSpan = el("toggleDrawingsBtn").querySelector("[data-icon]");
    iconSpan.setAttribute("data-icon", drawingsHidden ? "eyeoff" : "eye");
    iconSpan.innerHTML = iconSvg(drawingsHidden ? "eyeoff" : "eye", 15);
    requestDraw();
  });

  /* ---------- trash popover: 2 pilihan — Hapus Indikator / Hapus Seluruh Gambar ---------- */
  el("clearDrawBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    const pop = el("clearPopover");
    const willOpen = pop.classList.contains("hidden");
    if (willOpen){
      const hasIndicator = anyIndicatorOn();
      const hasDrawings = !!(activeScreenId && getDrawings().length);
      el("clearIndicatorBtn").disabled = !hasIndicator;
      el("clearAllDrawingsBtn").disabled = !hasDrawings;
    }
    closeAllPopovers("clearPopover");
    pop.classList.toggle("hidden");
    el("clearDrawBtn").classList.toggle("active", willOpen);
  });
  document.addEventListener("click", (e) => {
    const pop = el("clearPopover");
    if (pop.classList.contains("hidden")) return;
    if (e.target.closest("#clearPopover") || e.target.closest("#clearDrawBtn")) return;
    pop.classList.add("hidden");
    el("clearDrawBtn").classList.remove("active");
  });
  el("clearIndicatorBtn").addEventListener("click", () => {
    if (el("clearIndicatorBtn").disabled) return;
    IND_META.forEach(m => { indicatorSettings[m.key].enabled = false; });
    indicatorSettings.crossEma = false;
    renderIndicatorPanel();
    updateIndicatorButtonState();
    requestDraw();
    el("clearPopover").classList.add("hidden");
    el("clearDrawBtn").classList.remove("active");
  });
  el("clearAllDrawingsBtn").addEventListener("click", () => {
    if (el("clearAllDrawingsBtn").disabled) return;
    if (!activeScreenId || !getDrawings().length) return;
    clearActiveDrawings();
    selectedDrawingId = null;
    requestDraw();
    el("clearPopover").classList.add("hidden");
    el("clearDrawBtn").classList.remove("active");
  });

  /* ---------- indicator popover: parameter per indikator (periode, sumber harga, warna, level RSI, crossover) ---------- */
  const IND_KEY = "alhaza_indicators_v1";
  function anyIndicatorOn(){ return IND_META.some(m => indicatorSettings[m.key].enabled); }
  function updateIndicatorButtonState(){
    el("indicatorToggleBtn").classList.toggle("active", anyIndicatorOn());
  }
  function saveIndicatorParams(){
    const out = {};
    IND_META.forEach(m => { const c = Object.assign({}, indicatorSettings[m.key]); delete c.enabled; out[m.key] = c; });
    try{ localStorage.setItem(IND_KEY, JSON.stringify(out)); }catch(err){ /* ignore */ }
  }
  function loadIndicatorParams(){
    let raw = null;
    try{ raw = JSON.parse(localStorage.getItem(IND_KEY) || "null"); }catch(err){ /* ignore */ }
    if (!raw) return;
    IND_META.forEach(m => {
      const r = raw[m.key], c = indicatorSettings[m.key];
      if (!r) return;
      c.period = Math.round(clampNum(r.period, m.minPeriod, 500, c.period));
      if (IND_SOURCES.some(s => s[0] === r.source)) c.source = r.source;
      if (typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color)) c.color = r.color;
      if (m.type === "rsi"){
        const ob = Math.round(clampNum(r.overbought, 2, 99, c.overbought));
        const os = Math.round(clampNum(r.oversold, 1, 98, c.oversold));
        if (os < ob){ c.overbought = ob; c.oversold = os; }
      }
    });
  }
  function indChanged(){ saveIndicatorParams(); updateIndicatorButtonState(); requestDraw(); }

  function renderIndicatorPanel(){
    const wrap = el("indList");
    wrap.innerHTML = IND_META.map(m => {
      const c = indicatorSettings[m.key];
      const srcOpts = IND_SOURCES.map(([v, l]) => `<option value="${v}"${c.source === v ? " selected" : ""}>${l}</option>`).join("");
      const rsiExtra = m.type === "rsi"
        ? `<label class="ind-f"><span>Jenuh beli</span><input type="number" class="ind-ob" min="2" max="99" step="1" value="${c.overbought}"></label>
           <label class="ind-f"><span>Jenuh jual</span><input type="number" class="ind-os" min="1" max="98" step="1" value="${c.oversold}"></label>` : "";
      return `<div class="ind-block" data-ind="${m.key}">
        <label class="chk-row"><input type="checkbox" class="ind-en"${c.enabled ? " checked" : ""}> <span>${m.title}</span></label>
        <div class="ind-params">
          <label class="ind-f"><span>Periode</span><input type="number" class="ind-period" min="${m.minPeriod}" max="500" step="1" value="${c.period}"></label>
          <label class="ind-f"><span>Sumber</span><select class="ind-src">${srcOpts}</select></label>
          ${rsiExtra}
          <label class="ind-f"><span>Warna</span><input type="color" class="ind-color" value="${c.color}"></label>
        </div></div>`;
    }).join("");
    el("indCrossChk").checked = !!indicatorSettings.crossEma;
    wrap.querySelectorAll(".ind-block").forEach(box => {
      const m = IND_META.find(x => x.key === box.dataset.ind), c = indicatorSettings[m.key];
      box.querySelector(".ind-en").addEventListener("change", (e) => { c.enabled = e.target.checked; indChanged(); });
      box.querySelector(".ind-period").addEventListener("change", (e) => {
        c.period = Math.round(clampNum(e.target.value, m.minPeriod, 500, c.period));
        e.target.value = c.period; indChanged();
      });
      box.querySelector(".ind-src").addEventListener("change", (e) => { c.source = e.target.value; indChanged(); });
      box.querySelector(".ind-color").addEventListener("input", (e) => { c.color = e.target.value; indChanged(); });
      const ob = box.querySelector(".ind-ob"), os = box.querySelector(".ind-os");
      if (ob && os){
        ob.addEventListener("change", () => {
          const v = Math.round(clampNum(ob.value, 2, 99, c.overbought));
          if (v <= c.oversold) toast("Jenuh beli harus lebih besar dari jenuh jual."); else c.overbought = v;
          ob.value = c.overbought; indChanged();
        });
        os.addEventListener("change", () => {
          const v = Math.round(clampNum(os.value, 1, 98, c.oversold));
          if (v >= c.overbought) toast("Jenuh jual harus lebih kecil dari jenuh beli."); else c.oversold = v;
          os.value = c.oversold; indChanged();
        });
      }
    });
  }
  function initIndicators(){
    loadIndicatorParams();
    renderIndicatorPanel();
    el("indCrossChk").addEventListener("change", () => { indicatorSettings.crossEma = el("indCrossChk").checked; indChanged(); });
    el("indicatorToggleBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const pop = el("indicatorPopover");
      closeAllPopovers("indicatorPopover");
      pop.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      const pop = el("indicatorPopover");
      if (pop.classList.contains("hidden")) return;
      if (e.target.closest("#indicatorPopover") || e.target.closest("#indicatorToggleBtn")) return;
      pop.classList.add("hidden");
    });
  }
  el("chartTypeBtn").addEventListener("click", () => {
    chartType = chartType === "candle" ? "line" : "candle";
    el("chartTypeBtn").classList.toggle("active", chartType === "line");
    el("chartTypeBtn").innerHTML = iconSvg(chartType === "candle" ? "candlestick" : "linechart");
    requestDraw();
  });

  /* ============================================================
     RIGHT-CLICK CONTEXT MENU (grid / chart type / colors / reset)
     ============================================================ */
  const ctxMenu = el("chartCtxMenu");

  function syncCtxMenuState(){
    document.querySelectorAll('input[name="ctxChartType"]').forEach(r => { r.checked = r.value === chartType; });
    el("ctxShowGrid").checked = chartSettings.showGrid;
    el("ctxGridDensity").value = String(chartSettings.gridDensity);
    el("ctxShowCrosshair").checked = chartSettings.showCrosshair;
    const scr = getActiveScreen();
    el("ctxAutoScale").checked = !scr || !scr.priceScale || scr.priceScale.mode !== "manual";
    el("ctxUpColor").value = chartSettings.upColor;
    el("ctxDownColor").value = chartSettings.downColor;
    el("ctxDeleteDrawing").classList.toggle("hidden", !ctxMenuTarget);
    el("ctxDrawSettings").classList.toggle("hidden", !ctxMenuTarget);
  }

  /* ============================================================
     PENGATURAN GAMBAR — dialog per tool (ala TradingView) + TEMPLATE
     Dibuka lewat: dobel-klik gambar, klik-kanan > Pengaturan Gambar…, atau ikon gerigi di toolbar
     (gambar terpilih = pengaturan gambar itu; tool aktif = pengaturan bawaan tool itu).
     ============================================================ */
  const WIDTH_OPTS = [[1,"Tipis"],[1.4,"Normal"],[2,"Tebal"],[3,"Sangat tebal"],[4,"Ekstra tebal"]];
  const STYLE_OPTS = [["solid","Solid"],["dashed","Putus-putus"],["dotted","Titik-titik"]];
  const H_OPTS = [["left","Kiri"],["center","Tengah"],["right","Kanan"]];
  const V_OPTS = [["top","Atas"],["middle","Tengah"],["bottom","Bawah"]];
  const FONT_OPTS = [10,11,12,13,14,16,18,20,24].map(v => [v, String(v)]);
  const FIB_EXTRA_COLORS = ["#9c27b0","#e91e63","#00bcd4","#8bc34a","#ffc107"];
  let dsState = null;      // {type, mode:"drawing"|"defaults", target, work, snapshot, tplName}
  const escAttr = (v) => String(v === undefined || v === null ? "" : v).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
  const dsSel = (k, opts, val) => `<select class="ds-select" data-k="${k}" data-t="${typeof opts[0][0] === "number" ? "num" : "str"}">` +
    opts.map(([v, l]) => `<option value="${v}"${String(v) === String(val) ? " selected" : ""}>${l}</option>`).join("") + "</select>";
  const dsChk = (k, val) => `<input type="checkbox" data-k="${k}"${val ? " checked" : ""}>`;
  const dsColor = (k, val) => `<input type="color" data-k="${k}" value="${escAttr(/^#[0-9a-f]{6}$/i.test(val || "") ? val : DRAW_DEFAULT_COLOR)}">`;
  const dsRange = (k, val) => `<input type="range" min="0" max="100" step="1" data-k="${k}" data-t="num" value="${+val || 0}"><b class="ds-val" data-valfor="${k}">${+val || 0}%</b>`;
  const dsRow = (label, inner, cls) => `<div class="ds-row${cls ? " " + cls : ""}"><span class="ds-label">${label}</span><div class="ds-ctl">${inner}</div></div>`;
  const fmtLv = (v, pct) => String(+((pct ? v * 100 : v)).toFixed(3));

  function dsLevelsHtml(s){
    const pct = s.levelMode === "percent";
    const rows = s.levels.map((lv, i) => `<div class="ds-level${s.oneColor ? " ds-level-dim" : ""}">
      <input type="checkbox" data-lv="${i}" data-lf="enabled"${lv.enabled !== false ? " checked" : ""}>
      <input type="number" class="ds-num" step="any" data-lv="${i}" data-lf="value" value="${fmtLv(lv.value, pct)}">
      <span class="ds-unit">${pct ? "%" : ""}</span>
      <input type="color" data-lv="${i}" data-lf="color" value="${escAttr(/^#[0-9a-f]{6}$/i.test(lv.color || "") ? lv.color : "#787b86")}">
      <button type="button" class="ds-x" data-act="dellevel" data-i="${i}" title="Hapus level">×</button></div>`).join("");
    return `<div class="ds-sec">Level</div><div class="ds-levels">${rows}</div>
      <div class="ds-addlevel"><input type="number" step="any" id="dsAddLevelInput" class="ds-num" placeholder="${pct ? "mis. 161.8" : "mis. 1.618"}">
        <button type="button" class="mini-btn ds-mini" data-act="addlevel">+ Tambah level</button>
        <button type="button" class="mini-btn ds-mini" data-act="resetlevels">Reset level</button></div>`;
  }
  function dsBodyHtml(type, s){
    const line = dsRow("Garis", dsSel("width", WIDTH_OPTS, s.width) + dsSel("lineStyle", STYLE_OPTS, s.lineStyle));
    if (type === "trend") return dsRow("Warna", dsColor("color", s.color)) + line +
      dsRow("Perpanjang kiri", dsChk("extendLeft", s.extendLeft)) + dsRow("Perpanjang kanan", dsChk("extendRight", s.extendRight)) +
      dsRow("Tampilkan harga ujung", dsChk("showPrice", s.showPrice));
    if (type === "ray" || type === "extended") return dsRow("Warna", dsColor("color", s.color)) + line + dsRow("Tampilkan harga ujung", dsChk("showPrice", s.showPrice));
    if (type === "hline") return dsRow("Warna", dsColor("color", s.color)) + line + dsRow("Tampilkan harga", dsChk("showPrice", s.showPrice)) +
      dsRow("Teks", `<input type="text" class="ds-text" data-k="text" data-t="str" maxlength="40" placeholder="Teks di garis…" value="${escAttr(s.text)}">`) +
      dsRow("Posisi teks", dsSel("textH", H_OPTS, s.textH));
    if (type === "rect") return dsRow("Garis tepi", dsChk("border", s.border) + dsColor("color", s.color)) + line +
      dsRow("Latar", dsChk("fill", s.fill) + dsColor("fillColor", s.fillColor)) +
      dsRow("Transparansi latar", dsRange("fillOpacity", s.fillOpacity));
    // fibonacci — sama seperti dialog TradingView
    return dsRow("Gunakan satu warna", dsChk("oneColor", s.oneColor) + dsColor("color", s.color)) + line +
      dsRow("Latar", dsChk("fill", s.fill) + dsRange("fillOpacity", s.fillOpacity)) +
      dsRow("Membalik", dsChk("reverse", s.reverse)) +
      dsRow("Harga", dsChk("showPrice", s.showPrice)) +
      dsRow("Level-Level", dsChk("showLevels", s.showLevels) + dsSel("levelMode", [["percent","Persen"],["value","Nilai"]], s.levelMode)) +
      dsRow("Label", dsSel("labelH", H_OPTS, s.labelH) + dsSel("labelV", V_OPTS, s.labelV)) +
      dsRow("Teks", dsChk("showText", s.showText) + `<input type="text" class="ds-text" data-k="text" data-t="str" maxlength="40" placeholder="Teks…" value="${escAttr(s.text)}">`) +
      dsRow("Posisi teks", dsSel("textH", H_OPTS, s.textH) + dsSel("textV", V_OPTS, s.textV)) +
      dsRow("Ukuran font", dsSel("fontSize", FONT_OPTS, s.fontSize)) +
      dsRow("Perpanjang garis", dsChk("extendRight", s.extendRight)) +
      dsRow("Level fib berbasis skala log", dsChk("logScale", s.logScale), "ds-row-wide") +
      dsLevelsHtml(s);
  }
  function renderDsTemplates(selected){
    const list = drawBag.templates[dsState.type] || [], sel = el("dsTemplate");
    sel.innerHTML = "";
    const o0 = document.createElement("option"); o0.value = ""; o0.textContent = list.length ? "Template…" : "Template (belum ada)"; sel.appendChild(o0);
    list.forEach(t => { const o = document.createElement("option"); o.value = t.name; o.textContent = t.name; sel.appendChild(o); });
    sel.value = selected || "";
  }
  function renderDsBody(){
    if (!dsState) return;
    const label = DRAW_LABELS[dsState.type] || dsState.type;
    el("dsTitle").textContent = dsState.mode === "defaults" ? "Pengaturan bawaan — " + label : label + " — Pengaturan";
    el("dsBody").innerHTML = dsBodyHtml(dsState.type, dsState.work);
    el("dsDefaultBtn").classList.toggle("hidden", dsState.mode === "defaults");
    renderDsTemplates(dsState.tplName);
  }
  function showDrawSettings(){
    el("dsTplNameRow").classList.add("hidden");
    renderDsBody();
    el("drawSettingsModal").classList.remove("hidden");
    requestDraw();
  }
  function openDrawSettings(id){
    const dr = getDrawings().find(x => x.id === id);
    if (!dr) return;
    withDefaults(dr);
    selectedDrawingId = id;
    dsState = { type: dr.type, mode: "drawing", target: dr, work: dr, snapshot: pickSettings(dr, dr.type), tplName: "" };
    showDrawSettings();
  }
  function openToolDefaults(type){
    dsState = { type, mode: "defaults", target: null, work: deepClone(toolDefaults[type]), snapshot: null, tplName: "" };
    showDrawSettings();
  }
  function closeDrawSettings(){
    dsState = null;
    el("drawSettingsModal").classList.add("hidden");
    requestDraw();
  }
  function dsCancel(){
    if (dsState && dsState.mode === "drawing") applySettings(dsState.target, dsState.snapshot, dsState.type);
    closeDrawSettings();
  }
  function dsOk(){
    if (!dsState) return;
    if (dsState.mode === "defaults") toolDefaults[dsState.type] = pickSettings(dsState.work, dsState.type);
    closeDrawSettings();
    saveDrawingsIfChanged();
  }
  function dsOnInput(e){
    const t = e.target;
    if (!dsState || !t || !t.dataset) return;
    const w = dsState.work;
    if (t.dataset.lv !== undefined){            // baris level Fibonacci
      const lv = w.levels[+t.dataset.lv];
      if (!lv) return;
      const f = t.dataset.lf;
      if (f === "enabled") lv.enabled = !!t.checked;
      else if (f === "color") lv.color = t.value;
      else if (f === "value"){ const x = parseFloat(t.value); if (!isFinite(x)) return; lv.value = w.levelMode === "percent" ? x / 100 : x; }
      requestDraw();
      return;
    }
    const k = t.dataset.k;
    if (!k) return;
    let v;
    if (t.type === "checkbox") v = !!t.checked;
    else if (t.dataset.t === "num") v = parseFloat(t.value);
    else v = t.value;
    if (typeof v === "number" && !isFinite(v)) return;
    w[k] = v;
    if (t.type === "range") el("dsBody").querySelectorAll('[data-valfor="' + k + '"]').forEach(b => { b.textContent = v + "%"; });
    if (k === "levelMode" || k === "oneColor") renderDsBody();   // satuan / peredupan warna level berubah
    requestDraw();
  }
  function dsOnClick(e){
    const t = e.target, act = t && t.dataset && t.dataset.act;
    if (!act || !dsState) return;
    const w = dsState.work;
    if (act === "dellevel") w.levels.splice(+t.dataset.i, 1);
    else if (act === "resetlevels") w.levels = defaultFibLevels();
    else if (act === "addlevel"){
      const x = parseFloat(el("dsAddLevelInput").value);
      if (!isFinite(x)){ toast("Isi angka level dulu."); return; }
      const ratio = w.levelMode === "percent" ? x / 100 : x;
      if (w.levels.some(l => Math.abs(l.value - ratio) < 1e-9)){ toast("Level itu sudah ada."); return; }
      if (w.levels.length >= 30){ toast("Maksimal 30 level."); return; }
      w.levels.push({ value: ratio, color: FIB_EXTRA_COLORS[w.levels.length % FIB_EXTRA_COLORS.length], enabled: true });
      w.levels.sort((a, b) => a.value - b.value);
    }
    renderDsBody();
    requestDraw();
  }
  function dsTemplateChanged(){
    const name = el("dsTemplate").value;
    dsState.tplName = name;
    if (!name) return;
    const tpl = (drawBag.templates[dsState.type] || []).find(x => x.name === name);
    if (!tpl) return;
    applySettings(dsState.work, tpl.settings, dsState.type);
    renderDsBody();
    requestDraw();
  }
  function dsSaveTemplate(){
    const name = el("dsTplName").value.trim().slice(0, 40);
    if (!name){ toast("Isi nama template dulu."); return; }
    const list = drawBag.templates[dsState.type] = drawBag.templates[dsState.type] || [];
    const i = list.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
    const entry = { name, settings: pickSettings(dsState.work, dsState.type) };
    if (i >= 0) list[i] = entry;
    else { if (list.length >= 30){ toast("Maksimal 30 template per tool."); return; } list.push(entry); }
    dsState.tplName = name;
    el("dsTplNameRow").classList.add("hidden");
    renderDsTemplates(name);
    saveDrawingsIfChanged();
    toast("Template \"" + name + "\" tersimpan.");
  }
  function dsDeleteTemplate(){
    const name = el("dsTemplate").value;
    if (!name){ toast("Pilih template yang ingin dihapus."); return; }
    const list = drawBag.templates[dsState.type] || [];
    drawBag.templates[dsState.type] = list.filter(x => x.name !== name);
    dsState.tplName = "";
    renderDsTemplates("");
    saveDrawingsIfChanged();
    toast("Template \"" + name + "\" dihapus.");
  }
  function refreshToolStyleBtn(){
    el("toolStyleBtn").title = drawTool !== "cursor" ? "Pengaturan bawaan — " + (DRAW_LABELS[drawTool] || drawTool) : "Pengaturan gambar (klik gambar atau pilih tool dulu)";
  }
  function initDrawSettings(){
    el("dsBody").addEventListener("input", dsOnInput);
    el("dsBody").addEventListener("change", dsOnInput);
    el("dsBody").addEventListener("click", dsOnClick);
    el("dsOkBtn").addEventListener("click", dsOk);
    el("dsCancelBtn").addEventListener("click", dsCancel);
    el("dsCloseBtn").addEventListener("click", dsCancel);
    el("drawSettingsModal").addEventListener("mousedown", (e) => { if (e.target === el("drawSettingsModal")) dsCancel(); });
    el("dsDefaultBtn").addEventListener("click", () => {
      if (!dsState) return;
      toolDefaults[dsState.type] = pickSettings(dsState.work, dsState.type);
      saveDrawingsIfChanged();
      toast("Dijadikan bawaan untuk " + (DRAW_LABELS[dsState.type] || "tool ini") + " baru.");
    });
    el("dsTemplate").addEventListener("change", dsTemplateChanged);
    el("dsTplSave").addEventListener("click", () => { el("dsTplNameRow").classList.remove("hidden"); el("dsTplName").value = dsState ? dsState.tplName : ""; el("dsTplName").focus(); });
    el("dsTplCancel").addEventListener("click", () => el("dsTplNameRow").classList.add("hidden"));
    el("dsTplConfirm").addEventListener("click", dsSaveTemplate);
    el("dsTplName").addEventListener("keydown", (e) => { if (e.key === "Enter"){ e.preventDefault(); dsSaveTemplate(); } });
    el("dsTplDel").addEventListener("click", dsDeleteTemplate);
    el("ctxDrawSettings").addEventListener("click", () => {
      const id = ctxMenuTarget ? ctxMenuTarget.drawingId : null;
      closeContextMenu();
      if (id !== null) openDrawSettings(id);
    });
    el("toolStyleBtn").addEventListener("click", () => {
      if (selectedDrawingId !== null && getDrawings().some(d => d.id === selectedDrawingId)) openDrawSettings(selectedDrawingId);
      else if (drawTool !== "cursor" && toolDefaults[drawTool]) openToolDefaults(drawTool);
      else toast("Klik sebuah gambar, atau pilih tool gambar dulu, untuk membuka pengaturannya.");
    });
    refreshToolStyleBtn();
  }

  function openContextMenu(clientX, clientY){
    syncCtxMenuState();
    ctxMenu.classList.remove("hidden");
    // measure then clamp inside viewport
    const mw = ctxMenu.offsetWidth || 236, mh = ctxMenu.offsetHeight || 300;
    const x = Math.min(clientX, window.innerWidth - mw - 8);
    const y = Math.min(clientY, window.innerHeight - mh - 8);
    ctxMenu.style.left = Math.max(4,x) + "px";
    ctxMenu.style.top = Math.max(4,y) + "px";
  }
  function closeContextMenu(){
    ctxMenu.classList.add("hidden");
    ctxMenuTarget = null;
  }

  chartCanvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const rect = chartCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const dHit = findDrawingHitAt(mx,my);
    ctxMenuTarget = dHit ? { drawingId: dHit.id } : null;
    if (dHit){ selectedDrawingId = dHit.id; requestDraw(); }
    openContextMenu(e.clientX, e.clientY);
  });
  document.addEventListener("click", (e) => {
    if (!ctxMenu.classList.contains("hidden") && !ctxMenu.contains(e.target)) closeContextMenu();
  });
  window.addEventListener("blur", closeContextMenu);
  window.addEventListener("resize", closeContextMenu);

  document.querySelectorAll('input[name="ctxChartType"]').forEach(r => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      chartType = r.value;
      el("chartTypeBtn").classList.toggle("active", chartType === "line");
      el("chartTypeBtn").innerHTML = iconSvg(chartType === "candle" ? "candlestick" : "linechart");
      requestDraw();
    });
  });
  el("ctxShowGrid").addEventListener("change", () => {
    chartSettings.showGrid = el("ctxShowGrid").checked;
    requestDraw();
  });
  el("ctxGridDensity").addEventListener("change", () => {
    chartSettings.gridDensity = parseInt(el("ctxGridDensity").value, 10) || 6;
    requestDraw();
  });
  el("ctxShowCrosshair").addEventListener("change", () => {
    chartSettings.showCrosshair = el("ctxShowCrosshair").checked;
    requestDraw();
  });
  el("ctxAutoScale").addEventListener("change", () => {
    const scr = getActiveScreen();
    if (!scr) return;
    scr.priceScale = el("ctxAutoScale").checked ? { mode:"auto" } : { mode:"manual", lo:lastDrawMeta?lastDrawMeta.lo:0, hi:lastDrawMeta?lastDrawMeta.hi:1 };
    requestDraw();
  });
  el("ctxUpColor").addEventListener("input", () => {
    chartSettings.upColor = el("ctxUpColor").value;
    candleColorsCustomized = true;
    requestDraw();
  });
  el("ctxDownColor").addEventListener("input", () => {
    chartSettings.downColor = el("ctxDownColor").value;
    candleColorsCustomized = true;
    requestDraw();
  });
  function resetChartView(){
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const d = library[scr.symbol][scr.timeframe];
    scr.view.end = scr.replay.active ? scr.replay.index : d.n - 1;
    scr.view.count = Math.min(140, d.n);
    scr.priceScale = { mode: "auto" };
    requestDraw();
  }
  el("ctxResetView").addEventListener("click", () => {
    resetChartView();
    closeContextMenu();
  });
  el("autoFitBtn").addEventListener("click", resetChartView);
  el("ctxDeleteDrawing").addEventListener("click", () => {
    if (ctxMenuTarget){
      const list = getDrawings();
      const i = list.findIndex(x => x.id === ctxMenuTarget.drawingId);
      if (i !== -1) list.splice(i,1);
      selectedDrawingId = null;
    }
    requestDraw();
    closeContextMenu();
  });
  el("ctxClearDrawings").addEventListener("click", () => {
    if (activeScreenId && getDrawings().length && confirm("Hapus semua gambar di chart ini?")){
      clearActiveDrawings();
      selectedDrawingId = null;
      requestDraw();
    }
    closeContextMenu();
  });

  const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const FIB_COLORS = ["#787b86","#f23645","#ff9800","#4caf50","#089981","#2962ff","#787b86"];
  const DRAW_DEFAULT_COLOR = "#4f8cff";
  const DRAW_LABELS = { trend:"Trend Line", hline:"Garis Horizontal", rect:"Kotak", fib:"Fibonacci", ray:"Ray", extended:"Garis Extended" };

  function defaultFibLevels(){
    return FIB_LEVELS.map((v,i) => ({ value: v, color: FIB_COLORS[i % FIB_COLORS.length], enabled: true }));
  }
  // Pengaturan lengkap tiap tool (semua yang bisa diubah lewat dialog). Menjadi bawaan gambar baru.
  function factoryToolDefaults(){
    const line = (extra) => Object.assign({ color: DRAW_DEFAULT_COLOR, width: 1.4, lineStyle: "solid" }, extra);
    return {
      trend:    line({ extendLeft:false, extendRight:false, showPrice:false }),
      ray:      line({ showPrice:false }),
      extended: line({ showPrice:false }),
      hline:    line({ lineStyle:"dashed", showPrice:true, text:"", textH:"right" }),
      rect:     line({ border:true, fill:true, fillColor: DRAW_DEFAULT_COLOR, fillOpacity:12 }),
      fib:      line({ levels: defaultFibLevels(), oneColor:false, fill:true, fillOpacity:12, reverse:false, showPrice:true,
                       showLevels:true, levelMode:"percent", labelH:"left", labelV:"middle", showText:false, text:"",
                       textH:"center", textV:"middle", fontSize:12, logScale:false, extendRight:false })
    };
  }
  function deepClone(obj){ return JSON.parse(JSON.stringify(obj)); }
  let toolDefaults = factoryToolDefaults();
  // Rapikan pengaturan lama (dashed/extend/showLabels) & lengkapi field yang belum ada.
  function normalizeSettings(type, o){
    if (o.lineStyle === undefined && o.dashed !== undefined) o.lineStyle = o.dashed ? "dashed" : "solid";
    delete o.dashed;
    if (o.extend !== undefined){ if (o.extendRight === undefined) o.extendRight = !!o.extend; delete o.extend; }
    if (o.showLabels !== undefined){ if (o.showLevels === undefined) o.showLevels = o.showLabels !== false; delete o.showLabels; }
    const base = (factoryToolDefaults()[type]) || {};
    Object.keys(base).forEach(k => { if (o[k] === undefined) o[k] = deepClone(base[k]); });
    if (type === "fib" && (!Array.isArray(o.levels) || !o.levels.length)) o.levels = defaultFibLevels();
    o.width = isFinite(+o.width) && +o.width > 0 ? +o.width : 1.4;
    if (!["solid","dashed","dotted"].includes(o.lineStyle)) o.lineStyle = "solid";
    return o;
  }
  function withDefaults(dr){ return normalizeSettings(dr.type, dr); }
  function mergeDefaults(saved){
    const base = factoryToolDefaults();
    DRAW_TYPES.forEach(t => { if (saved && saved[t]) base[t] = normalizeSettings(t, Object.assign({}, deepClone(saved[t]))); });
    return base;
  }
  function pickSettings(obj, type){
    const out = {};
    Object.keys(factoryToolDefaults()[type] || {}).forEach(k => { if (obj[k] !== undefined) out[k] = deepClone(obj[k]); });
    return out;
  }
  function applySettings(target, settings, type){
    Object.keys(settings || {}).forEach(k => { target[k] = deepClone(settings[k]); });
    return normalizeSettings(type || target.type, target);
  }
  // Pengaturan yang menempel pada setiap gambar BARU (dari bawaan tool; bisa diubah lewat dialog).
  function newDrawingExtra(type){
    return deepClone(toolDefaults[type] || toolDefaults.trend);
  }
  function hexToRgba(hex, alpha){
    hex = (hex || DRAW_DEFAULT_COLOR).replace("#","");
    if (hex.length === 3) hex = hex.split("").map(c=>c+c).join("");
    const r = parseInt(hex.substring(0,2),16), g = parseInt(hex.substring(2,4),16), b = parseInt(hex.substring(4,6),16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  const DASH_PATTERNS = { solid:[], dashed:[6,4], dotted:[2,3] };
  // harga level Fibonacci (mendukung "membalik" dan skala log)
  function fibPrice(dr, ratio){
    let a = dr.p1.price, b = dr.p2.price;
    if (dr.reverse){ const t = a; a = b; b = t; }
    if (dr.logScale && a > 0 && b > 0) return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * ratio);
    return a + (b - a) * ratio;
  }
  function drawTag(txt, x, y, align, baseline, size, color, backdrop){
    ctx.font = size + "px -apple-system,Segoe UI,Roboto,sans-serif";
    ctx.textAlign = align; ctx.textBaseline = baseline;
    if (backdrop){
      const tw = (ctx.measureText(txt) && ctx.measureText(txt).width) || txt.length * size * 0.6;
      const bx = align === "left" ? x - 2 : align === "right" ? x - tw - 3 : x - tw / 2 - 3;
      ctx.fillStyle = themeVar("--bg") || "#0a0d13";
      ctx.globalAlpha = 0.85; ctx.fillRect(bx, y - size / 2 - 1, tw + 6, size + 2); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = color;
    ctx.fillText(txt, x, y);
  }

  function drawUserDrawings(priceToY, w, h, padL, padR, padT, padB){
    drawingHitboxes = [];
    if (drawingsHidden) return;
    const dCur = curData();
    if (!dCur) return;
    const list = getDrawings();
    const items = activeDrawingDraft ? [...list, activeDrawingDraft] : list;
    const scrForSpec = getActiveScreen();
    const spec = scrForSpec && scrForSpec.symbol ? getSpec(scrForSpec.symbol) : { digits: 2 };
    const xl = padL, xr = w - padR;
    items.forEach(dr => {
      const isSelected = dr.id === selectedDrawingId;
      const color = dr.color || DRAW_DEFAULT_COLOR;
      const width = dr.width || 1.4;
      const dash = DASH_PATTERNS[dr.lineStyle] || (dr.dashed ? DASH_PATTERNS.dashed : []);
      const x1 = idxToXPx(timeToIdx(dCur, dr.p1.t)), y1 = priceToY(dr.p1.price);
      let x2, y2;
      if (dr.type === "hline"){ x2 = xr; y2 = y1; }
      else { x2 = idxToXPx(timeToIdx(dCur, dr.p2.t)); y2 = priceToY(dr.p2.price); }
      let hb = [x1, y1, x2, y2];        // ujung garis untuk hit-test (garis diperpanjang sampai tepi chart)
      let box = null;                   // kotak hit-test untuk kotak / fib

      ctx.save();
      ctx.strokeStyle = isSelected ? "#ffb020" : color;
      ctx.lineWidth = isSelected ? Math.max(2, width) : width;
      ctx.setLineDash(dash);

      if (dr.type === "rect"){
        const rx = Math.min(x1,x2), ry = Math.min(y1,y2), rw = Math.abs(x2-x1), rh = Math.abs(y2-y1);
        if (dr.fill){
          ctx.fillStyle = isSelected ? "rgba(255,176,32,.10)" : hexToRgba(dr.fillColor || color, (dr.fillOpacity === undefined ? 12 : dr.fillOpacity) / 100);
          ctx.fillRect(rx, ry, rw, rh);
        }
        if (dr.border !== false) ctx.strokeRect(rx, ry, rw, rh);
        box = [rx, ry, rx + rw, ry + rh];
      } else if (dr.type === "hline"){
        ctx.beginPath(); ctx.moveTo(xl, y1); ctx.lineTo(xr, y1); ctx.stroke();
        ctx.setLineDash([]);
        if (dr.showPrice) drawTag(dr.p1.price.toFixed(spec.digits), xr - 4, y1 + 3, "right", "top", 11, isSelected ? "#ffb020" : color);
        if (dr.text){
          const al = dr.textH === "left" ? "left" : dr.textH === "center" ? "center" : "right";
          drawTag(dr.text, al === "left" ? xl + 6 : al === "center" ? (xl + xr) / 2 : xr - 6, y1 - 3, al, "bottom", 12, isSelected ? "#ffb020" : color);
        }
      } else if (dr.type === "fib"){
        const levels = (dr.levels || []).filter(lv => lv.enabled !== false).slice().sort((a, b) => a.value - b.value);
        const fx1 = Math.min(x1, x2), fx2raw = Math.max(x1, x2);
        const fx2 = dr.extendRight ? Math.max(xr, fx2raw) : fx2raw;
        const colorOf = (lv) => dr.oneColor ? color : (lv.color || "#787b86");
        const fs = dr.fontSize || 12;
        const ys = levels.map(lv => priceToY(fibPrice(dr, lv.value)));
        if (dr.fill){   // latar: pita antar level, berwarna level di ujungnya
          for (let i = 1; i < levels.length; i++){
            ctx.fillStyle = hexToRgba(colorOf(levels[i]), (dr.fillOpacity === undefined ? 12 : dr.fillOpacity) / 100);
            ctx.fillRect(fx1, Math.min(ys[i-1], ys[i]), fx2 - fx1, Math.abs(ys[i] - ys[i-1]));
          }
        }
        levels.forEach((lv, i) => {
          const price = fibPrice(dr, lv.value), y = ys[i], col = isSelected ? "#ffb020" : colorOf(lv);
          ctx.strokeStyle = col;
          ctx.lineWidth = isSelected ? Math.max(2, width) : width;
          ctx.setLineDash(dash);
          ctx.beginPath(); ctx.moveTo(fx1, y); ctx.lineTo(fx2, y); ctx.stroke();
          ctx.setLineDash([]);
          const parts = [];
          if (dr.showLevels !== false) parts.push(dr.levelMode === "value" ? String(+lv.value.toFixed(3)) : (lv.value * 100).toFixed(1) + "%");
          if (dr.showPrice !== false) parts.push(price.toFixed(spec.digits));
          if (parts.length){
            const al = dr.labelH === "right" ? "right" : dr.labelH === "center" ? "center" : "left";
            const lx = al === "left" ? fx1 + 4 : al === "right" ? fx2 - 4 : (fx1 + fx2) / 2;
            const lv_ = dr.labelV === "top" ? ["bottom", y - 3] : dr.labelV === "bottom" ? ["top", y + 3] : ["middle", y];
            drawTag(parts.join("  "), lx, lv_[1], al, lv_[0], fs, col, dr.labelV !== "top" && dr.labelV !== "bottom");
          }
        });
        if (dr.showText && dr.text && levels.length){
          const yA = priceToY(fibPrice(dr, 0)), yB = priceToY(fibPrice(dr, 1));
          const top = Math.min(yA, yB), bot = Math.max(yA, yB);
          const al = dr.textH === "left" ? "left" : dr.textH === "right" ? "right" : "center";
          const tx = al === "left" ? fx1 + 6 : al === "right" ? fx2 - 6 : (fx1 + fx2) / 2;
          const ty = dr.textV === "top" ? [top + 4, "top"] : dr.textV === "bottom" ? [bot - 4, "bottom"] : [(top + bot) / 2, "middle"];
          drawTag(dr.text, tx, ty[0], al, ty[1], fs + 1, isSelected ? "#ffb020" : color);
        }
        const yMin = ys.length ? Math.min(...ys, y1, y2) : Math.min(y1, y2), yMax = ys.length ? Math.max(...ys, y1, y2) : Math.max(y1, y2);
        box = [fx1, yMin, fx2, yMax];
      } else {   // trend / ray / extended
        let ax = x1, ay = y1, bx = x2, by = y2;
        const dx = x2 - x1;
        if (dx !== 0){
          const m = (y2 - y1) / dx, yAt = (x) => y1 + m * (x - x1);
          let extL = false, extR = false;
          if (dr.type === "extended"){ extL = extR = true; }
          else if (dr.type === "ray"){ if (dx > 0) extR = true; else extL = true; }
          else { extL = !!dr.extendLeft; extR = !!dr.extendRight; }
          const leftIsP1 = x1 <= x2;
          let sx = leftIsP1 ? x1 : x2, sy = leftIsP1 ? y1 : y2, ex = leftIsP1 ? x2 : x1, ey = leftIsP1 ? y2 : y1;
          if (extL){ sx = xl; sy = yAt(xl); }
          if (extR){ ex = xr; ey = yAt(xr); }
          ax = sx; ay = sy; bx = ex; by = ey;
        }
        hb = [ax, ay, bx, by];
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.setLineDash([]);
        if (dr.showPrice){
          const col = isSelected ? "#ffb020" : color;
          drawTag(dr.p1.price.toFixed(spec.digits), x1, y1 - 6, "center", "bottom", 11, col);
          drawTag(dr.p2.price.toFixed(spec.digits), x2, y2 - 6, "center", "bottom", 11, col);
        }
      }
      ctx.restore();

      if (dr.id != null){
        // hit-box untuk semua gambar (geser badan) + handle untuk gambar terpilih
        if (box) drawingHitboxes.push({ id:dr.id, kind: dr.type === "fib" ? "body-fib" : "body-rect", x1:box[0], y1:box[1], x2:box[2], y2:box[3] });
        else if (dr.type === "hline") drawingHitboxes.push({ id:dr.id, kind:"body-hline", y: y1, x1: padL, x2: x2 });
        else drawingHitboxes.push({ id:dr.id, kind:"body-line", x1:hb[0], y1:hb[1], x2:hb[2], y2:hb[3] });
        if (isSelected){
          [["p1",x1,y1]].concat(dr.type === "hline" ? [] : [["p2",x2,y2]]).forEach(([handle,hx,hy]) => {
            ctx.save();
            ctx.fillStyle = "#ffb020";
            ctx.beginPath(); ctx.arc(hx,hy,5,0,Math.PI*2); ctx.fill();
            ctx.strokeStyle = "#0a0d13"; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.restore();
            drawingHitboxes.push({ id:dr.id, kind:"handle-"+handle, x1:hx-7,y1:hy-7,x2:hx+7,y2:hy+7 });
          });
        }
      }
    });
  }

  function distToSegment(px,py,x1,y1,x2,y2){
    const dx=x2-x1, dy=y2-y1;
    const len2 = dx*dx+dy*dy;
    let t = len2 ? ((px-x1)*dx+(py-y1)*dy)/len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = x1+t*dx, cy = y1+t*dy;
    return Math.hypot(px-cx, py-cy);
  }
  function findDrawingHitAt(mx,my){
    // handles first (topmost priority), then bodies
    const handles = drawingHitboxes.filter(hb => hb.kind.startsWith("handle-"));
    for (const hb of handles){ if (mx>=hb.x1&&mx<=hb.x2&&my>=hb.y1&&my<=hb.y2) return hb; }
    for (const hb of drawingHitboxes){
      if (hb.kind === "body-rect" || hb.kind === "body-fib"){
        if (mx>=hb.x1-4&&mx<=hb.x2+4&&my>=hb.y1-4&&my<=hb.y2+4){
          const nearEdge = mx<=hb.x1+4||mx>=hb.x2-4||my<=hb.y1+4||my>=hb.y2-4;
          if (nearEdge || (mx>hb.x1&&mx<hb.x2&&my>hb.y1&&my<hb.y2)) return hb;
        }
      } else if (hb.kind === "body-hline"){
        if (mx>=hb.x1 && mx<=hb.x2 && Math.abs(my-hb.y) <= 5) return hb;
      } else if (hb.kind === "body-line"){
        if (distToSegment(mx,my,hb.x1,hb.y1,hb.x2,hb.y2) <= 6) return hb;
      }
    }
    return null;
  }

  /* ============================================================
     MOUSE: hover / pan / zoom (anchored on cursor, TradingView-style) / pick-start / pick-price
     / price-axis drag-to-scale
     ============================================================ */
  let lastMoveTime = 0, lastMoveX = 0, dragVelocity = 0;
  const AXIS_W = 68; // must match padR used in draw()

  const DRAFT_LINE_HIT_PX = 6;
  function findDraftLineZoneAt(my){
    return draftLineZones.find(z => Math.abs(z.y - my) <= DRAFT_LINE_HIT_PX) || null;
  }

  chartCanvas.addEventListener("mousemove", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const d = library[scr.symbol][scr.timeframe];
    const rect = chartCanvas.getBoundingClientRect();
    const padL = 8, padR = AXIS_W;
    const plotW = rect.width - padL - padR;
    const geo = getViewGeom(scr, plotW);
    const candleW = geo.candleW;
    const x = e.clientX - rect.left - padL;
    const my = e.clientY - rect.top;
    let idx = Math.floor(geo.startF + x / candleW);
    idx = Math.max(0, Math.min(d.n - 1, idx));
    hoverIndex = idx;
    hoverPriceY = my;
    hoverX = x + padL;

    const mxNow = x + padL;

    if (activeDrawingDraft){
      const price = yToPrice(my);
      const ft = xToTime(mxNow);
      if (price !== null && ft !== null) activeDrawingDraft.p2 = { t: ft, price };
      requestDraw();
      return;
    }

    if (drawingDragState){
      const price = yToPrice(my);
      const ft = xToTime(mxNow);
      const dr = getDrawings().find(z => z.id === drawingDragState.id);
      if (dr && price !== null && ft !== null){
        if (drawingDragState.mode === "handle"){
          dr[drawingDragState.handle] = { t: ft, price };
        } else if (drawingDragState.mode === "move"){
          const startPrice = yToPrice(drawingDragState.startMy);
          const startT = xToTime(drawingDragState.startMx);
          if (startPrice !== null && startT !== null){
            const dT = ft - startT;
            const dPrice = price - startPrice;
            dr.p1 = { t: drawingDragState.origP1.t + dT, price: drawingDragState.origP1.price + dPrice };
            dr.p2 = { t: drawingDragState.origP2.t + dT, price: drawingDragState.origP2.price + dPrice };
          }
        }
      }
      requestDraw();
      return;
    }

    if (dragState && dragState.mode === "draft-sl"){
      const price = yToPrice(my);
      if (price !== null) updateDraftSL(price);
      requestDraw();
      return;
    }
    if (dragState && dragState.mode === "draft-tp"){
      const price = yToPrice(my);
      if (price !== null) updateDraftTP(price);
      requestDraw();
      return;
    }
    if (dragState && dragState.mode === "draft-entry"){
      const price = yToPrice(my);
      if (price !== null) updateDraftEntry(price);
      requestDraw();
      return;
    }
    if (dragState && dragState.mode === "reprice-pending"){
      const price = yToPrice(my);
      const o = pendingOrders.find(x => x.id === dragState.id);
      if (o && price !== null){
        const delta = price - o.price;
        o.price = price;
        if (o.sl != null) o.sl += delta;
        if (o.tp != null) o.tp += delta;
      }
      renderBacktestBody();
      requestDraw();
      return;
    }

    if (dragState && dragState.mode === "scale-y"){
      const dy = my - dragState.startY;
      // dragging down = zoom out (wider range), dragging up = zoom in — same feel as TradingView
      const factor = Math.exp(dy * 0.006);
      const mid = (dragState.startLo + dragState.startHi) / 2;
      const halfRange = (dragState.startHi - dragState.startLo) / 2 * factor;
      scr.priceScale = { mode: "manual", lo: mid - halfRange, hi: mid + halfRange };
      requestDraw();
      return;
    }

    if (dragState && dragState.mode === "pan"){
      // Incremental (per-frame) delta instead of "total distance since mousedown" — this is
      // what makes the pan never feel "stuck": each frame just nudges the view from wherever
      // it currently is, so hitting a boundary never builds up a drag debt that has to be
      // undone before movement resumes in the other direction.
      const dx = e.clientX - dragState.lastX;
      const shiftCandles = -dx / candleW;
      scr.view.end = Math.max(scr.view.count-1, Math.min(maxViewEnd(scr, d), scr.view.end + shiftCandles));
      if (lastDrawMeta && lastDrawMeta.plotH){
        const dy = e.clientY - dragState.lastY;
        const priceRange = lastDrawMeta.hi - lastDrawMeta.lo;
        const priceDelta = dy * priceRange / lastDrawMeta.plotH;
        const curLo = scr.priceScale && scr.priceScale.mode === "manual" ? scr.priceScale.lo : lastDrawMeta.lo;
        const curHi = scr.priceScale && scr.priceScale.mode === "manual" ? scr.priceScale.hi : lastDrawMeta.hi;
        scr.priceScale = { mode: "manual", lo: curLo + priceDelta, hi: curHi + priceDelta };
      }
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
      const now = performance.now();
      if (lastMoveTime){
        const dt = now - lastMoveTime;
        if (dt > 0) dragVelocity = dx / dt;
      }
      lastMoveTime = now; lastMoveX = e.clientX;
    } else if (!dragState){
      const overAxis = x + padL > rect.width - padR;
      chartCanvas.classList.toggle("dragging-line", !!findDraftLineZoneAt(my) && !overAxis);
      chartCanvas.classList.toggle("scale-axis", overAxis);
    }
    requestDraw();
  });
  chartCanvas.addEventListener("mouseleave", () => { hoverIndex = null; hoverPriceY = null; hoverX = null; requestDraw(); });

  chartCanvas.addEventListener("mousedown", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const rect = chartCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;

    const hit = tradeLineHitboxes.find(hb => mx>=hb.x1 && mx<=hb.x2 && my>=hb.y1 && my<=hb.y2);
    if (hit){
      if (hit.type === "close-pos") manualClosePosition(hit.id);
      else if (hit.type === "cancel-pending") cancelPendingOrder(hit.id);
      else if (hit.type === "cancel-draft") cancelDraftOrder();
      return;
    }

    // ---- drawing tools ----
    if (drawTool !== "cursor" && mx < rect.width - AXIS_W){
      const t = xToTime(mx);
      const price = yToPrice(my);
      if (t === null || price === null) return;
      if (drawTool === "hline"){
        getDrawings().push({ id: nextDrawingId++, type:"hline", p1:{t,price}, p2:{t,price}, ...newDrawingExtra("hline") });
        setDrawTool("cursor");
        return;
      }
      if (!activeDrawingDraft){
        activeDrawingDraft = { id:null, type: drawTool, p1:{t,price}, p2:{t,price}, ...newDrawingExtra(drawTool) };
      } else {
        const list = getDrawings();
        list.push({ ...activeDrawingDraft, id: nextDrawingId++, p2:{t,price} });
        activeDrawingDraft = null;
        setDrawTool("cursor");
      }
      requestDraw();
      return;
    }
    if (drawTool === "cursor" && mx < rect.width - AXIS_W){
      const dHit = findDrawingHitAt(mx,my);
      if (dHit){
        selectedDrawingId = dHit.id;
        const dr = getDrawings().find(x => x.id === dHit.id);
        if (dr){
          if (dHit.kind === "handle-p1" || dHit.kind === "handle-p2"){
            drawingDragState = { mode:"handle", id:dr.id, handle: dHit.kind === "handle-p1" ? "p1" : "p2" };
          } else {
            drawingDragState = { mode:"move", id:dr.id, startMx:mx, startMy:my,
              origP1:{...dr.p1}, origP2:{...dr.p2} };
          }
          chartCanvas.classList.add("moving-drawing");
        }
        requestDraw();
        return;
      } else if (selectedDrawingId !== null){
        selectedDrawingId = null;
        requestDraw();
      }
    }

    const lineZone = findDraftLineZoneAt(my);
    if (lineZone && mx < rect.width - AXIS_W){
      dragState = { mode: lineZone.type === "sl" ? "draft-sl" : lineZone.type === "tp" ? "draft-tp" : "draft-entry" };
      chartCanvas.classList.add("dragging-line");
      return;
    }

    const pendZone = pendingLineZones.find(z => Math.abs(z.y - my) <= DRAFT_LINE_HIT_PX);
    if (pendZone && mx < rect.width - AXIS_W){
      dragState = { mode: "reprice-pending", id: pendZone.id };
      chartCanvas.classList.add("dragging-line");
      return;
    }

    if (pickMode){
      pickReplayAt(scr, mx);
      return;
    }
    if (pendingPickMode){
      const price = yToPrice(my);
      if (price !== null){
        const spec = getSpec(scr.symbol);
        el("pendingPrice").value = price.toFixed(spec.digits);
      }
      pendingPickMode = false;
      el("pickPriceBtn").classList.remove("active");
      chartCanvas.classList.remove("picking");
      return;
    }

    // dragging inside the price-axis gutter (right edge) manually rescales price, like
    // right-click-drag on a TradingView y-axis; anywhere else on the chart pans in time.
    if (mx >= rect.width - AXIS_W && lastDrawMeta){
      dragState = { mode: "scale-y", startY: my, startLo: lastDrawMeta.lo, startHi: lastDrawMeta.hi };
      chartCanvas.classList.add("scale-axis");
      return;
    }

    dragState = { mode: "pan", lastX: e.clientX, lastY: e.clientY };
    dragVelocity = 0; lastMoveTime = 0;
    chartCanvas.classList.add("panning");
    chartCanvas.classList.add("free-panning");
  });

  chartCanvas.addEventListener("dblclick", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const rect = chartCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    if (drawTool === "cursor" && mx < rect.width - AXIS_W){
      const hit = findDrawingHitAt(mx, my);
      if (hit){ openDrawSettings(hit.id); return; }
    }
    if (mx >= rect.width - AXIS_W){
      scr.priceScale = { mode: "auto" };
    } else {
      const d = library[scr.symbol][scr.timeframe];
      scr.view.end = scr.replay.active ? scr.replay.index : d.n - 1;
      scr.view.count = Math.min(140, d.n);
    }
    requestDraw();
  });

  window.addEventListener("mouseup", () => {
    chartCanvas.classList.remove("panning");
    chartCanvas.classList.remove("dragging-line");
    chartCanvas.classList.remove("scale-axis");
    chartCanvas.classList.remove("moving-drawing");
    chartCanvas.classList.remove("free-panning");
    if (drawingDragState){ drawingDragState = null; }
    if (dragState){
      const wasPan = dragState.mode === "pan";
      dragState = null;
      if (wasPan) applyInertia();
    }
    lastMoveTime = 0;
  });

  function applyInertia(){
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    let vel = dragVelocity;
    dragVelocity = 0;
    if (Math.abs(vel) < 0.03) return;
    const d = library[scr.symbol][scr.timeframe];
    function step(){
      vel *= 0.90;
      if (Math.abs(vel) < 0.02) return;
      const rect = chartCanvas.getBoundingClientRect();
      const plotW = rect.width - 8 - AXIS_W;
      const geo = getViewGeom(scr, plotW);
      if (geo.candleW <= 0) return;
      const shiftCandles = -vel * 16 / geo.candleW; // continuous, no rounding
      scr.view.end = Math.max(scr.view.count-1, Math.min(maxViewEnd(scr, d), scr.view.end + shiftCandles));
      requestDraw();
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  chartCanvas.addEventListener("wheel", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    e.preventDefault();
    const d = library[scr.symbol][scr.timeframe];
    const rect = chartCanvas.getBoundingClientRect();
    const padL = 8, padR = AXIS_W;
    const plotW = rect.width - padL - padR;
    const geo = getViewGeom(scr, plotW);
    const mouseX = e.clientX - rect.left - padL;
    const idxUnderMouse = geo.startF + mouseX / geo.candleW;

    // Normalize deltaY across mouse wheels (large, discrete steps) and trackpads (small,
    // continuous steps) so zoom speed is proportional to the actual gesture, not a fixed jump.
    const deltaY = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY;
    const factor = Math.exp(Math.max(-140, Math.min(140, deltaY)) * 0.0018);
    const newCount = Math.max(20, Math.min(d.n, Math.round(scr.view.count * factor)));
    const relPos = geo.count > 0 ? (idxUnderMouse - geo.startF) / geo.count : 0.5;
    const newEnd = idxUnderMouse + (1 - relPos) * newCount - 1;

    scr.view.count = newCount;
    scr.view.end = Math.max(newCount - 1, Math.min(maxViewEnd(scr, d), newEnd));
    requestDraw();
  }, { passive:false });

  /* ---------- touch: single-finger pan, two-finger pinch zoom ---------- */
  let pinchStartDist = null, pinchStartCount = null;
  let pinchStartCenter = null, pinchStartEnd = null, pinchStartLo = null, pinchStartHi = null, pinchStartPlotH = null;
  chartCanvas.addEventListener("touchstart", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    if (e.touches.length === 1){
      tapInfo = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
      dragState = { mode: "pan", lastX: e.touches[0].clientX, lastY: e.touches[0].clientY };
    } else if (e.touches.length === 2){
      dragState = null;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartCount = scr.view.count;
      pinchStartCenter = { x:(e.touches[0].clientX+e.touches[1].clientX)/2, y:(e.touches[0].clientY+e.touches[1].clientY)/2 };
      pinchStartEnd = scr.view.end;
      pinchStartLo = lastDrawMeta ? lastDrawMeta.lo : null;
      pinchStartHi = lastDrawMeta ? lastDrawMeta.hi : null;
      pinchStartPlotH = lastDrawMeta ? lastDrawMeta.plotH : null;
    }
  }, { passive:true });

  chartCanvas.addEventListener("touchmove", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const d = library[scr.symbol][scr.timeframe];
    if (e.touches.length === 1 || e.touches.length === 2) e.preventDefault();
    if (e.touches.length === 1 && dragState && dragState.mode === "pan"){
      const rect = chartCanvas.getBoundingClientRect();
      const plotW = rect.width - 8 - AXIS_W;
      const geo = getViewGeom(scr, plotW);
      const dx = e.touches[0].clientX - dragState.lastX;
      const shiftCandles = -dx / geo.candleW; // continuous, sub-candle precision
      scr.view.end = Math.max(scr.view.count-1, Math.min(maxViewEnd(scr, d), scr.view.end + shiftCandles));
      if (lastDrawMeta && lastDrawMeta.plotH){
        const dy = e.touches[0].clientY - dragState.lastY;
        const priceRange = lastDrawMeta.hi - lastDrawMeta.lo;
        const priceDelta = dy * priceRange / lastDrawMeta.plotH;
        const curLo = scr.priceScale && scr.priceScale.mode === "manual" ? scr.priceScale.lo : lastDrawMeta.lo;
        const curHi = scr.priceScale && scr.priceScale.mode === "manual" ? scr.priceScale.hi : lastDrawMeta.hi;
        scr.priceScale = { mode: "manual", lo: curLo + priceDelta, hi: curHi + priceDelta };
      }
      dragState.lastX = e.touches[0].clientX;
      dragState.lastY = e.touches[0].clientY;
      requestDraw();
    } else if (e.touches.length === 2 && pinchStartDist){
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const factor = pinchStartDist / Math.max(1, dist);
      scr.view.count = Math.max(20, Math.min(d.n, Math.round(pinchStartCount * factor)));

      // two-finger drag also pans time + price together (translate by center-point movement)
      if (pinchStartCenter){
        const rect = chartCanvas.getBoundingClientRect();
        const plotW = rect.width - 8 - AXIS_W;
        const geo = getViewGeom(scr, plotW);
        const curCenterX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const curCenterY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const dxC = curCenterX - pinchStartCenter.x;
        const shiftCandles = -dxC / geo.candleW;
        scr.view.end = Math.max(scr.view.count-1, Math.min(maxViewEnd(scr, d), pinchStartEnd + shiftCandles));
        if (pinchStartLo != null && pinchStartHi != null && pinchStartPlotH){
          const dyC = curCenterY - pinchStartCenter.y;
          const priceRange = pinchStartHi - pinchStartLo;
          const priceDelta = dyC * priceRange / pinchStartPlotH;
          scr.priceScale = { mode: "manual", lo: pinchStartLo + priceDelta, hi: pinchStartHi + priceDelta };
        }
      }
      requestDraw();
    }
  }, { passive:false });

  let tapInfo = null;
  chartCanvas.addEventListener("touchend", (e) => {
    dragState = null; pinchStartDist = null; pinchStartCenter = null;
    const scr = getActiveScreen();
    if (tapInfo && pickMode && scr && scr.symbol && e.changedTouches.length === 1){
      const c = e.changedTouches[0];
      if (Math.hypot(c.clientX - tapInfo.x, c.clientY - tapInfo.y) < 10 && Date.now() - tapInfo.t < 500){
        pickReplayAt(scr, c.clientX - chartCanvas.getBoundingClientRect().left);
      }
    }
    tapInfo = null;
  });

  window.addEventListener("keydown", (e) => {
    const typingInField = ["INPUT","SELECT","TEXTAREA"].includes(document.activeElement && document.activeElement.tagName);
    if (e.key === "Escape"){
      if (!el("drawSettingsModal").classList.contains("hidden")){ dsCancel(); return; }
      if (isMenuOpen()){ closeMenu(); return; }
      if (!el("modeModal").classList.contains("hidden")){ closeModeModal(); return; }
      if (!el("exitSaveModal").classList.contains("hidden")){ closeExitSaveModal(); return; }
      if (!ctxMenu.classList.contains("hidden")) closeContextMenu();
      if (pickMode) setPickMode(false);
      if (pendingPickMode){
        pendingPickMode = false;
        el("pickPriceBtn").classList.remove("active");
        chartCanvas.classList.remove("picking");
      }
      if (draftOrder) cancelDraftOrder();
      if (activeDrawingDraft || drawTool !== "cursor") setDrawTool("cursor");
      if (selectedDrawingId !== null){ selectedDrawingId = null; requestDraw(); }
    }
    if ((e.key === "Delete" || e.key === "Backspace") && selectedDrawingId !== null && !typingInField){
      e.preventDefault();
      const list = getDrawings();
      const i = list.findIndex(x => x.id === selectedDrawingId);
      if (i !== -1) list.splice(i,1);
      selectedDrawingId = null;
      requestDraw();
    }
  });

  /* ============================================================
     REPLAY CONTROLS
     ============================================================ */
  function setPickMode(on){
    pickMode = on;
    el("pickStartBtn").classList.toggle("active", on);
    el("modeBtn").classList.toggle("picking", on);
    el("pickModeBanner").classList.toggle("hidden", !on);
  }
  el("pickStartBtn").addEventListener("click", () => setPickMode(!pickMode));

  /* Minimize/expand the replay panel — collapses to just play/pause + speed
     so it stops blocking the chart while scrubbing through history. State
     persists across reloads for the session (sessionStorage, not localStorage,
     since it's a per-viewing preference rather than a permanent app setting). */
  const RF_MINIMIZED_KEY = "alhaza_replay_minimized";
  function setReplayMinimized(min){
    const panel = el("replayFloat");
    panel.classList.toggle("rf-minimized", min);
    const btn = el("rfMinimizeBtn");
    btn.innerHTML = iconSvg(min ? "chevronup" : "chevrondown", 13);
    btn.title = min ? "Perbesar panel replay" : "Perkecil panel replay";
    try{ sessionStorage.setItem(RF_MINIMIZED_KEY, min ? "1" : "0"); }catch(err){ /* ignore */ }
  }
  el("rfMinimizeBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    setReplayMinimized(!el("replayFloat").classList.contains("rf-minimized"));
  });
  (function initReplayMinimizedState(){
    let min = false;
    try{ min = sessionStorage.getItem(RF_MINIMIZED_KEY) === "1"; }catch(err){ /* ignore */ }
    setReplayMinimized(min);
  })();
  // titik awal replay dari posisi X di chart (klik mouse / tap layar sentuh)
  function pickReplayAt(scr, mx){
    const d = library[scr.symbol][scr.timeframe], f = xToIdxF(mx);
    if (f === null) return;
    startReplayAt(scr, Math.max(0, Math.min(d.n - 1, Math.floor(f))));
    setPickMode(false);
  }
  function promptPickStart(){
    setPickMode(true);
    toast("Klik candle di chart untuk memilih titik awal replay.");
  }

  /* ---------- Sub-bar replay berbasis M1 ----------
     Saat replay di timeframe > M1 dan data M1 mencakup titik waktunya, tiap langkah memajukan 1 candle M1.
     Candle timeframe aktif dibentuk bertahap (H/L/C) dari M1 yang sudah tampil saja -> tanpa kebocoran masa depan.
     Kalau data M1 tidak ada / tidak mencakup, replay otomatis turun ke mode per-candle timeframe aktif. */
  function resetReplayState(scr){
    const r = scr.replay;
    r.active = false; r.sub = false; r.m1 = -1; r.live = null;
    const d = scr.symbol && library[scr.symbol] && library[scr.symbol][scr.timeframe];
    r.index = d ? d.n - 1 : 0;
  }

  function canSub(scr, t){
    if (!scr || !scr.symbol || scr.timeframe === "M1") return false;
    const m = getM1(scr.symbol);
    return !!m && m.time[0] <= t && t <= m.time[m.n - 1];
  }

  // Posisikan replay pada candle M1 ke-m1i; hitung candle TF yang memuatnya + OHLC yang terbentuk.
  function setSubPosition(scr, m1i){
    const d = library[scr.symbol][scr.timeframe], m = getM1(scr.symbol), r = scr.replay;
    m1i = Math.max(0, Math.min(m.n - 1, m1i));
    const i = Math.max(0, upperBound(d.time, m.time[m1i], 0, d.n) - 1);
    let lv = r.live;
    let k = 0;
    if (lv && lv.i === i && r.m1 >= 0 && m1i >= r.m1){
      k = r.m1 + 1;               // lanjut inkremental di candle yang sama
    } else {
      const o = d.open[i];
      lv = { i, o, h:o, l:o, c:o };
      k = lowerBound(m.time, d.time[i], 0, m.n);  // hitung ulang dari awal candle TF
    }
    for (; k <= m1i; k++){
      if (m.high[k] > lv.h) lv.h = m.high[k];
      if (m.low[k] < lv.l) lv.l = m.low[k];
      lv.c = m.close[k];
    }
    r.live = lv; r.index = i; r.m1 = m1i;
  }

  // t = unix detik. after=true: candle pertama >= t (pilih titik awal/tanggal); false: terakhir <= t (ganti TF).
  function startReplayAtTime(scr, t, after){
    stopPlaying(scr);
    const d = library[scr.symbol][scr.timeframe];
    const r = scr.replay;
    r.active = true;
    if (canSub(scr, t)){
      const m = getM1(scr.symbol);
      r.sub = true;
      setSubPosition(scr, after ? lowerBound(m.time, t, 0, m.n) : upperBound(m.time, t, 0, m.n) - 1);
    } else {
      if (scr.timeframe !== "M1"){
        toast(getM1(scr.symbol) ? "Data M1 tidak mencakup titik ini — replay berjalan per candle " + scr.timeframe + "."
                                : "Data M1 belum dimuat — replay berjalan per candle " + scr.timeframe + ".");
      }
      r.sub = false; r.m1 = -1; r.live = null;
      const i = after ? lowerBound(d.time, t, 0, d.n) : upperBound(d.time, t, 0, d.n) - 1;
      r.index = Math.max(0, Math.min(d.n - 1, i));
    }
    scr.view.end = r.index;
    updateReplayUI();
  }

  function startReplayAt(scr, idx){
    const d = library[scr.symbol][scr.timeframe];
    idx = Math.max(0, Math.min(d.n - 1, idx));
    startReplayAtTime(scr, d.time[idx], true);
    refreshTradingUI();
  }

  function replayCursor(scr){ return scr.replay.sub ? scr.replay.m1 : scr.replay.index; }
  function advanceOrders(scr, before){
    const now = replayCursor(scr);
    if (now <= before) return;
    if (scr.replay.sub) processM1Forward(scr.symbol, before, now);
    else processBarsForward(scr.symbol, scr.timeframe, before, now);
  }

  // Dipakai saat data dimuat ulang (arsip index berubah): ingat posisi tiap layar lalu pulihkan berdasar waktu.
  function snapshotScreens(){
    return screens.filter(s => s.symbol).map(s => ({
      id: s.id, symbol: s.symbol, timeframe: s.timeframe, active: s.replay.active,
      t: s.replay.active ? replayTimeOf(s) : null
    }));
  }
  function restoreScreens(snap){
    if (!snap || !snap.length) return;
    snap.forEach(sn => {
      const scr = screens.find(s => s.id === sn.id);
      if (!scr) return;
      stopPlaying(scr);
      const d = library[sn.symbol] && library[sn.symbol][sn.timeframe];
      if (!d){ scr.symbol = null; scr.timeframe = null; resetReplayState(scr); return; }
      scr.view.end = d.n - 1;
      scr.view.count = Math.max(1, Math.min(scr.view.count, d.n));
      resetReplayState(scr);
      if (sn.active && sn.t != null) startReplayAtTime(scr, sn.t, false);
    });
    renderTabs(); updateTopbarForActiveScreen(); refreshTradingUI();
  }

  function stopPlaying(scr){
    if (!scr) return;
    scr.replay.playing = false;
    if (scr.replay.timer){ clearInterval(scr.replay.timer); scr.replay.timer = null; }
    el("playBtn").classList.remove("playing");
    el("playBtn").innerHTML = iconSvg("play");
  }

  function togglePlay(){
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    if (!scr.replay.active){ promptPickStart(); return; }
    if (scr.replay.playing){
      stopPlaying(scr);
      return;
    }
    scr.replay.playing = true;
    el("playBtn").classList.add("playing");
    el("playBtn").innerHTML = iconSvg("pause");
    const tick = () => {
      const r = scr.replay;
      const prevIdx = r.index, before = replayCursor(scr);
      if (r.sub){
        const m = getM1(scr.symbol);
        if (!m || r.m1 >= m.n - 1){ stopPlaying(scr); return; }
        setSubPosition(scr, r.m1 + 1);
      } else {
        const d = library[scr.symbol][scr.timeframe];
        if (r.index >= d.n - 1){ stopPlaying(scr); return; }
        r.index++;
      }
      // geser viewport sebesar delta yang sama (bukan snap) supaya pan manual tetap terjaga saat playback
      scr.view.end += (r.index - prevIdx);
      advanceOrders(scr, before);
      updateReplayUI();
      refreshTradingUI();
    };
    const speed = parseFloat(el("speedSel").value);
    scr.replay.timer = setInterval(tick, Math.max(30, 700 * speed));
  }
  el("playBtn").addEventListener("click", togglePlay);

  el("speedSel").addEventListener("change", () => {
    const scr = getActiveScreen();
    if (scr && scr.replay.playing){ stopPlaying(scr); togglePlay(); }
  });

  el("stepBackBtn").addEventListener("click", () => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    stopPlaying(scr);
    if (!scr.replay.active){ promptPickStart(); return; }
    const r = scr.replay, prevIdx = r.index;
    if (r.sub) setSubPosition(scr, r.m1 - 1);
    else r.index = Math.max(0, r.index - 1);
    scr.view.end += (r.index - prevIdx);
    updateReplayUI(); refreshTradingUI();
  });
  el("stepFwdBtn").addEventListener("click", () => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    stopPlaying(scr);
    if (!scr.replay.active){ promptPickStart(); return; }
    const r = scr.replay, prevIdx = r.index, before = replayCursor(scr);
    if (r.sub) setSubPosition(scr, r.m1 + 1);
    else r.index = Math.min(library[scr.symbol][scr.timeframe].n - 1, r.index + 1);
    scr.view.end += (r.index - prevIdx);
    advanceOrders(scr, before);
    updateReplayUI(); refreshTradingUI();
  });

  function doExitReplay(){
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    stopPlaying(scr);
    resetReplayState(scr);
    scr.view.end = library[scr.symbol][scr.timeframe].n - 1;
    setPickMode(appMode === "backtest");   // tetap di mode Backtest: langsung ajak pilih titik awal baru
    updateReplayUI(); refreshTradingUI();
  }

  /* Keluar replay: kalau ada trade yang belum diputuskan (disimpan / dibuang), tanya dulu. */
  function closeExitSaveModal(){ el("exitSaveModal").classList.add("hidden"); }
  function setExitBusy(b){ ["exitSaveBtn","exitDiscardBtn","exitCancelBtn"].forEach(id => { el(id).disabled = b; }); }
  let exitAfter = null;   // aksi lanjutan setelah dialog (keluar replay / ganti mode)
  function openExitSaveModal(after){
    exitAfter = typeof after === "function" ? after : doExitReplay;
    const s = computeStats(), user = fbAuth && fbAuth.currentUser, open = positions.length;
    el("exitSaveSummary").textContent = s.n + " trade selesai · Total R " + fmtSigned(s.totalR) + " · Win rate " + s.winRate.toFixed(0) +
      "% · Saldo " + fmtMoney(account.balance) + (open ? " · " + open + " posisi masih terbuka" : "");
    el("exitSaveHint").textContent = user
      ? "Hasil akan disimpan ke akun " + (user.email || user.displayName || "kamu") + " di cloud (Firebase)."
      : "Kamu belum masuk. Masuk dulu agar hasil bisa disimpan ke cloud — replay tidak ditutup sampai kamu memilih.";
    el("exitSaveBtn").textContent = user ? "Simpan & Keluar" : "Masuk untuk Menyimpan";
    el("exitSaveStatus").className = "modal-status";
    setExitBusy(false);
    el("exitSaveModal").classList.remove("hidden");
  }
  el("exitReplayBtn").addEventListener("click", () => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    if (unsavedCount() > 0) openExitSaveModal(doExitReplay); else doExitReplay();
  });
  el("exitCancelBtn").addEventListener("click", closeExitSaveModal);
  el("exitDiscardBtn").addEventListener("click", () => {
    markHistoryDecided();
    closeExitSaveModal();
    (exitAfter || doExitReplay)();
  });
  el("exitSaveBtn").addEventListener("click", async (e) => {
    if (!(fbAuth && fbAuth.currentUser)){
      e.stopPropagation();       // tanpa ini klik yang sama langsung menutup popover akun yang baru dibuka
      closeExitSaveModal();
      closeAllPopovers();
      el("authPopover").classList.remove("hidden");
      return;
    }
    setExitBusy(true);
    const st = el("exitSaveStatus");
    st.className = "modal-status show loading";
    st.textContent = "Menyimpan ke cloud…";
    const r = await saveBacktestToCloud();
    setExitBusy(false);
    if (r.ok){
      closeExitSaveModal();
      (exitAfter || doExitReplay)();
      toast("Hasil backtest tersimpan ke cloud.");
      if (currentBtTab === "cloud") renderCloudPanel();
    } else {
      st.className = "modal-status show err";
      st.textContent = r.message + " Kamu bisa coba lagi, atau keluar tanpa menyimpan.";
    }
  });

  // Scrub bar bergerak di level candle timeframe aktif; play/step tetap per M1 saat mode sub-bar.
  el("scrubBar").addEventListener("input", (e) => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    stopPlaying(scr);
    const d = library[scr.symbol][scr.timeframe];
    const idx = Math.round(parseInt(e.target.value, 10) / 1000 * (d.n - 1));
    const r = scr.replay;
    const before = r.active ? replayCursor(scr) : -1;
    if (!r.active){
      startReplayAtTime(scr, d.time[idx], true);
    } else if (r.sub){
      const m = getM1(scr.symbol);
      setSubPosition(scr, Math.min(m.n - 1, lowerBound(m.time, d.time[idx], 0, m.n)));
    } else {
      r.index = idx;
    }
    scr.view.end = r.index;
    advanceOrders(scr, before);
    updateReplayUI(); refreshTradingUI();
  });

  // Lompat ke tanggal (00:00 WIB)
  el("rfDateGoBtn").addEventListener("click", () => {
    const scr = getActiveScreen();
    if (!scr || !scr.symbol) return;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(el("rfDateInput").value || "");
    if (!m){ toast("Pilih tanggal dulu."); return; }
    const d = library[scr.symbol][scr.timeframe];
    const ts = zonedMidnightToEpoch(+m[1], +m[2], +m[3]);   // 00:00 di zona waktu tampilan
    if (ts > d.time[d.n - 1]){ toast("Tanggal di luar rentang data."); return; }
    startReplayAtTime(scr, Math.max(ts, d.time[0]), true);
    refreshTradingUI();
  });

  function updateReplayUI(){
    const scr = getActiveScreen();
    const hasData = scr && scr.symbol && library[scr.symbol] && library[scr.symbol][scr.timeframe];
    ["stepBackBtn","stepFwdBtn","playBtn","pickStartBtn","exitReplayBtn","speedSel","scrubBar"].forEach(id => {
      el(id).disabled = !hasData;
    });
    // jendela replay selalu standby selama replay aktif di screen ini; tombol "Replay" menyala sepanjang sesi
    el("replayFloat").classList.toggle("hidden", !hasData || appMode !== "backtest");
    el("modeBtn").classList.toggle("replay-live", !!(hasData && appMode === "backtest" && scr.replay.active));
    const sub = !!(hasData && scr.replay.active && scr.replay.sub);
    el("rfModeTag").classList.toggle("hidden", !sub);
    if (!hasData){
      el("posText").textContent = "0 / 0";
      el("dateText").textContent = "—";
      el("scrubFill").style.width = "0%";
      el("scrubHead").style.left = "0%";
      return;
    }
    const d = library[scr.symbol][scr.timeframe];
    const idx = scr.replay.active ? scr.replay.index : d.n - 1;
    if (sub){
      const m = getM1(scr.symbol);
      el("posText").textContent = `M1 ${scr.replay.m1 + 1} / ${m.n}`;
      el("dateText").textContent = fmtDateFull(m.time[scr.replay.m1]);
    } else if (!scr.replay.active){
      el("posText").textContent = "—";
      el("dateText").textContent = "Pilih titik awal replay";
    } else {
      el("posText").textContent = `${(idx+1).toLocaleString("id-ID")} / ${d.n.toLocaleString("id-ID")}`;
      el("dateText").textContent = fmtDateFull(d.time[idx]);
    }
    const frac = d.n > 1 ? idx / (d.n - 1) : 0;
    el("scrubFill").style.width = (frac*100) + "%";
    el("scrubHead").style.left = (frac*100) + "%";
    el("scrubBar").value = Math.round(frac*1000);
    el("exitReplayBtn").disabled = !scr.replay.active;
  }

  /* ---------- replay floating panel: draggable within #chartWrap ---------- */
  (function setupReplayFloatDrag(){
    const panel = el("replayFloat");
    const handle = panel.querySelector(".rf-handle");
    const wrap = el("chartWrap");
    let dragging = false, offX = 0, offY = 0;

    // Kunci posisi saat ini (px) SEBELUM transform/bottom dilepas. Tanpa ini panel melompat ke posisi
    // "auto" di luar area chart dan terlihat hilang (bug lama saat klik kotak tanggal / tombol di header).
    function beginDrag(clientX, clientY){
      const rect = panel.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      panel.style.left = (rect.left - wr.left) + "px";
      panel.style.top = (rect.top - wr.top) + "px";
      panel.style.transform = "none";
      panel.style.bottom = "auto";
      panel.style.right = "auto";
      offX = clientX - rect.left; offY = clientY - rect.top;
      dragging = true;
      panel.classList.add("dragging");
    }
    function moveDrag(clientX, clientY){
      if (!dragging) return;
      const wrapRect = wrap.getBoundingClientRect();
      let x = clientX - wrapRect.left - offX;
      let y = clientY - wrapRect.top - offY;
      x = Math.max(4, Math.min(wrapRect.width - panel.offsetWidth - 4, x));
      y = Math.max(4, Math.min(wrapRect.height - panel.offsetHeight - 4, y));
      panel.style.left = x + "px";
      panel.style.top = y + "px";
    }
    function endDrag(){ dragging = false; panel.classList.remove("dragging"); }
    // kontrol interaktif di header (tanggal, tombol, kolom isian) tidak boleh memulai geser
    const interactive = (t) => !!(t && t.closest && t.closest("button, input, select, label, a"));

    handle.addEventListener("mousedown", (e) => {
      if (interactive(e.target)) return;
      beginDrag(e.clientX, e.clientY);
      e.preventDefault();
    });
    handle.addEventListener("dblclick", (e) => {   // dobel-klik header = perkecil / perbesar
      if (interactive(e.target)) return;
      el("rfMinimizeBtn").click();
    });
    window.addEventListener("mousemove", (e) => moveDrag(e.clientX, e.clientY));
    window.addEventListener("mouseup", endDrag);

    handle.addEventListener("touchstart", (e) => {
      if (interactive(e.target)) return;
      const t = e.touches[0];
      beginDrag(t.clientX, t.clientY);
    }, { passive:true });
    window.addEventListener("touchmove", (e) => {
      if (!dragging) return;
      const t = e.touches[0];
      moveDrag(t.clientX, t.clientY);
    }, { passive:true });
    window.addEventListener("touchend", endDrag);
    // memilih tanggal langsung melompat (tanpa harus menekan tombol kalender)
    el("rfDateInput").addEventListener("change", () => el("rfDateGoBtn").click());
  })();

  /* ============================================================
     THEME SYSTEM — Liquid Glass / Neumorphism, each dark+light.
     Persisted in localStorage; picked from the Pengaturan popover
     or quick-toggled (mode only) from the topbar moon icon.
     ============================================================ */
  /* ============================================================
     TOAST + PANEL MT5 (backend lokal /api). Semua teks dari server
     dipasang lewat textContent (tidak pernah innerHTML).
     ============================================================ */
  let toastTimer = null;
  function toast(msg){
    const t = el("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add("hidden"), 4500);
  }

  const MT5_TF = ["M1","M5","M15","M30","H1","H4","D1","W1","MN"];
  const mt5Sel = new Set(["M1","M5","M15","H1","H4","D1"]);
  // ukuran potongan per permintaan (hari); harus <= MAX_DAYS di backend. Timeframe lain: satu permintaan penuh.
  const MT5_CHUNK_DAYS = { M1:30, M5:150, M15:500, M30:1000 };
  let mt5Busy = false, mt5Cancel = false;

  function mt5Msg(text, kind){
    const b = el("mt5Msg");
    b.textContent = text;
    b.className = "mt5-msg" + (kind ? " " + kind : "");
  }
  function mt5SetStatus(text, kind){
    const b = el("mt5Status");
    b.textContent = text;
    b.className = "mt5-status " + kind;
  }
  async function apiJson(path, method, body){
    const res = await fetch("/api" + path, {
      method: method || "GET", cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    let data = null;
    try{ data = await res.json(); }catch(err){ /* bukan JSON */ }
    if (!res.ok){
      const det = data && data.detail;
      throw new Error(typeof det === "string" ? det : "Permintaan ditolak server (HTTP " + res.status + "). Periksa isian form.");
    }
    return data;
  }

  const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
  function addDays(iso, n){
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  // pecah [from,to] (YYYY-MM-DD, inklusif) menjadi potongan berurutan sepanjang <= days hari
  function buildChunks(from, to, days){
    if (!days) return [[from, to]];
    const out = [];
    let a = from;
    while (a <= to){
      let b = addDays(a, days - 1);
      if (b > to) b = to;
      out.push([a, b]);
      a = addDays(b, 1);
    }
    return out;
  }

  function setMt5Busy(b){
    mt5Busy = b;
    ["mt5FetchBtn","mt5UpdateBtn","mt5ConnectBtn"].forEach(id => { el(id).disabled = b; });
    el("mt5CancelBtn").classList.toggle("hidden", !b);
    el("mt5Progress").classList.toggle("hidden", !b);
    if (!b) el("mt5ProgressFill").style.width = "0%";
  }
  function setMt5Progress(done, total, label){
    el("mt5ProgressFill").style.width = (total ? done / total * 100 : 0) + "%";
    mt5Msg(label + "  (" + done + "/" + total + ")");
  }

  async function loadMt5Symbols(){
    try{
      const r = await apiJson("/mt5/symbols");
      const dl = el("mt5SymbolList");
      dl.innerHTML = "";
      r.symbols.forEach(sym => { const o = document.createElement("option"); o.value = sym; dl.appendChild(o); });
    }catch(err){ /* daftar simbol opsional */ }
  }

  async function refreshMt5Status(){
    if (location.protocol === "file:"){
      mt5SetStatus("Backend belum aktif — jalankan ./start.sh lalu buka alamat yang tampil di terminal", "off");
      return;
    }
    try{
      const st = await apiJson("/status");
      const pathEl = el("mt5Path");
      if (!pathEl.value) pathEl.value = st.settings.mt5_path || st.suggested_path || "";
      lastStatus = st; renderBrokerUI(st); initMt5DatesOnce(st);
      const label = st.mode === "worker" ? "MT5 via worker Wine" : "MT5 langsung";
      if (st.mode === "none"){
        mt5SetStatus(st.platform === "win32"
          ? "Backend aktif · paket MetaTrader5 belum terpasang (pip install MetaTrader5)."
          : "Backend aktif · worker MT5 (Wine) belum berjalan. Di terminal: ./start.sh all  (atau ./start.sh worker). Belum ada Python di Wine? ./start.sh wine-setup", "warn");
      } else if (st.connected){
        mt5SetStatus("Terhubung · " + label + (st.info && st.info.server ? " · " + st.info.server : ""), "ok");
        if (!el("mt5SymbolList").children.length) loadMt5Symbols();
      } else {
        mt5SetStatus(label + " siap · belum terhubung ke terminal MT5 — klik Hubungkan.", "warn");
      }
    }catch(err){
      mt5SetStatus("Backend tidak terjangkau — jalankan ./start.sh lalu buka alamat yang tampil di terminal", "off");
    }
  }

  async function mt5Connect(){
    if (mt5Busy) return;
    setMt5Busy(true);
    el("mt5CancelBtn").classList.add("hidden"); el("mt5Progress").classList.add("hidden");
    mt5Msg("Menghubungkan ke MT5… (pertama kali bisa beberapa puluh detik)");
    try{
      await apiJson("/mt5/connect", "POST", { path: el("mt5Path").value });
      mt5Msg("Terhubung.", "ok");
      loadMt5Symbols();
    }catch(err){
      mt5Msg(err.message, "err");
    }finally{
      setMt5Busy(false);
      refreshMt5Status();
    }
  }

  // Pastikan terhubung sebelum menarik data (otomatis menghubungkan memakai path yang tersimpan/terisi).
  async function ensureMt5Connected(){
    const st = await apiJson("/status");
    if (st.mode === "none") throw new Error(st.platform === "win32"
      ? "Paket MetaTrader5 belum terpasang (pip install MetaTrader5)."
      : "Worker MT5 (Wine) belum berjalan. Jalankan ./start.sh all (atau ./start.sh worker) di terminal.");
    if (st.connected) return;
    mt5Msg("Menghubungkan ke MT5…");
    await apiJson("/mt5/connect", "POST", { path: el("mt5Path").value });
    loadMt5Symbols();
    refreshMt5Status();
  }

  // plans = [{tf, from, to}] (YYYY-MM-DD). Rentang panjang dipecah per potongan agar ringan & bisa dibatalkan.
  async function runMt5Job(symbol, plans){
    if (mt5Busy) return;
    setMt5Busy(true);
    mt5Cancel = false;
    const stats = {};
    plans.forEach(p => { stats[p.tf] = { candles:0, error:null }; });
    const tasks = [];
    plans.forEach(p => buildChunks(p.from, p.to, MT5_CHUNK_DAYS[p.tf]).forEach(c => tasks.push({ tf:p.tf, from:c[0], to:c[1] })));
    let done = 0, fatal = null;
    try{
      await ensureMt5Connected();
      for (const t of tasks){
        if (mt5Cancel) break;
        const st = stats[t.tf];
        if (!st.error){
          setMt5Progress(done, tasks.length, t.tf + " · " + t.from + " → " + t.to);
          try{
            const res = await apiJson("/mt5/fetch", "POST", { symbol, timeframes:[t.tf], date_from:t.from, date_to:t.to });
            const r = res.results && res.results[0];
            if (!r) st.error = "Tidak ada balasan dari server.";
            else if (!r.ok) st.error = r.error;
            else st.candles += r.candles;
          }catch(err){ st.error = err.message; }
        }
        done++;
      }
    }catch(err){ fatal = err.message; }
    setMt5Busy(false);
    if (fatal){ mt5Msg(fatal, "err"); return; }
    const total = plans.reduce((a, p) => a + stats[p.tf].candles, 0);
    const anyErr = plans.some(p => stats[p.tf].error);
    const lines = plans.map(p => {
      const st = stats[p.tf];
      return p.tf + ": " + (st.error ? st.error : st.candles ? st.candles.toLocaleString("id-ID") + " candle" : "tidak ada candle pada rentang ini");
    });
    mt5Msg((mt5Cancel ? "Dibatalkan.\n" : "") + lines.join("\n"), anyErr ? (total ? "warn" : "err") : (total ? "ok" : "warn"));
    if (total > 0) await autoLoad();
  }

  function mt5Inputs(){
    const symbol = el("mt5Symbol").value.trim();
    const tfs = MT5_TF.filter(t => mt5Sel.has(t));
    if (!symbol){ mt5Msg("Isi simbol dulu.", "err"); return null; }
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(symbol)){ mt5Msg("Simbol hanya boleh huruf, angka, titik, minus, underscore.", "err"); return null; }
    if (!tfs.length){ mt5Msg("Pilih minimal satu timeframe.", "err"); return null; }
    return { symbol, tfs };
  }

  async function mt5Fetch(){
    if (mt5Busy) return;
    const inp = mt5Inputs();
    if (!inp) return;
    const from = el("mt5From").value, to = el("mt5To").value;
    if (!from || !to){ mt5Msg("Isi rentang tanggal.", "err"); return; }
    if (to < from){ mt5Msg("Tanggal akhir harus setelah tanggal awal.", "err"); return; }
    await runMt5Job(inp.symbol, inp.tfs.map(tf => ({ tf, from, to })));
  }

  // Lanjutkan dari candle terakhir yang tersimpan (per timeframe) sampai hari ini.
  async function mt5UpdateLatest(){
    if (mt5Busy) return;
    const inp = mt5Inputs();
    if (!inp) return;
    let info;
    try{ info = await apiJson("/data/" + encodeURIComponent(inp.symbol)); }
    catch(err){ mt5Msg(err.message, "err"); return; }
    try{ lastStatus = await apiJson("/status"); }catch(err){ /* pakai nilai terakhir */ }
    const today = brokerTodayIso();          // tanggal kalender JAM BROKER
    const plans = [], skipped = [];
    inp.tfs.forEach(tf => {
      if (!info[tf]) { skipped.push(tf); return; }
      const last = info[tf].last_broker_date;
      plans.push({ tf, from: last > today ? today : last, to: today });
    });
    if (!plans.length){ mt5Msg("Belum ada data tersimpan untuk " + inp.symbol + " pada timeframe terpilih — gunakan Tarik Data dulu.", "warn"); return; }
    if (skipped.length) toast("Dilewati (belum ada data): " + skipped.join(", "));
    await runMt5Job(inp.symbol, plans);
  }

  function initMt5Panel(){
    const row = el("mt5TfRow");
    MT5_TF.forEach(tf => {
      const chip = document.createElement("span");
      chip.className = "wl-tf-chip" + (mt5Sel.has(tf) ? " loaded" : "");
      chip.textContent = tf;
      chip.addEventListener("click", () => {
        if (mt5Sel.has(tf)) mt5Sel.delete(tf); else mt5Sel.add(tf);
        chip.classList.toggle("loaded", mt5Sel.has(tf));
      });
      row.appendChild(chip);
    });
    el("mt5To").value = isoDay(Date.now());
    el("mt5From").value = isoDay(Date.now() - 30 * 86400000);
    [["7 hari",7],["30 hari",30],["90 hari",90],["1 tahun",365]].forEach(([label, days]) => {
      const chip = document.createElement("span");
      chip.className = "wl-tf-chip";
      chip.textContent = label;
      chip.addEventListener("click", () => {
        const to = brokerTodayIso();
        el("mt5To").value = to;
        el("mt5From").value = addDays(to, -days);
      });
      el("mt5Presets").appendChild(chip);
    });
    el("mt5ConnectBtn").addEventListener("click", mt5Connect);
    el("mt5FetchBtn").addEventListener("click", mt5Fetch);
    el("mt5UpdateBtn").addEventListener("click", mt5UpdateLatest);
    el("mt5CancelBtn").addEventListener("click", () => { mt5Cancel = true; mt5Msg("Membatalkan setelah bagian yang sedang berjalan selesai…"); });
    refreshMt5Status();
  }

  /* ============================================================
     KESEHATAN DATA: deteksi candle "loncat" (data tercampur dari penarikan dengan jam broker berbeda),
     bersihkan, atau pindahkan data untuk ditarik ulang. Yang dibuang dicadangkan di backend/data/_removed.
     ============================================================ */
  let healthSymbolChecked = {}, healthTimer = null, healthLast = null;   // healthLast = {symbol, results}
  const healthIssues = (r) => (r.jump_candles || 0) + (r.misaligned || 0);
  function healthSummaryLines(results){
    return Object.keys(results).sort((a, b) => TF_ORDER.indexOf(a) - TF_ORDER.indexOf(b)).map(tf => {
      const r = results[tf];
      const rng = r.first ? fmtDateShort(r.first) + " → " + fmtDateShort(r.last) : "—";
      if (r.ok) return tf + ": ✓ bersih · " + r.count.toLocaleString("id-ID") + " candle · " + rng;
      const parts = [];
      if (r.jumps) parts.push(r.jumps + " loncatan (" + r.jump_candles + " candle)");
      if (r.misaligned) parts.push(r.misaligned + " waktu tak selaras");
      return tf + ": ⚠ " + parts.join(", ") + (r.samples && r.samples.length ? " · mis. " + fmtDateFull(r.samples[0]) : "");
    });
  }
  function updateDataWarn(sym, results){
    const total = Object.values(results).reduce((a, r) => a + healthIssues(r), 0);
    healthLast = { symbol: sym, results };
    const btn = el("dataWarnBtn");
    btn.classList.toggle("hidden", total === 0);
    btn.textContent = "⚠ Data loncat · " + sym;
    btn.title = total + " candle bermasalah terdeteksi — klik untuk memeriksa & membersihkan";
  }
  async function healthFetch(sym, tail){
    const res = await apiJson("/data/" + encodeURIComponent(sym) + "/check" + (tail ? "?tail=" + tail : ""));
    return res.results || {};
  }
  // otomatis & ringan (20.000 candle terakhir) untuk simbol aktif, sekali per sesi
  function scheduleHealthCheck(){
    clearTimeout(healthTimer);
    healthTimer = setTimeout(async () => {
      const scr = getActiveScreen();
      if (!scr || !scr.symbol || healthSymbolChecked[scr.symbol] || location.protocol === "file:") return;
      healthSymbolChecked[scr.symbol] = true;
      try{ updateDataWarn(scr.symbol, await healthFetch(scr.symbol, 20000)); }catch(err){ /* backend tidak ada: abaikan */ }
    }, 1500);
  }
  function hcMsg(text, kind){
    const b = el("hcMsg");
    b.textContent = text;
    b.className = "mt5-msg" + (kind ? " " + kind : "");
  }
  const hcSymbolValue = () => el("hcSymbol").value.trim();
  async function hcCheck(){
    const sym = hcSymbolValue();
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(sym)){ hcMsg("Isi simbol yang valid dulu.", "err"); return; }
    hcMsg("Memeriksa data…");
    try{
      const results = await healthFetch(sym, 0);
      if (!Object.keys(results).length){ hcMsg("Tidak ada data tersimpan untuk " + sym + ".", "warn"); return; }
      updateDataWarn(sym, results);
      const bad = Object.values(results).some(r => !r.ok);
      hcMsg(healthSummaryLines(results).join("\n"), bad ? "warn" : "ok");
      el("hcRepairBtn").disabled = !bad;
    }catch(err){ hcMsg(err.message, "err"); }
  }
  // muat ulang data dari server setelah dibersihkan / dipindahkan (layar dipulihkan, TF yang hilang dilepas)
  async function afterDataChanged(sym, removedTfs){
    const snap = snapshotScreens();
    (removedTfs || []).forEach(tf => { if (library[sym]) delete library[sym][tf]; });
    if (library[sym] && !Object.keys(library[sym]).length) delete library[sym];
    restoreScreens(snap);
    renderWatchlist();
    await autoLoad();
    healthSymbolChecked = {};
  }
  async function hcRepair(){
    const sym = hcSymbolValue();
    const results = healthLast && healthLast.symbol === sym ? healthLast.results : null;
    if (!results){ hcMsg("Klik Periksa dulu.", "warn"); return; }
    const tfs = Object.keys(results).filter(tf => !results[tf].ok);
    if (!tfs.length){ hcMsg("Tidak ada yang perlu dibersihkan.", "ok"); return; }
    if (!confirm("Bersihkan " + tfs.join(", ") + " untuk " + sym + "?\n\nCandle yang melayang / tak selaras dibuang. Yang dibuang dicadangkan di backend/data/_removed (bisa dipulihkan).")) return;
    hcMsg("Membersihkan…");
    try{
      const res = await apiJson("/data/" + encodeURIComponent(sym) + "/repair", "POST", { timeframes: tfs });
      const lines = Object.keys(res.results).map(tf => tf + ": " + res.results[tf].removed + " candle dibuang" + (res.results[tf].backup ? " · cadangan " + res.results[tf].backup : ""));
      await afterDataChanged(sym, []);
      const after = await healthFetch(sym, 0);
      updateDataWarn(sym, after);
      const clean = Object.values(after).every(r => r.ok);
      hcMsg(lines.join("\n") + "\n" + (clean ? "✓ Data sekarang bersih." : "Masih ada yang tersisa — periksa lagi."), clean ? "ok" : "warn");
      el("hcRepairBtn").disabled = clean;
    }catch(err){ hcMsg(err.message, "err"); }
  }
  async function hcDelete(){
    const sym = hcSymbolValue();
    const present = library[sym] ? Object.keys(library[sym]) : (healthLast && healthLast.symbol === sym ? Object.keys(healthLast.results) : []);
    if (!present.length){ hcMsg("Tidak ada data " + sym + " yang dikenal. Klik Periksa dulu.", "warn"); return; }
    if (!confirm("Pindahkan SEMUA data " + sym + " (" + present.join(", ") + ") ke backend/data/_removed?\n\nSetelah itu tarik ulang datanya dengan bersih lewat Tarik Data. Data lama tidak dihapus permanen.")) return;
    hcMsg("Memindahkan…");
    try{
      const res = await apiJson("/data/" + encodeURIComponent(sym) + "/delete", "POST", { timeframes: present });
      await afterDataChanged(sym, res.moved);
      updateDataWarn(sym, {});
      hcMsg("Dipindahkan ke _removed: " + (res.moved.join(", ") || "—") + ". Silakan Tarik Data ulang untuk " + sym + ".", "ok");
    }catch(err){ hcMsg(err.message, "err"); }
  }
  function initHealth(){
    el("hcCheckBtn").addEventListener("click", hcCheck);
    el("hcRepairBtn").addEventListener("click", hcRepair);
    el("hcDeleteBtn").addEventListener("click", hcDelete);
    el("dataWarnBtn").addEventListener("click", () => {
      openMenu("data");
      if (healthLast) el("hcSymbol").value = healthLast.symbol;
      hcCheck();
    });
  }

  /* ---------- Kedalaman Neumorphism: --neu-d (jarak), --neu-b (blur), --neu-k (intensitas) ---------- */
  const NEU_KEY = "alhaza_neu_depth_v1";
  const NEU_DEFAULT = { d:5, b:11, k:100 };
  let neuDepth = Object.assign({}, NEU_DEFAULT);
  function applyNeuDepth(save){
    const st = document.documentElement.style;
    st.setProperty("--neu-d", neuDepth.d + "px");
    st.setProperty("--neu-b", neuDepth.b + "px");
    st.setProperty("--neu-k", neuDepth.k + "%");
    [["neuDepth","d"],["neuBlur","b"],["neuStrength","k"]].forEach(([id, key]) => {
      el(id).value = neuDepth[key];
      el(id + "Val").textContent = neuDepth[key];
    });
    if (save){ try{ localStorage.setItem(NEU_KEY, JSON.stringify(neuDepth)); }catch(err){ /* ignore */ } }
  }
  function initNeuDepth(){
    try{
      const raw = JSON.parse(localStorage.getItem(NEU_KEY) || "null");
      if (raw) neuDepth = { d: clampNum(raw.d, 1, 12, 5), b: clampNum(raw.b, 4, 30, 11), k: clampNum(raw.k, 20, 100, 100) };
    }catch(err){ /* ignore */ }
    applyNeuDepth(false);
    [["neuDepth","d"],["neuBlur","b"],["neuStrength","k"]].forEach(([id, key]) => {
      el(id).addEventListener("input", () => { neuDepth[key] = parseFloat(el(id).value); applyNeuDepth(true); });
    });
    el("neuReset").addEventListener("click", () => { neuDepth = Object.assign({}, NEU_DEFAULT); applyNeuDepth(true); });
  }

  const THEME_KEY = "alhaza_theme_pref_v1";
  const THEME_DEFAULT_CANDLES = {
    "glass-dark":  { up: "#2be08e", down: "#ff5c72" },
    "glass-light": { up: "#0fa968", down: "#e23350" },
    "neumo-light": { up: "#149463", down: "#d63c56" },
    "neumo-dark":  { up: "#33d489", down: "#ff6478" }
  };
  let themePref = { theme: "neumo", mode: "light" };

  function loadThemePref(){
    try{
      const raw = localStorage.getItem(THEME_KEY);
      if (raw){
        const parsed = JSON.parse(raw);
        if (parsed && parsed.theme && parsed.mode) return parsed;
      }
    }catch(err){ /* ignore */ }
    return { theme: "neumo", mode: "light" };
  }
  function saveThemePref(pref){
    try{ localStorage.setItem(THEME_KEY, JSON.stringify(pref)); }catch(err){ /* ignore */ }
  }

  function applyTheme(theme, mode, opts){
    opts = opts || {};
    themePref = { theme, mode };
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-mode", mode);
    saveThemePref(themePref);
    const neuBox = el("neuDepthBox");
    if (neuBox) neuBox.classList.toggle("hidden", theme !== "neumo");

    // sync swatch active state + quick-toggle icon
    document.querySelectorAll(".theme-swatch").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.theme === theme && btn.dataset.mode === mode);
    });
    const quickBtn = el("themeQuickToggleBtn");
    if (quickBtn) quickBtn.title = mode === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap";

    // candle colors follow the theme unless the user has manually picked their own
    if (!candleColorsCustomized && !opts.keepCandleColors){
      const key = theme + "-" + mode;
      const defaults = THEME_DEFAULT_CANDLES[key];
      if (defaults){
        chartSettings.upColor = defaults.up;
        chartSettings.downColor = defaults.down;
        const upInput = el("ctxUpColor"), downInput = el("ctxDownColor");
        if (upInput) upInput.value = defaults.up;
        if (downInput) downInput.value = defaults.down;
      }
    }
    requestDraw();
    drawSparkline((computeStats()||{}).curveR);
  }

  function initThemeSystem(){
    initNeuDepth();
    const pref = loadThemePref();
    applyTheme(pref.theme, pref.mode);

    document.querySelectorAll(".theme-swatch").forEach(btn => {
      btn.addEventListener("click", () => applyTheme(btn.dataset.theme, btn.dataset.mode));
    });
    const quickBtn = el("themeQuickToggleBtn");
    if (quickBtn){
      quickBtn.addEventListener("click", () => {
        applyTheme(themePref.theme, themePref.mode === "dark" ? "light" : "dark");
      });
    }
  }

  /* ============================================================
     INIT
     ============================================================ */
  function init(){
    initThemeSystem();
    mountIcons();
    initIndicators();
    initTimeSettings();
    initMenu();
    initModes();
    initHealth();
    loadDrawStore("guest");
    initDrawSettings();
    setInterval(saveDrawingsIfChanged, 1500);
    window.addEventListener("beforeunload", saveDrawingsIfChanged);
    setInterval(() => { if (isMenuOpen() && menuSection === "time") updateTimePreview(); }, 1000);
    resizeCanvas();
    renderWatchlist();
    renderTabs();
    updateTopbarForActiveScreen();
    refreshTradingUI();
    setInterval(() => {
      const scr = getActiveScreen();
      if (scr) updateReplayUI();
      updateAccountUI();
      updateTicketUI();
      if (!el("wlPanelBacktest").classList.contains("hidden")){ renderBacktestBody(); updateSummaryUI(); }
    }, 1000);
    initMt5Panel();
    autoLoad(); // langsung coba baca folder data begitu halaman dibuka
  }
  init();

})();
