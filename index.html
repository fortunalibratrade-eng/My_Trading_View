<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Replay Backtest — Data MT5</title>
<link rel="stylesheet" href="style.css">
<script>
  // Apply saved theme before first paint to avoid a flash of the wrong theme.
  (function(){
    try{
      var raw = localStorage.getItem("alhaza_theme_pref_v1");
      var pref = raw ? JSON.parse(raw) : null;
      var theme = (pref && pref.theme) || "neumo";
      var mode = (pref && pref.mode) || "light";
      document.documentElement.setAttribute("data-theme", theme);
      document.documentElement.setAttribute("data-mode", mode);
      var nd = JSON.parse(localStorage.getItem("alhaza_neu_depth_v1") || "null");
      if (nd){
        var st = document.documentElement.style;
        if (isFinite(+nd.d)) st.setProperty("--neu-d", (+nd.d) + "px");
        if (isFinite(+nd.b)) st.setProperty("--neu-b", (+nd.b) + "px");
        if (isFinite(+nd.k)) st.setProperty("--neu-k", (+nd.k) + "%");
      }
    }catch(err){
      document.documentElement.setAttribute("data-theme", "neumo");
      document.documentElement.setAttribute("data-mode", "light");
    }
  })();
</script>
</head>
<body data-mode="view">
<div id="app">

  <header id="topbar">
    <button id="brandBtn" class="brand brand-btn" title="Menu: Data, Tampilan, Waktu, Bantuan" aria-haspopup="dialog" aria-expanded="false">
      <span class="brand-ic" data-icon="menu" data-icon-size="17"></span><span class="brand-text">AL-HAZA<span class="tm">TM</span></span>
    </button>
    <div class="divider"></div>
    <div id="symbolInfo">
      <span class="sym" id="symName">— pilih pair —</span>
      <span class="tf" id="symTf">—</span>
    </div>
    <div id="tfButtons"></div>

    <button id="modeCta" class="mode-cta" title="Pilih mode Backtest atau Normal"><span data-icon="layers" data-icon-size="15"></span> Pilih MODE untuk mulai <span class="mode-cta-arrow">▸</span></button>

    <div id="quickOrder">
      <input type="number" id="volInput" class="qv-input" step="0.01" min="0.01" value="0.10" title="Volume (lot)">
      <button id="sellBtn" class="qorder sell">SELL<span id="sellPrice">-</span></button>
      <button id="buyBtn" class="qorder buy">BUY<span id="buyPrice">-</span></button>
      <div class="pending-wrap">
        <button id="pendingToggleBtn" class="qorder pend">PENDING</button>
        <div id="pendingPopover" class="popover hidden">
          <label>Tipe Order</label>
          <select id="pendingType">
            <option value="buy_limit">Buy Limit</option>
            <option value="sell_limit">Sell Limit</option>
            <option value="buy_stop">Buy Stop</option>
            <option value="sell_stop">Sell Stop</option>
          </select>
          <label>Harga Order</label>
          <div class="price-pick-row">
            <input type="number" id="pendingPrice" placeholder="mis. 2350.00" step="any">
            <button id="pickPriceBtn" title="Klik chart untuk isi harga otomatis"><span data-icon="target"></span></button>
          </div>
          <button id="placePendingBtn" class="place-btn">Pasang di Chart</button>
          <div class="ticket-hint">Muncul sebagai garis draggable di chart. Geser untuk atur harga, konfirmasi dengan PASANG.</div>
        </div>
      </div>
    </div>

    <div id="acctBar">
      <div class="aitem"><span>Balance</span><b id="acctBalance">$0.00</b></div>
      <div class="aitem"><span>Equity</span><b id="acctEquity">$0.00</b></div>
      <div class="aitem"><span>Floating P/L</span><b id="acctFloating">$0.00</b></div>
    </div>
    <div id="topIcons">
      <div class="indicator-wrap">
        <button id="indicatorToggleBtn" class="ticon" title="Indikator"><span data-icon="pulse"></span><span>Indikator</span></button>
        <div id="indicatorPopover" class="popover hidden">
          <label>Indikator Chart</label>
          <div id="indList"></div>
          <label class="chk-row"><input type="checkbox" id="indCrossChk"> <span>Tandai persilangan EMA 1 / EMA 2</span></label>
          <div class="ticket-hint">Indikator nonaktif sampai kamu centang. Pengaturan periode, sumber harga, warna, dan level RSI tersimpan; di mode replay sub-bar titik terakhir dihitung dari candle yang sedang terbentuk.</div>
        </div>
      </div>
      <button class="ticon mode-btn" id="modeBtn" title="Pilih mode: Backtest / Normal"><span data-icon="layers"></span><span class="mode-label">MODE</span><span id="modeBadge" class="mode-badge hidden"></span></button>
      <button class="ticon" title="Bagikan"><span data-icon="link"></span></button>
      <button class="ticon" id="themeQuickToggleBtn" title="Ganti mode terang/gelap"><span data-icon="moon"></span></button>
      <div class="auth-wrap">
        <button id="authBtn" class="ticon user-chip" title="Masuk"><span data-icon="user"></span><span class="uc-label" id="authLabel"> Masuk</span></button>
        <div id="authPopover" class="popover auth-popover hidden">

          <div id="authLoggedOut">
            <div class="ctx-title">Masuk ke AL-HAZA</div>
            <button id="authGoogleBtn" class="auth-google-btn"><span data-icon="google" data-icon-size="16"></span> Lanjutkan dengan Google</button>
            <div class="auth-sep"><span>atau</span></div>
            <label class="auth-field-label">Email</label>
            <input type="email" id="authEmail" class="auth-input" placeholder="nama@email.com" autocomplete="email">
            <label class="auth-field-label">Kata Sandi</label>
            <input type="password" id="authPassword" class="auth-input" placeholder="Minimal 6 karakter" autocomplete="current-password">
            <div id="authError" class="auth-error hidden"></div>
            <div class="auth-btn-row">
              <button id="authSignInBtn" class="place-btn">Masuk</button>
              <button id="authSignUpBtn" class="mini-btn">Daftar</button>
            </div>
          </div>

          <div id="authLoggedIn" class="hidden">
            <div class="ctx-title">Akun</div>
            <div class="auth-account-row">
              <span data-icon="user" data-icon-size="18"></span>
              <div class="auth-account-info">
                <div id="authUserName">—</div>
                <div id="authUserEmail" class="auth-user-email">—</div>
              </div>
            </div>
            <button id="authSignOutBtn" class="mini-btn auth-signout-btn">Keluar</button>
          </div>

        </div>
      </div>
    </div>
  </header>

  <div id="tabsbar">
    <div id="tabsbarInner"></div>
    <div id="ohlcLine">
      <span>O <b id="ohO">-</b></span>
      <span>H <b id="ohH">-</b></span>
      <span>L <b id="ohL">-</b></span>
      <span>C <b id="ohC">-</b></span>
      <span id="ohChg">-</span>
    </div>
  </div>

  <div id="mainArea">
    <div id="drawToolbar">
      <button class="dtool active" data-tool="cursor" title="Kursor (Esc)"><span data-icon="cursor" data-icon-size="15"></span></button>
      <div class="dtool-sep"></div>
      <button class="dtool" data-tool="trend" title="Trend Line"><span data-icon="trendline" data-icon-size="15"></span></button>
      <button class="dtool" data-tool="hline" title="Garis Horizontal"><span data-icon="hline" data-icon-size="15"></span></button>
      <button class="dtool" data-tool="ray" title="Ray (garis satu arah)"><span data-icon="ray" data-icon-size="15"></span></button>
      <button class="dtool" data-tool="extended" title="Garis Extended (dua arah)"><span data-icon="extendedline" data-icon-size="15"></span></button>
      <button class="dtool" data-tool="rect" title="Kotak"><span data-icon="rect" data-icon-size="15"></span></button>
      <button class="dtool" data-tool="fib" title="Fibonacci Retracement" style="font-size:10.5px;font-weight:700;">Fib</button>
      <div class="tool-style-wrap">
        <button id="toolStyleBtn" class="dtool" title="Pilih tool gambar dulu" disabled><span data-icon="settings" data-icon-size="15"></span></button>
        <div id="toolStylePopover" class="popover toolstyle-popover hidden">
          <div class="ctx-title" id="toolStyleTitle">Gaya Gambar</div>

          <div class="ctx-row ctx-sub" id="tsColorRow"><span>Warna</span><input type="color" id="tsColor" value="#4f8cff"></div>
          <div class="ctx-row ctx-sub" id="tsWidthRow">
            <span>Ketebalan</span>
            <select id="tsWidth">
              <option value="1">Tipis</option>
              <option value="1.4">Normal</option>
              <option value="2">Tebal</option>
              <option value="3">Sangat Tebal</option>
            </select>
          </div>
          <div class="ctx-row" id="tsDashedRow"><label><input type="checkbox" id="tsDashed"> Garis Putus-putus</label></div>

          <div class="ctx-row hidden" id="tsRectFillRow"><label><input type="checkbox" id="tsRectFillChk"> Isi Warna Kotak</label></div>
          <div class="ctx-row ctx-sub hidden" id="tsRectFillColorRow"><span>Warna Isi</span><input type="color" id="tsRectFillColor" value="#4f8cff"></div>

          <div id="tsFibExtra" class="hidden">
            <div class="ctx-row"><label><input type="checkbox" id="tsFibExtend"> Perpanjang Garis</label></div>
            <div class="ctx-row"><label><input type="checkbox" id="tsFibFill" checked> Isi Area Antar Level</label></div>
            <div class="ctx-row"><label><input type="checkbox" id="tsFibLabels" checked> Tampilkan Label %</label></div>
            <div class="ctx-title" style="margin-top:10px;">Level Fibonacci</div>
            <div id="tsFibLevelList"></div>
            <div class="ctx-row"><button id="tsFibAddLevel" class="ctx-action">+ Tambah Level</button></div>
            <div class="ctx-row"><button id="tsFibResetLevels" class="ctx-action">Reset ke Default</button></div>
          </div>
          <div class="ts-hint">Bawaan untuk gambar baru. Klik-kanan gambar yang sudah ada untuk mengubahnya satu-satu.</div>
        </div>
      </div>
      <div class="dtool-sep"></div>
      <button id="chartTypeBtn" class="dtool" title="Ganti tipe chart: Candlestick / Line"><span data-icon="candlestick" data-icon-size="15"></span></button>
      <div class="dtool-sep"></div>
      <button id="toggleDrawingsBtn" class="dtool" title="Sembunyikan / tampilkan semua gambar"><span data-icon="eye" data-icon-size="15"></span></button>
      <div class="trash-wrap">
        <button id="clearDrawBtn" class="dtool" title="Hapus indikator / gambar"><span data-icon="trash" data-icon-size="15"></span></button>
        <div id="clearPopover" class="popover trash-popover hidden">
          <label>Hapus</label>
          <button id="clearIndicatorBtn" class="mini-btn danger">Hapus Indikator</button>
          <button id="clearAllDrawingsBtn" class="mini-btn danger">Hapus Seluruh Gambar</button>
        </div>
      </div>
    </div>
    <div id="chartWrap">
      <canvas id="chart"></canvas>
      <div id="pickModeBanner" class="hidden">Klik candle di chart untuk mulai replay dari titik itu</div>
      <button id="autoFitBtn" title="Auto Fit (reset tampilan ke skala otomatis)">A</button>
      <div id="emptyState" class="hidden">
        <div class="big">Belum ada data candle</div>
        <div class="small">Buka menu <b>AL-HAZA → Data</b> untuk menarik data dari MetaTrader 5, atau muat folder data yang sudah ada.</div>
        <div class="empty-actions">
          <button id="emptyMenuBtn"><span data-icon="menu"></span> Buka Menu Data</button>
          <button id="emptyLoadBtn"><span data-icon="folder"></span> Muat Folder Data</button>
        </div>
      </div>
      <div id="loadingOverlay" class="hidden">Memuat data…</div>
      <div id="toast" class="toast hidden"></div>

      <div id="draftTicketBar" class="draft-ticket hidden">
        <span class="dt-label" id="dtLabel">BUY · SL 90 · TP 180 poin · R/R 1:2,0</span>
        <button id="dtAddSl" class="dt-addlvl dt-addlvl-sl hidden" title="Tambah Stop Loss">+ SL</button>
        <button id="dtAddTp" class="dt-addlvl dt-addlvl-tp hidden" title="Tambah Take Profit">+ TP</button>
        <input type="number" id="dtQty" class="dt-qty" step="0.01" min="0.01" value="0.10" title="Volume (lot)">
        <button id="dtSend" class="dt-send">KIRIM</button>
        <button id="dtCancel" class="dt-cancel" title="Batalkan order"><span data-icon="close" data-icon-size="13"></span></button>
      </div>

      <div id="replayFloat" class="replay-float hidden">
        <div class="rf-handle"><span class="rf-dots" data-icon="grip" data-icon-size="13"></span><span>REPLAY</span><span id="rfModeTag" class="rf-mode hidden" title="Replay berjalan per candle M1">M1</span><button id="pickStartBtn" class="rf-repick" title="Ubah titik awal replay"><span data-icon="target" data-icon-size="13"></span> Ubah Titik Awal</button><input type="date" id="rfDateInput" class="rf-date" title="Lompat ke tanggal"><button id="rfDateGoBtn" class="rf-date-go" title="Lompat titik awal replay ke tanggal ini"><span data-icon="calendar" data-icon-size="13"></span></button><button id="rfMinimizeBtn" class="rf-min-btn" title="Perkecil panel replay"><span data-icon="chevrondown" data-icon-size="13"></span></button></div>
        <div class="rf-body">
          <button class="rbtn" id="stepBackBtn" title="Mundur 1 candle"><span data-icon="skipback"></span></button>
          <button class="rbtn" id="playBtn" title="Play/Pause"><span data-icon="play"></span></button>
          <button class="rbtn" id="stepFwdBtn" title="Maju 1 candle"><span data-icon="skipforward"></span></button>
          <select id="speedSel">
            <option value="4">1×</option>
            <option value="2">2×</option>
            <option value="1" selected>4×</option>
            <option value="0.5">8×</option>
            <option value="0.2">16×</option>
            <option value="0.08">32×</option>
          </select>
          <div id="scrubWrap">
            <div id="scrubTrack"><div id="scrubFill"></div><div id="scrubHead"></div></div>
            <input type="range" id="scrubBar" min="0" max="1000" value="1000">
          </div>
          <span id="posText">0 / 0</span>
          <span id="dateText">—</span>
          <button id="exitReplayBtn">Keluar Replay</button>
        </div>
      </div>
    </div>

    <div id="chartCtxMenu" class="ctx-menu hidden">
      <div class="ctx-section">
        <div class="ctx-title">Tipe Chart</div>
        <div class="ctx-row"><label><input type="radio" name="ctxChartType" value="candle"> Candlestick</label></div>
        <div class="ctx-row"><label><input type="radio" name="ctxChartType" value="line"> Line</label></div>
      </div>
      <div class="ctx-sep"></div>
      <div class="ctx-section">
        <div class="ctx-title">Grid &amp; Tampilan</div>
        <div class="ctx-row"><label><input type="checkbox" id="ctxShowGrid"> Tampilkan Grid</label></div>
        <div class="ctx-row ctx-sub">
          <span>Kepadatan</span>
          <select id="ctxGridDensity">
            <option value="4">Sedikit</option>
            <option value="6">Sedang</option>
            <option value="10">Banyak</option>
          </select>
        </div>
        <div class="ctx-row"><label><input type="checkbox" id="ctxShowCrosshair"> Crosshair &amp; Label Harga</label></div>
        <div class="ctx-row"><label><input type="checkbox" id="ctxAutoScale"> Skala Harga Otomatis</label></div>
      </div>
      <div class="ctx-sep"></div>
      <div class="ctx-section">
        <div class="ctx-title">Warna Candle</div>
        <div class="ctx-row ctx-sub"><span>Naik</span><input type="color" id="ctxUpColor" value="#17c964"></div>
        <div class="ctx-row ctx-sub"><span>Turun</span><input type="color" id="ctxDownColor" value="#f5455c"></div>
      </div>
      <div class="ctx-sep hidden" id="ctxDrawStyleSep"></div>
      <div class="ctx-section hidden" id="ctxDrawStyleSection">
        <div class="ctx-title" id="ctxDrawStyleTitle">Gaya Gambar</div>
        <div class="ctx-row ctx-sub" id="ctxDrawColorRow"><span>Warna</span><input type="color" id="ctxDrawColor" value="#4f8cff"></div>
        <div class="ctx-row ctx-sub" id="ctxDrawWidthRow">
          <span>Ketebalan</span>
          <select id="ctxDrawWidth">
            <option value="1">Tipis</option>
            <option value="1.4">Normal</option>
            <option value="2">Tebal</option>
            <option value="3">Sangat Tebal</option>
          </select>
        </div>
        <div class="ctx-row" id="ctxDrawDashedRow"><label><input type="checkbox" id="ctxDrawDashed"> Garis Putus-putus</label></div>

        <div class="ctx-row hidden" id="ctxRectFillRow"><label><input type="checkbox" id="ctxRectFillChk"> Isi Warna Kotak</label></div>
        <div class="ctx-row ctx-sub hidden" id="ctxRectFillColorRow"><span>Warna Isi</span><input type="color" id="ctxRectFillColor" value="#4f8cff"></div>

        <div id="ctxFibExtra" class="hidden">
          <div class="ctx-row"><label><input type="checkbox" id="ctxFibExtend"> Perpanjang Garis</label></div>
          <div class="ctx-row"><label><input type="checkbox" id="ctxFibFill" checked> Isi Area Antar Level</label></div>
          <div class="ctx-row"><label><input type="checkbox" id="ctxFibLabels" checked> Tampilkan Label %</label></div>
          <div class="ctx-title" style="margin-top:10px;">Level Fibonacci</div>
          <div id="ctxFibLevelList"></div>
          <div class="ctx-row"><button id="ctxFibAddLevel" class="ctx-action">+ Tambah Level</button></div>
          <div class="ctx-row"><button id="ctxFibResetLevels" class="ctx-action">Reset ke Default</button></div>
        </div>
      </div>
      <div class="ctx-sep"></div>
      <div class="ctx-row"><button id="ctxResetView" class="ctx-action"><span data-icon="rotateccw" data-icon-size="14"></span> Reset Tampilan Chart</button></div>
      <div class="ctx-row"><button id="ctxDeleteDrawing" class="ctx-action danger hidden"><span data-icon="trash" data-icon-size="14"></span> Hapus Gambar Ini</button></div>
      <div class="ctx-row"><button id="ctxClearDrawings" class="ctx-action danger"><span data-icon="trash" data-icon-size="14"></span> Hapus Semua Gambar</button></div>
    </div>

    <aside id="wlPanelPairs" class="side-panel hidden">
      <div class="side-panel-head">
        <span>WATCHLIST</span>
        <div class="sp-head-actions">
          <button id="clearBtn" class="mini-btn sp-mini">Reset</button>
          <button class="sp-close" id="closeWlBtn" title="Tutup"><span data-icon="close" data-icon-size="13"></span></button>
        </div>
      </div>
      <div id="wlList"></div>
    </aside>

    <aside id="wlPanelBacktest" class="side-panel hidden">
      <div class="bt-scroll">
          <div class="bt-head">
            <span>UJI MAJU</span><span class="bt-tag" id="btModeTag">REPLAY</span>
            <button class="sp-close" id="closeBtBtn" title="Tutup" style="margin-left:auto;"><span data-icon="close" data-icon-size="13"></span></button>
          </div>

          <div class="bt-totalr">
            <div class="bt-totalr-left">
              <div class="bt-totalr-label">TOTAL R</div>
              <div class="bt-totalr-value" id="btTotalR">+0,00</div>
              <div class="bt-totalr-sub" id="btTotalRSub">0 trade ber-SL</div>
            </div>
            <canvas id="btSpark" width="120" height="42"></canvas>
          </div>
          <div class="bt-progress"><div class="bt-progress-fill" id="btProgressFill" style="width:0%"></div></div>

          <div class="bt-grid">
            <div class="bt-stat"><div class="v" id="btWinRate">0%</div><div class="l">WIN RATE</div></div>
            <div class="bt-stat"><div class="v" id="btExpect">+0,00</div><div class="l">EKSPEKTANSI</div></div>
            <div class="bt-stat"><div class="v" id="btPF">0,00</div><div class="l">PROFIT FACTOR</div></div>
            <div class="bt-stat"><div class="v" id="btDD">0,00</div><div class="l">PENURUNAN</div></div>
            <div class="bt-stat"><div class="v" id="btWLB">0/0/0</div><div class="l">M/IMPAS/K</div></div>
            <div class="bt-stat"><div class="v" id="btAvgWin">+0,00</div><div class="l">RATA MENANG</div></div>
            <div class="bt-stat"><div class="v" id="btAvgLoss">-0,00</div><div class="l">RATA KALAH</div></div>
            <div class="bt-stat"><div class="v" id="btLossStreak">0</div><div class="l">RUNTUN KALAH</div></div>
          </div>

          <div class="bt-pip-row">
            <div class="bt-pip-item"><span id="btTotalPip">0,0</span><label>TOTAL POIN</label></div>
            <div class="bt-pip-item"><span id="btAvgPip">0,0</span><label>RATA POIN</label></div>
          </div>
          <div class="bt-pip-note" id="btPipNote">poin — dari 0 trade</div>

          <div class="bt-insight hidden" id="btInsight"></div>
          <div class="bt-cloud-actions">
            <button id="btDownloadBtn" class="mini-btn"><span data-icon="download" data-icon-size="13"></span> Unduh Kartu Rekap</button>
            <button id="btSaveCloudBtn" class="mini-btn"><span data-icon="cloud" data-icon-size="13"></span> Simpan ke Cloud</button>
          </div>
          <div id="btCloudSaveStatus" class="modal-status"></div>
          <div class="ticket-hint">Trade replay dicatat terpisah dari trade live — hasil latihan di masa lalu tidak ikut menghitung win rate uji maju.</div>

          <div class="bt-subtabs">
            <button class="bt-subtab active" data-bt="posisi">Posisi <span id="btPosCount">0</span></button>
            <button class="bt-subtab" data-bt="riwayat">Riwayat <span id="btHistCount">0</span></button>
            <button class="bt-subtab" data-bt="cloud">Cloud <span id="btCloudCount">0</span></button>
            <button class="bt-subtab" data-bt="atur">Atur</button>
          </div>
          <div class="bt-body">
            <div id="btPanelPosisi" class="bt-subpanel"></div>
            <div id="btPanelRiwayat" class="bt-subpanel hidden"></div>
            <div id="btPanelCloud" class="bt-subpanel hidden"></div>
            <div id="btPanelAtur" class="bt-subpanel hidden">
              <div class="term-subhead">Akun</div>
              <div class="bt-info-row"><span>Balance</span><b id="ticketBalance">$0.00</b></div>
              <div class="bt-info-row"><span>Equity</span><b id="ticketEquity">$0.00</b></div>
              <div class="bt-info-row"><span>Floating P/L</span><b id="ticketFloating">$0.00</b></div>
              <button id="editBalanceBtn" class="mini-btn"><span data-icon="pencil" data-icon-size="13"></span> Ubah Saldo Awal</button>

              <div class="term-subhead">Info Pasar</div>
              <div class="bt-info-row"><span id="ticketSymbol">— pilih pair —</span><b></b></div>
              <div class="bt-info-row"><span>Bid</span><b id="ticketBid">-</b></div>
              <div class="bt-info-row"><span>Ask</span><b id="ticketAsk">-</b></div>

              <div class="term-subhead">Manual SL / TP</div>
              <label>Stop Loss manual (dipakai kalau SL Otomatis nonaktif)</label>
              <input type="number" id="slInput" placeholder="harga SL" step="any">
              <label>Take Profit manual (dipakai kalau SL Otomatis nonaktif)</label>
              <input type="number" id="tpInput" placeholder="harga TP" step="any">

              <div class="term-subhead">SL Otomatis &amp; R/R</div>
              <label class="chk-row"><input type="checkbox" id="autoSlChk" checked> <span>SL Otomatis (kunci rasio R/R)</span></label>
              <label>SL (poin harga)</label>
              <input type="number" id="slPointsInput" value="90" step="any" min="0.01">
              <label>Risk/Reward — R/R 1 :</label>
              <input type="number" id="rrInput" value="2" step="0.1" min="0.1">
              <div class="settings-readout">TP otomatis ≈ <b id="tpPointsReadout">180</b> poin</div>
              <div class="ticket-hint">Saat SL Otomatis aktif: begitu kamu tekan BUY/SELL atau pasang pending order, SL &amp; TP langsung memakai poin &amp; R/R di atas dan tampil sebagai garis draggable di chart — geser SL/TP, garis satunya otomatis menyesuaikan supaya rasio R/R tetap terjaga.</div>

              <div class="term-subhead">Tampilan Chart</div>
              <label class="chk-row"><input type="checkbox" id="showTrailsChk"> <span>Tampilkan jejak trade selesai di chart</span></label>
            </div>
          </div>
      </div>
    </aside>

    <div id="rightRail">
      <button class="rail-btn" id="railWatchlistBtn" title="Watchlist">
        <span class="rail-ic" data-icon="list" data-icon-size="18"></span><span class="rail-lbl">Watchlist</span>
      </button>
      <button class="rail-btn" id="railBacktestBtn" title="Hasil Backtest">
        <span class="rail-ic" data-icon="barchart" data-icon-size="18"></span><span class="rail-lbl">Backtest</span>
        <span class="badge hidden" id="backtestBadge">0</span>
      </button>
    </div>
  </div>

</div>

<div id="menuScrim" class="menu-scrim hidden"></div>
<aside id="menuDrawer" class="menu-drawer hidden" role="dialog" aria-modal="true" aria-label="Menu AL-HAZA">
  <div class="md-head">
    <div class="md-brand">AL-HAZA<span class="tm">TM</span></div>
    <span class="md-sub">My Trading View</span>
    <button id="menuCloseBtn" class="sp-close" title="Tutup (Esc)"><span data-icon="close" data-icon-size="13"></span></button>
  </div>
  <div class="md-body">
    <nav class="md-rail" id="menuRail" aria-label="Bagian menu">
      <button class="md-nav active" data-menu="data" title="Data"><span data-icon="source" data-icon-size="20"></span><span>Data</span></button>
      <button class="md-nav" data-menu="appearance" title="Tampilan"><span data-icon="palette" data-icon-size="20"></span><span>Tampilan</span></button>
      <button class="md-nav" data-menu="time" title="Waktu"><span data-icon="clock" data-icon-size="20"></span><span>Waktu</span></button>
      <button class="md-nav" data-menu="help" title="Bantuan"><span data-icon="help" data-icon-size="20"></span><span>Bantuan</span></button>
    </nav>
    <div class="md-content">

      <section class="md-section" data-menu-panel="data">
        <h3 class="md-h">Data</h3>
        <div class="md-card">
          <div class="md-card-title"><span data-icon="cloud" data-icon-size="15"></span> MetaTrader 5</div>
          <div id="mt5Status" class="mt5-status off">Memeriksa backend…</div>
          <label class="md-label" for="mt5Path">Path terminal MT5</label>
          <input id="mt5Path" class="md-input" placeholder="/home/…/.wine/drive_c/Program Files/MetaTrader 5/terminal64.exe" title="Boleh path Linux (…/.wine/drive_c/…) atau path Windows (C:\…); terisi otomatis bila terdeteksi" autocomplete="off">
          <button id="mt5ConnectBtn" class="mini-btn md-btn">Hubungkan / Tes</button>
          <label class="md-label" for="mt5Symbol">Simbol</label>
          <input id="mt5Symbol" class="md-input" list="mt5SymbolList" placeholder="mis. XAUUSDc" autocomplete="off">
          <datalist id="mt5SymbolList"></datalist>
          <label class="md-label">Timeframe</label>
          <div id="mt5TfRow" class="wl-tfrow mt5-tfrow"></div>
          <label class="md-label">Rentang tanggal <span class="md-hint-inline" id="mt5BrokerHint"></span></label>
          <div class="mt5-date-row"><input type="date" id="mt5From" class="md-input"><input type="date" id="mt5To" class="md-input"></div>
          <div id="mt5Presets" class="wl-tfrow mt5-tfrow"></div>
          <div class="mt5-actions">
            <button id="mt5FetchBtn" class="place-btn" title="Tarik semua candle pada rentang tanggal di atas (jam broker)">Tarik Data</button>
            <button id="mt5UpdateBtn" class="mini-btn" title="Lanjutkan dari candle terakhir yang tersimpan sampai hari ini">Perbarui ke Terbaru</button>
          </div>
          <button id="mt5CancelBtn" class="mini-btn danger hidden">Batalkan</button>
          <div id="mt5Progress" class="mt5-progress hidden"><div id="mt5ProgressFill"></div></div>
          <div id="mt5Msg" class="mt5-msg"></div>
        </div>
        <div class="md-card">
          <div class="md-card-title"><span data-icon="folder" data-icon-size="15"></span> Data lokal</div>
          <p class="md-p">Muat folder berisi file candle <code>.json</code> (struktur <code>simbol-tf/…json</code>) dari hasil tarik MT5 atau impor CSV.</p>
          <button id="loadBtn" class="place-btn md-btn"><span data-icon="folder" data-icon-size="15"></span> Muat Folder Data</button>
        </div>
      </section>

      <section class="md-section hidden" data-menu-panel="appearance">
        <h3 class="md-h">Tampilan</h3>
        <div class="md-card">
          <div class="md-card-title"><span data-icon="palette" data-icon-size="15"></span> Tema</div>
          <div class="theme-grid" id="themeGrid">
          <button type="button" class="theme-swatch" data-theme="glass" data-mode="light" title="Glass Terang">
            <span class="sw-preview sw-glass-light"></span>
            <span class="sw-label">Glass Terang</span>
            <span class="sw-check">✓</span>
          </button>
          <button type="button" class="theme-swatch" data-theme="glass" data-mode="dark" title="Glass Gelap">
            <span class="sw-preview sw-glass-dark"></span>
            <span class="sw-label">Glass Gelap</span>
            <span class="sw-check">✓</span>
          </button>
          <button type="button" class="theme-swatch" data-theme="neumo" data-mode="light" title="Neumo Terang">
            <span class="sw-preview sw-neumo-light"></span>
            <span class="sw-label">Neumo Terang</span>
            <span class="sw-check">✓</span>
          </button>
          <button type="button" class="theme-swatch" data-theme="neumo" data-mode="dark" title="Neumo Gelap">
            <span class="sw-preview sw-neumo-dark"></span>
            <span class="sw-label">Neumo Gelap</span>
            <span class="sw-check">✓</span>
          </button>
          </div>
        </div>
        <div id="neuDepthBox" class="md-card neu-depth hidden">
          <div class="md-card-title">Kedalaman Neumorphism</div>
          <label class="neu-row"><span>Kedalaman</span><input type="range" id="neuDepth" min="1" max="12" step="0.5"><b id="neuDepthVal"></b></label>
          <label class="neu-row"><span>Kelembutan</span><input type="range" id="neuBlur" min="4" max="30" step="1"><b id="neuBlurVal"></b></label>
          <label class="neu-row"><span>Intensitas</span><input type="range" id="neuStrength" min="20" max="100" step="5"><b id="neuStrengthVal"></b></label>
          <button id="neuReset" class="mini-btn md-btn">Reset ke Bawaan</button>
        </div>
      </section>

      <section class="md-section hidden" data-menu-panel="time">
        <h3 class="md-h">Waktu</h3>
        <div class="md-card">
          <div class="md-card-title"><span data-icon="clock" data-icon-size="15"></span> Zona waktu tampilan</div>
          <p class="md-p">Dipakai untuk semua label waktu di chart, replay, dan riwayat. Bawaan: <b>Pontianak (WIB, UTC+7)</b>.</p>
          <div id="tzQuick" class="wl-tfrow mt5-tfrow"></div>
          <label class="md-label" for="tzSelect">Semua zona waktu</label>
          <select id="tzSelect" class="md-input"></select>
          <div id="tzInfo" class="md-info"></div>
        </div>
        <div class="md-card">
          <div class="md-card-title"><span data-icon="source" data-icon-size="15"></span> Waktu server broker</div>
          <p class="md-p">Saat menarik data dari MT5 atau impor CSV, tanggal &amp; jam dibaca dalam <b>jam server broker</b>, lalu disimpan sebagai UTC. Pilih aturan jam brokermu.</p>
          <label class="md-radio"><input type="radio" name="brokerMode" id="brokerModeFixed" value="fixed" checked> <span><b>Tetap</b> — UTC + offset (mis. UTC+0, UTC+3)</span></label>
          <label class="md-radio"><input type="radio" name="brokerMode" id="brokerModeDst" value="dst"> <span><b>NY-close</b> — UTC+N musim dingin, UTC+(N+1) saat DST Amerika (mis. +2 / +3)</span></label>
          <label class="md-label" for="brokerOffset">Offset dasar (jam)</label>
          <input id="brokerOffset" type="number" step="0.5" min="-12" max="14" class="md-input">
          <div id="brokerPresets" class="wl-tfrow mt5-tfrow"></div>
          <button id="brokerSaveBtn" class="place-btn md-btn">Simpan Jam Broker</button>
          <div id="brokerNow" class="md-info"></div>
          <p class="md-p md-note">Bandingkan jam server di MT5 (Market Watch) dengan UTC untuk menentukan offset. Perubahan hanya memengaruhi data yang ditarik atau diimpor setelahnya.</p>
        </div>
      </section>

      <section class="md-section hidden" data-menu-panel="help">
        <h3 class="md-h">Bantuan</h3>
        <div class="md-card">
          <div class="md-card-title"><span data-icon="layers" data-icon-size="15"></span> Mode</div>
          <p class="md-p"><b>Lihat</b> (bawaan): tampilan bersih, hanya melihat chart. <b>Normal</b>: Buy / Sell / Pending pada data terbaru. <b>Backtest</b>: replay candle + Buy / Sell / Pending, hasil disimpan ke akunmu (wajib masuk).</p>
        </div>
        <div class="md-card">
          <div class="md-card-title">Pintasan</div>
          <table class="md-keys">
            <tr><td><kbd>Esc</kbd></td><td>Tutup menu / dialog, batalkan gambar atau pilihan titik</td></tr>
            <tr><td><kbd>Space</kbd></td><td>Play / pause replay (mode Backtest)</td></tr>
            <tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>Mundur / maju satu langkah replay</td></tr>
            <tr><td><kbd>Delete</kbd></td><td>Hapus gambar yang dipilih</td></tr>
            <tr><td>Scroll</td><td>Zoom ke posisi kursor</td></tr>
            <tr><td>Seret / dobel klik</td><td>Geser chart / reset skala</td></tr>
            <tr><td>Klik kanan</td><td>Menu chart &amp; gaya gambar</td></tr>
          </table>
        </div>
      </section>

    </div>
  </div>
</aside>

<div id="modeModal" class="modal-overlay hidden" role="dialog" aria-modal="true" aria-label="Pilih mode">
  <div class="mode-box">
    <button id="modeCloseBtn" class="sp-close mode-close" title="Tutup (Esc)"><span data-icon="close" data-icon-size="13"></span></button>
    <div id="modeStagePick" class="mode-stage">
      <div class="mode-title">Pilih Mode</div>
      <div class="mode-sub">Sekarang tampilan bersih — hanya melihat chart. Pilih cara kamu ingin bekerja:</div>
      <div class="mode-cards">
        <button id="modeCardBacktest" class="mode-card mc-backtest" style="--i:0">
          <span class="mc-ic" data-icon="history" data-icon-size="28"></span>
          <span class="mc-name">Backtest</span>
          <span class="mc-desc">Latihan di data masa lalu dengan replay candle (sub-bar M1). Buy / Sell / Pending tersedia, hasilnya tersimpan ke akunmu.</span>
          <span class="mc-tag mc-tag-req">Wajib akun</span>
        </button>
        <button id="modeCardNormal" class="mode-card mc-normal" style="--i:1">
          <span class="mc-ic" data-icon="trendingup" data-icon-size="28"></span>
          <span class="mc-name">Normal</span>
          <span class="mc-desc">Trading biasa pada data terbaru: Buy, Sell, dan Pending langsung di chart. Tanpa replay.</span>
          <span class="mc-tag">Tanpa akun</span>
        </button>
      </div>
      <button id="modeViewBtn" class="mode-link hidden">Kembali ke tampilan bersih</button>
    </div>
    <div id="modeStageLogin" class="mode-stage hidden">
      <div class="mode-shield"><span class="ms-ring"></span><span class="ms-ring ms-ring2"></span><span data-icon="shield" data-icon-size="44"></span></div>
      <div class="mode-title">Masuk untuk memakai Backtest</div>
      <div class="mode-sub">Hasil backtest (statistik + daftar trade) disimpan ke akunmu lewat cloud agar tidak hilang. Tanpa akun, hasil backtest <b>tidak bisa disimpan</b> — karena itu akun diwajibkan.</div>
      <div id="modeLoginNote" class="mode-note hidden"></div>
      <div class="mode-actions">
        <button id="modeLoginBtn" class="place-btn">Masuk / Daftar</button>
        <button id="modeLoginBackBtn" class="mini-btn">Kembali</button>
      </div>
      <div class="ticket-hint">Setelah berhasil masuk, mode Backtest terbuka otomatis.</div>
    </div>
  </div>
</div>

<div id="modeFx" class="mode-fx hidden" aria-hidden="true">
  <div class="mfx-scan"></div>
  <div class="mfx-text"><span id="modeFxTitle"></span><small id="modeFxSub"></small></div>
</div>

<div id="exitSaveModal" class="modal-overlay hidden">
  <div class="modal-box">
    <div class="modal-title"><span data-icon="cloud" data-icon-size="16"></span> Simpan hasil backtest?</div>
    <div id="exitSaveSummary" class="exit-summary"></div>
    <div id="exitSaveHint" class="ticket-hint"></div>
    <div id="exitSaveStatus" class="modal-status"></div>
    <div class="modal-actions">
      <button id="exitCancelBtn" class="mini-btn">Batal</button>
      <button id="exitDiscardBtn" class="mini-btn danger">Keluar tanpa Simpan</button>
      <button id="exitSaveBtn" class="place-btn">Simpan &amp; Keluar</button>
    </div>
  </div>
</div>

<input type="file" id="folderInput" webkitdirectory directory multiple hidden>

<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>
<script src="app.js" defer></script>
</body>
</html>
