(() => {
  'use strict';

  /* ========================================================================
     CONSTANTS & FLEET SPECIFICATION
     ======================================================================== */

  const BOARD_SIZE = 10;
  const COLUMN_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const SHIP_SPECS = [
    { id: 'carrier', name: 'Carrier', size: 5 },
    { id: 'battleship', name: 'Battleship', size: 4 },
    { id: 'cruiser', name: 'Cruiser', size: 3 },
    { id: 'submarine', name: 'Submarine', size: 3 },
    { id: 'destroyer', name: 'Destroyer', size: 2 }
  ];

  const STORAGE_KEY_SOUND = 'battleship_naval_sound_enabled';

  /* ========================================================================
     AUDIO ENGINE (BROWSER-GENERATED WEB AUDIO API)
     ======================================================================== */

  const SoundEngine = (() => {
    let audioCtx = null;
    let enabled = true;

    try {
      const saved = localStorage.getItem(STORAGE_KEY_SOUND);
      if (saved !== null) {
        enabled = saved === 'true';
      }
    } catch {
      enabled = true;
    }

    function getContext() {
      if (!enabled) return null;
      if (!audioCtx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioCtor) {
          audioCtx = new AudioCtor();
        }
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }

    function playTone({ freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.14, delay = 0 }) {
      const ctx = getContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    function playNoiseBurst(duration, gainPeak = 0.12, filterFreq = 900) {
      const ctx = getContext();
      if (!ctx) return;

      const sampleCount = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    }

    return {
      isEnabled() {
        return enabled;
      },
      toggle() {
        enabled = !enabled;
        try {
          localStorage.setItem(STORAGE_KEY_SOUND, String(enabled));
        } catch {
          // Ignore storage restrictions
        }
        if (enabled) {
          this.play('place');
        }
        return enabled;
      },
      play(effect) {
        if (!enabled) return;
        switch (effect) {
          case 'place':
            playTone({ freqStart: 480, freqEnd: 740, duration: 0.08, type: 'triangle', gainPeak: 0.12 });
            break;
          case 'rotate':
            playTone({ freqStart: 620, freqEnd: 510, duration: 0.07, type: 'sine', gainPeak: 0.09 });
            break;
          case 'invalid':
            playTone({ freqStart: 190, freqEnd: 130, duration: 0.14, type: 'sawtooth', gainPeak: 0.08 });
            break;
          case 'hit':
            playNoiseBurst(0.24, 0.18, 1200);
            playTone({ freqStart: 165, freqEnd: 55, duration: 0.24, type: 'sawtooth', gainPeak: 0.15 });
            break;
          case 'miss':
            playNoiseBurst(0.2, 0.09, 650);
            playTone({ freqStart: 440, freqEnd: 240, duration: 0.14, type: 'sine', gainPeak: 0.07 });
            break;
          case 'sunk':
            playNoiseBurst(0.38, 0.2, 1000);
            playTone({ freqStart: 220, freqEnd: 85, duration: 0.35, type: 'square', gainPeak: 0.12 });
            playTone({ freqStart: 170, freqEnd: 65, duration: 0.42, type: 'sawtooth', gainPeak: 0.11, delay: 0.12 });
            break;
          case 'victory':
            [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
              playTone({ freqStart: freq, freqEnd: freq, duration: 0.24, type: 'triangle', gainPeak: 0.12, delay: idx * 0.11 });
            });
            break;
          case 'defeat':
            [392.0, 349.23, 293.66, 220.0].forEach((freq, idx) => {
              playTone({ freqStart: freq, freqEnd: freq * 0.96, duration: 0.28, type: 'sawtooth', gainPeak: 0.09, delay: idx * 0.13 });
            });
            break;
          default:
            break;
        }
      }
    };
  })();

  /* ========================================================================
     APPLICATION STATE
     ======================================================================== */

  const state = {
    phase: 'menu', // 'menu' | 'deploy' | 'battle' | 'gameover'
    turn: 'player', // 'player' | 'enemy'
    isProcessingTurn: false,
    aiTimerId: null,
    orientation: 'horizontal',
    selectedShipId: 'carrier',
    hoverCoord: null,
    touchActiveCoord: null,
    confirmAction: null,

    playerBoard: [],
    enemyBoard: [],
    playerFleet: [],
    enemyFleet: [],

    playerStats: { shots: 0, hits: 0, score: 0 },
    enemyStats: { shots: 0, hits: 0 },
    lastPlayerShot: null,
    lastEnemyShot: null,

    aiState: {
      unsunkHits: []
    }
  };

  /* ========================================================================
     DOM REFERENCES
     ======================================================================== */

  const dom = {
    screens: {
      menu: document.getElementById('screen-menu'),
      deploy: document.getElementById('screen-deploy'),
      battle: document.getElementById('screen-battle'),
      result: document.getElementById('screen-result')
    },
    modals: {
      rules: document.getElementById('modal-rules'),
      confirm: document.getElementById('modal-confirm')
    },
    notifications: document.getElementById('notification-region'),

    // Menu buttons
    btnStartGame: document.getElementById('btn-start-game'),
    btnMenuRules: document.getElementById('btn-menu-rules'),
    btnMenuSound: document.getElementById('btn-menu-sound'),

    // Deployment UI
    deployBoard: document.getElementById('deploy-board'),
    deployStatusText: document.getElementById('deploy-status-text'),
    deployProgressPill: document.getElementById('deploy-progress-pill'),
    orientationBadge: document.getElementById('orientation-badge'),
    shipSelectorList: document.getElementById('ship-selector-list'),
    btnRotate: document.getElementById('btn-rotate'),
    btnRandomize: document.getElementById('btn-randomize'),
    btnResetFleet: document.getElementById('btn-reset-fleet'),
    btnStartBattle: document.getElementById('btn-start-battle'),
    btnDeploySound: document.getElementById('btn-deploy-sound'),
    btnDeployRules: document.getElementById('btn-deploy-rules'),
    btnDeployMenu: document.getElementById('btn-deploy-menu'),

    // Battle UI
    playerBoard: document.getElementById('player-board'),
    enemyBoard: document.getElementById('enemy-board'),
    turnIndicator: document.getElementById('turn-indicator'),
    turnIndicatorText: document.getElementById('turn-indicator-text'),
    combatLogText: document.getElementById('combat-log-text'),
    playerShipsRemaining: document.getElementById('player-ships-remaining'),
    enemyShipsRemaining: document.getElementById('enemy-ships-remaining'),
    statPlayerShots: document.getElementById('stat-player-shots'),
    statPlayerHits: document.getElementById('stat-player-hits'),
    statPlayerAccuracy: document.getElementById('stat-player-accuracy'),
    statPlayerScore: document.getElementById('stat-player-score'),
    statEnemyShots: document.getElementById('stat-enemy-shots'),
    statEnemyHits: document.getElementById('stat-enemy-hits'),
    statEnemyAccuracy: document.getElementById('stat-enemy-accuracy'),
    statEnemyRemaining: document.getElementById('stat-enemy-remaining'),
    playerFleetStatus: document.getElementById('player-fleet-status'),
    enemyFleetStatus: document.getElementById('enemy-fleet-status'),
    btnBattleSound: document.getElementById('btn-battle-sound'),
    btnBattleRules: document.getElementById('btn-battle-rules'),
    btnRestartMatch: document.getElementById('btn-restart-match'),
    btnBattleMenu: document.getElementById('btn-battle-menu'),
    inspectBanner: document.getElementById('inspect-banner'),
    inspectBannerText: document.getElementById('inspect-banner-text'),
    btnReopenResult: document.getElementById('btn-reopen-result'),
    btnInspectPlayAgain: document.getElementById('btn-inspect-play-again'),

    // Result Modal / Screen 4
    resultBadge: document.getElementById('result-badge'),
    resultTitle: document.getElementById('result-title'),
    resultSubtitle: document.getElementById('result-subtitle'),
    resultFinalScore: document.getElementById('result-final-score'),
    resultTotalShots: document.getElementById('result-total-shots'),
    resultTotalHits: document.getElementById('result-total-hits'),
    resultAccuracy: document.getElementById('result-accuracy'),
    resultShipsLeft: document.getElementById('result-ships-left'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    btnInspectBoard: document.getElementById('btn-inspect-board'),
    btnResultMenu: document.getElementById('btn-result-menu'),

    // Rules & Confirmation Modals
    btnCloseRules: document.getElementById('btn-close-rules'),
    btnRulesConfirm: document.getElementById('btn-rules-confirm'),
    confirmMessage: document.getElementById('confirm-message'),
    btnConfirmClose: document.getElementById('btn-confirm-close'),
    btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
    btnConfirmOk: document.getElementById('btn-confirm-ok')
  };

  /* ========================================================================
     CORE GAME DATA HELPERS
     ======================================================================== */

  function createEmptyBoard() {
    return Array.from({ length: BOARD_SIZE }, () =>
      Array.from({ length: BOARD_SIZE }, () => ({
        shipId: null,
        attacked: false
      }))
    );
  }

  function createFleet() {
    return SHIP_SPECS.map((spec) => ({
      id: spec.id,
      name: spec.name,
      size: spec.size,
      cells: [],
      hits: 0,
      sunk: false,
      orientation: 'horizontal'
    }));
  }

  function findShip(fleet, shipId) {
    return fleet.find((ship) => ship.id === shipId) || null;
  }

  function formatCoord(row, col) {
    return `${COLUMN_LABELS[col]}${row + 1}`;
  }

  function getShipCoordinates(row, col, size, orientation) {
    const coords = [];
    for (let i = 0; i < size; i += 1) {
      const r = orientation === 'vertical' ? row + i : row;
      const c = orientation === 'horizontal' ? col + i : col;
      coords.push({ row: r, col: c });
    }
    return coords;
  }

  function canPlaceShip(board, row, col, size, orientation, ignoreShipId = null) {
    const coords = getShipCoordinates(row, col, size, orientation);
    return coords.every(({ row: r, col: c }) => {
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
        return false;
      }
      const occupant = board[r][c].shipId;
      return occupant === null || occupant === ignoreShipId;
    });
  }

  function removeShip(board, fleet, shipId) {
    const ship = findShip(fleet, shipId);
    if (!ship) return;
    ship.cells.forEach(({ row, col }) => {
      if (board[row]?.[col]?.shipId === shipId) {
        board[row][col].shipId = null;
      }
    });
    ship.cells = [];
  }

  function placeShip(board, fleet, shipId, row, col, orientation) {
    const ship = findShip(fleet, shipId);
    if (!ship) return false;
    if (!canPlaceShip(board, row, col, ship.size, orientation, shipId)) {
      return false;
    }

    removeShip(board, fleet, shipId);
    const coords = getShipCoordinates(row, col, ship.size, orientation);
    coords.forEach(({ row: r, col: c }) => {
      board[r][c].shipId = shipId;
    });
    ship.cells = coords;
    ship.orientation = orientation;
    return true;
  }

  function clearFleetPlacement(board, fleet) {
    fleet.forEach((ship) => removeShip(board, fleet, ship.id));
  }

  function randomizeFleet(board, fleet) {
    clearFleetPlacement(board, fleet);
    for (const ship of fleet) {
      let placed = false;
      let attempts = 0;
      while (!placed && attempts < 500) {
        attempts += 1;
        const orientation = Math.random() < 0.5 ? 'horizontal' : 'vertical';
        const maxRow = orientation === 'vertical' ? BOARD_SIZE - ship.size : BOARD_SIZE - 1;
        const maxCol = orientation === 'horizontal' ? BOARD_SIZE - ship.size : BOARD_SIZE - 1;
        const row = Math.floor(Math.random() * (maxRow + 1));
        const col = Math.floor(Math.random() * (maxCol + 1));
        placed = placeShip(board, fleet, ship.id, row, col, orientation);
      }
    }
  }

  function allShipsPlaced(fleet) {
    return fleet.every((ship) => ship.cells.length === ship.size);
  }

  function countRemainingShips(fleet) {
    return fleet.filter((ship) => !ship.sunk).length;
  }

  function allShipsSunk(fleet) {
    return fleet.every((ship) => ship.sunk);
  }

  function calcAccuracy(hits, shots) {
    if (shots === 0) return 0;
    return Math.round((hits / shots) * 100);
  }

  /* ========================================================================
     COMPUTER AI OPPONENT (HUNT & TARGET ALGORITHM)
     ======================================================================== */

  function getUntriedCells(board) {
    const cells = [];
    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        if (!board[r][c].attacked) {
          cells.push({ row: r, col: c });
        }
      }
    }
    return cells;
  }

  function getOrthogonalNeighbors(row, col) {
    const deltas = [
      { dr: -1, dc: 0 },
      { dr: 1, dc: 0 },
      { dr: 0, dc: -1 },
      { dr: 0, dc: 1 }
    ];
    return deltas
      .map(({ dr, dc }) => ({ row: row + dr, col: col + dc }))
      .filter(({ row: r, col: c }) => r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE);
  }

  function pickRandomItem(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function chooseAiTarget(playerBoard, playerFleet, aiState) {
    const untried = getUntriedCells(playerBoard);
    if (untried.length === 0) return null;

    const activeHits = aiState.unsunkHits;

    // Target Mode: pursue adjacent or collinear cells around unsunk hits
    if (activeHits.length > 0) {
      const lineCandidates = [];

      if (activeHits.length >= 2) {
        // Group hits by row and column to detect ship axis alignment
        const byRow = new Map();
        const byCol = new Map();

        activeHits.forEach((hit) => {
          if (!byRow.has(hit.row)) byRow.set(hit.row, []);
          if (!byCol.has(hit.col)) byCol.set(hit.col, []);
          byRow.get(hit.row).push(hit.col);
          byCol.get(hit.col).push(hit.row);
        });

        byRow.forEach((cols, r) => {
          if (cols.length >= 2) {
            cols.sort((a, b) => a - b);
            const left = cols[0] - 1;
            const right = cols[cols.length - 1] + 1;
            if (left >= 0 && !playerBoard[r][left].attacked) {
              lineCandidates.push({ row: r, col: left });
            }
            if (right < BOARD_SIZE && !playerBoard[r][right].attacked) {
              lineCandidates.push({ row: r, col: right });
            }
          }
        });

        byCol.forEach((rows, c) => {
          if (rows.length >= 2) {
            rows.sort((a, b) => a - b);
            const up = rows[0] - 1;
            const down = rows[rows.length - 1] + 1;
            if (up >= 0 && !playerBoard[up][c].attacked) {
              lineCandidates.push({ row: up, col: c });
            }
            if (down < BOARD_SIZE && !playerBoard[down][c].attacked) {
              lineCandidates.push({ row: down, col: c });
            }
          }
        });
      }

      if (lineCandidates.length > 0) {
        return pickRandomItem(lineCandidates);
      }

      // Fall back to any untried orthogonal neighbor of an unsunk hit
      const neighborMap = new Map();
      activeHits.forEach((hit) => {
        getOrthogonalNeighbors(hit.row, hit.col).forEach((cell) => {
          if (!playerBoard[cell.row][cell.col].attacked) {
            neighborMap.set(`${cell.row},${cell.col}`, cell);
          }
        });
      });

      const neighbors = Array.from(neighborMap.values());
      if (neighbors.length > 0) {
        return pickRandomItem(neighbors);
      }
    }

    // Hunt Mode: checkerboard parity based on smallest surviving player ship
    const survivingSizes = playerFleet.filter((ship) => !ship.sunk).map((ship) => ship.size);
    const minShipSize = survivingSizes.length > 0 ? Math.min(...survivingSizes) : 2;
    const parityStep = minShipSize >= 2 ? 2 : 1;
    const parityPool = untried.filter(({ row, col }) => (row + col) % parityStep === 0);

    return pickRandomItem(parityPool.length > 0 ? parityPool : untried);
  }

  /* ========================================================================
     NOTIFICATIONS & NAVIGATION
     ======================================================================== */

  function showNotification(message, variant = 'info', badgeText = 'ALERT') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${variant}`;

    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;

    const badge = document.createElement('span');
    badge.className = 'toast__badge';
    badge.textContent = badgeText;

    toast.append(msgSpan, badge);
    dom.notifications.appendChild(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  function updateSoundButtons() {
    const enabled = SoundEngine.isEnabled();
    const labelText = enabled ? 'Sound: On' : 'Sound: Off';
    const iconText = enabled ? '🔊' : '🔇';

    [dom.btnMenuSound, dom.btnDeploySound, dom.btnBattleSound].forEach((btn) => {
      btn.setAttribute('aria-pressed', String(enabled));
      const iconEl = btn.querySelector('[aria-hidden="true"]');
      const labelEl = btn.querySelector('.sound-label');
      if (iconEl) iconEl.textContent = iconText;
      if (labelEl) labelEl.textContent = labelText;
    });
  }

  function switchScreen(screenName) {
    Object.entries(dom.screens).forEach(([key, el]) => {
      if (key === 'result') return;
      el.hidden = key !== screenName;
    });
    if (screenName !== 'battle') {
      dom.screens.result.hidden = true;
    }
  }

  function openRulesModal() {
    dom.modals.rules.hidden = false;
  }

  function closeRulesModal() {
    dom.modals.rules.hidden = true;
  }

  function openConfirmModal(message, onConfirm) {
    dom.confirmMessage.textContent = message;
    state.confirmAction = onConfirm;
    dom.modals.confirm.hidden = false;
  }

  function closeConfirmModal() {
    dom.modals.confirm.hidden = true;
    state.confirmAction = null;
  }

  /* ========================================================================
     BOARD DOM GENERATION & RENDERING
     ======================================================================== */

  function buildGridDOM(container, mode) {
    container.textContent = '';

    const corner = document.createElement('div');
    corner.className = 'board-label board-label--corner';
    corner.textContent = '⌖';
    container.appendChild(corner);

    COLUMN_LABELS.forEach((colChar) => {
      const label = document.createElement('div');
      label.className = 'board-label';
      label.textContent = colChar;
      container.appendChild(label);
    });

    for (let r = 0; r < BOARD_SIZE; r += 1) {
      const rowLabel = document.createElement('div');
      rowLabel.className = 'board-label';
      rowLabel.textContent = String(r + 1);
      container.appendChild(rowLabel);

      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const cellBtn = document.createElement('button');
        cellBtn.type = 'button';
        cellBtn.className = 'grid-cell';
        cellBtn.dataset.row = String(r);
        cellBtn.dataset.col = String(c);
        cellBtn.setAttribute('role', 'gridcell');
        cellBtn.setAttribute('aria-label', `${mode} sector ${formatCoord(r, c)}`);
        container.appendChild(cellBtn);
      }
    }
  }

  function getCellElement(container, row, col) {
    return container.querySelector(`.grid-cell[data-row="${row}"][data-col="${col}"]`);
  }

  function renderDeploymentBoard() {
    const cells = dom.deployBoard.querySelectorAll('.grid-cell');
    cells.forEach((cellEl) => {
      const r = Number(cellEl.dataset.row);
      const c = Number(cellEl.dataset.col);
      const cellData = state.playerBoard[r][c];

      cellEl.className = 'grid-cell';
      if (cellData.shipId !== null) {
        cellEl.classList.add('cell--ship');
      }
    });

    // Apply live hover or touch preview if a ship is currently selected
    const previewCoord = state.hoverCoord || state.touchActiveCoord;
    if (previewCoord && state.selectedShipId) {
      const ship = findShip(state.playerFleet, state.selectedShipId);
      if (ship) {
        const coords = getShipCoordinates(previewCoord.row, previewCoord.col, ship.size, state.orientation);
        const valid = canPlaceShip(
          state.playerBoard,
          previewCoord.row,
          previewCoord.col,
          ship.size,
          state.orientation,
          ship.id
        );
        coords.forEach(({ row, col }) => {
          if (row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE) {
            const targetCell = getCellElement(dom.deployBoard, row, col);
            if (targetCell) {
              targetCell.classList.add(valid ? 'cell--preview-valid' : 'cell--preview-invalid');
            }
          }
        });
      }
    }
  }

  function renderShipSelector() {
    dom.shipSelectorList.textContent = '';

    state.playerFleet.forEach((ship) => {
      const isPlaced = ship.cells.length === ship.size;
      const isSelected = state.selectedShipId === ship.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ship-option';
      if (isSelected) btn.classList.add('ship-option--selected');
      if (isPlaced) btn.classList.add('ship-option--placed');
      btn.dataset.shipId = ship.id;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(isSelected));

      const info = document.createElement('div');
      info.className = 'ship-option__info';

      const nameEl = document.createElement('span');
      nameEl.className = 'ship-option__name';
      nameEl.textContent = ship.name;

      const metaEl = document.createElement('span');
      metaEl.className = 'ship-option__meta';
      metaEl.textContent = isPlaced
        ? `Deployed (${ship.orientation === 'horizontal' ? 'H' : 'V'}) · Click to move`
        : `${ship.size} cells · Ready`;

      info.append(nameEl, metaEl);

      const blocks = document.createElement('div');
      blocks.className = 'ship-blocks';
      for (let i = 0; i < ship.size; i += 1) {
        const unit = document.createElement('span');
        unit.className = 'ship-block-unit';
        blocks.appendChild(unit);
      }

      btn.append(info, blocks);
      btn.addEventListener('click', () => {
        state.selectedShipId = ship.id;
        if (isPlaced) {
          state.orientation = ship.orientation;
          updateOrientationBadge();
        }
        renderDeploymentUI();
      });

      dom.shipSelectorList.appendChild(btn);
    });

    const placedCount = state.playerFleet.filter((ship) => ship.cells.length === ship.size).length;
    dom.deployProgressPill.textContent = `${placedCount} / ${SHIP_SPECS.length} Placed`;
    const ready = allShipsPlaced(state.playerFleet);
    dom.btnStartBattle.disabled = !ready;

    if (ready) {
      dom.deployStatusText.textContent = 'All five ships positioned. Ready to launch battle or reposition any vessel.';
    } else {
      const activeShip = findShip(state.playerFleet, state.selectedShipId);
      dom.deployStatusText.textContent = activeShip
        ? `Deploying ${activeShip.name} (${activeShip.size} cells) — ${state.orientation}.`
        : 'Select an unplaced ship from the dockyard.';
    }
  }

  function updateOrientationBadge() {
    dom.orientationBadge.textContent =
      state.orientation === 'horizontal' ? 'Horizontal' : 'Vertical';
  }

  function renderDeploymentUI() {
    updateOrientationBadge();
    renderShipSelector();
    renderDeploymentBoard();
  }

  function renderBattleBoards() {
    // Player ocean grid
    const playerCells = dom.playerBoard.querySelectorAll('.grid-cell');
    playerCells.forEach((cellEl) => {
      const r = Number(cellEl.dataset.row);
      const c = Number(cellEl.dataset.col);
      const cell = state.playerBoard[r][c];
      const ship = cell.shipId ? findShip(state.playerFleet, cell.shipId) : null;

      cellEl.className = 'grid-cell';
      if (ship && ship.sunk) {
        cellEl.classList.add('cell--sunk');
      } else if (cell.attacked && cell.shipId) {
        cellEl.classList.add('cell--hit');
      } else if (cell.attacked) {
        cellEl.classList.add('cell--miss');
      } else if (cell.shipId) {
        cellEl.classList.add('cell--ship');
      }

      if (state.lastEnemyShot && state.lastEnemyShot.row === r && state.lastEnemyShot.col === c) {
        cellEl.classList.add('cell--last-shot');
      }
      cellEl.disabled = true;
    });

    // Enemy radar grid (fog of war unless hit, miss, or game over reveal)
    const enemyCells = dom.enemyBoard.querySelectorAll('.grid-cell');
    const lockEnemyGrid = state.phase !== 'battle' || state.turn !== 'player' || state.isProcessingTurn;

    enemyCells.forEach((cellEl) => {
      const r = Number(cellEl.dataset.row);
      const c = Number(cellEl.dataset.col);
      const cell = state.enemyBoard[r][c];
      const ship = cell.shipId ? findShip(state.enemyFleet, cell.shipId) : null;

      cellEl.className = 'grid-cell';
      if (ship && ship.sunk) {
        cellEl.classList.add('cell--sunk');
      } else if (cell.attacked && cell.shipId) {
        cellEl.classList.add('cell--hit');
      } else if (cell.attacked) {
        cellEl.classList.add('cell--miss');
      } else if (state.phase === 'gameover' && cell.shipId) {
        // Reveal remaining enemy ships when match concludes
        cellEl.classList.add('cell--ship');
      }

      if (state.lastPlayerShot && state.lastPlayerShot.row === r && state.lastPlayerShot.col === c) {
        cellEl.classList.add('cell--last-shot');
      }

      cellEl.disabled = lockEnemyGrid || cell.attacked;
    });
  }

  function renderFleetStatusBadges(container, fleet, hideIntactDetails = false) {
    container.textContent = '';
    fleet.forEach((ship) => {
      const badge = document.createElement('span');
      badge.className = 'fleet-badge';

      if (ship.sunk) {
        badge.classList.add('fleet-badge--sunk');
      } else if (!hideIntactDetails && ship.hits > 0) {
        badge.classList.add('fleet-badge--damaged');
      }

      const nameSpan = document.createElement('span');
      nameSpan.textContent = ship.name;

      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'fleet-badge__size';
      sizeSpan.textContent = ship.sunk ? 'SUNK' : `${ship.size}`;

      badge.append(nameSpan, sizeSpan);
      container.appendChild(badge);
    });
  }

  function renderBattleTelemetry() {
    const pShots = state.playerStats.shots;
    const pHits = state.playerStats.hits;
    const pAcc = calcAccuracy(pHits, pShots);
    const eShots = state.enemyStats.shots;
    const eHits = state.enemyStats.hits;
    const eAcc = calcAccuracy(eHits, eShots);

    const pRemain = countRemainingShips(state.playerFleet);
    const eRemain = countRemainingShips(state.enemyFleet);

    dom.statPlayerShots.textContent = String(pShots);
    dom.statPlayerHits.textContent = String(pHits);
    dom.statPlayerAccuracy.textContent = `${pAcc}%`;
    dom.statPlayerScore.textContent = String(state.playerStats.score);

    dom.statEnemyShots.textContent = String(eShots);
    dom.statEnemyHits.textContent = String(eHits);
    dom.statEnemyAccuracy.textContent = `${eAcc}%`;
    dom.statEnemyRemaining.textContent = `${eRemain} / ${SHIP_SPECS.length}`;

    dom.playerShipsRemaining.textContent = String(pRemain);
    dom.enemyShipsRemaining.textContent = String(eRemain);

    renderFleetStatusBadges(dom.playerFleetStatus, state.playerFleet, false);
    renderFleetStatusBadges(dom.enemyFleetStatus, state.enemyFleet, true);

    dom.turnIndicator.className = 'turn-indicator';
    if (state.phase === 'gameover') {
      dom.turnIndicator.classList.add('turn-indicator--over');
      dom.turnIndicatorText.textContent = 'ENGAGEMENT CONCLUDED';
    } else if (state.turn === 'player') {
      dom.turnIndicator.classList.add('turn-indicator--player');
      dom.turnIndicatorText.textContent = 'YOUR TURN — SELECT TARGET';
    } else {
      dom.turnIndicator.classList.add('turn-indicator--enemy');
      dom.turnIndicatorText.textContent = 'ENEMY TURN — INCOMING SALVO';
    }
  }

  function renderBattleUI() {
    renderBattleBoards();
    renderBattleTelemetry();
  }

  /* ========================================================================
     DEPLOYMENT FLOW & EVENT HANDLERS
     ======================================================================== */

  function selectNextUnplacedShip() {
    const next = state.playerFleet.find((ship) => ship.cells.length !== ship.size);
    state.selectedShipId = next ? next.id : null;
  }

  function startDeploymentPhase() {
    window.clearTimeout(state.aiTimerId);
    state.aiTimerId = null;
    state.phase = 'deploy';
    state.turn = 'player';
    state.isProcessingTurn = false;
    state.orientation = 'horizontal';
    state.hoverCoord = null;
    state.touchActiveCoord = null;

    state.playerBoard = createEmptyBoard();
    state.playerFleet = createFleet();
    state.selectedShipId = SHIP_SPECS[0].id;

    dom.inspectBanner.hidden = true;
    dom.screens.result.hidden = true;
    switchScreen('deploy');
    renderDeploymentUI();
  }

  function attemptDeployAt(row, col) {
    if (state.phase !== 'deploy') return;

    // If all ships are already placed and no ship is selected, clicking a ship picks it up
    if (!state.selectedShipId) {
      const clickedShipId = state.playerBoard[row][col].shipId;
      if (clickedShipId) {
        const ship = findShip(state.playerFleet, clickedShipId);
        state.selectedShipId = clickedShipId;
        state.orientation = ship ? ship.orientation : 'horizontal';
        removeShip(state.playerBoard, state.playerFleet, clickedShipId);
        SoundEngine.play('rotate');
        renderDeploymentUI();
      }
      return;
    }

    const activeShip = findShip(state.playerFleet, state.selectedShipId);
    if (!activeShip) return;

    const placed = placeShip(
      state.playerBoard,
      state.playerFleet,
      activeShip.id,
      row,
      col,
      state.orientation
    );

    if (placed) {
      SoundEngine.play('place');
      selectNextUnplacedShip();
      renderDeploymentUI();
    } else {
      SoundEngine.play('invalid');
      showNotification(
        `Cannot place ${activeShip.name} at ${formatCoord(row, col)} — out of bounds or overlapping.`,
        'warn',
        'INVALID'
      );
    }
  }

  function toggleShipOrientation() {
    if (state.phase !== 'deploy') return;
    state.orientation = state.orientation === 'horizontal' ? 'vertical' : 'horizontal';
    SoundEngine.play('rotate');
    renderDeploymentUI();
  }

  function handleRandomizeDeployment() {
    if (state.phase !== 'deploy') return;
    randomizeFleet(state.playerBoard, state.playerFleet);
    state.selectedShipId = null;
    state.hoverCoord = null;
    SoundEngine.play('place');
    renderDeploymentUI();
  }

  function handleResetDeployment() {
    if (state.phase !== 'deploy') return;
    clearFleetPlacement(state.playerBoard, state.playerFleet);
    state.selectedShipId = SHIP_SPECS[0].id;
    state.hoverCoord = null;
    SoundEngine.play('rotate');
    renderDeploymentUI();
  }

  /* ========================================================================
     BATTLE FLOW & WIN / LOSS RESOLUTION
     ======================================================================== */

  function startBattlePhase() {
    if (!allShipsPlaced(state.playerFleet)) {
      SoundEngine.play('invalid');
      showNotification('Deploy all five warships before launching battle.', 'warn', 'FLEET');
      return;
    }

    window.clearTimeout(state.aiTimerId);
    state.aiTimerId = null;

    state.phase = 'battle';
    state.turn = 'player';
    state.isProcessingTurn = false;

    state.enemyBoard = createEmptyBoard();
    state.enemyFleet = createFleet();
    randomizeFleet(state.enemyBoard, state.enemyFleet);

    state.playerStats = { shots: 0, hits: 0, score: 0 };
    state.enemyStats = { shots: 0, hits: 0 };
    state.lastPlayerShot = null;
    state.lastEnemyShot = null;
    state.aiState = { unsunkHits: [] };

    dom.inspectBanner.hidden = true;
    dom.screens.result.hidden = true;
    dom.combatLogText.textContent =
      'Enemy fleet detected. Select coordinates on the Enemy Radar Grid to launch your opening salvo.';

    switchScreen('battle');
    renderBattleUI();
    SoundEngine.play('place');
  }

  function computeFinalScore(winner) {
    const accuracy = calcAccuracy(state.playerStats.hits, state.playerStats.shots);
    const intactShipsBonus = countRemainingShips(state.playerFleet) * 200;
    const victoryBonus = winner === 'player' ? 1000 : 0;
    const accuracyBonus = accuracy * 12;
    return Math.max(0, state.playerStats.score + accuracyBonus + intactShipsBonus + victoryBonus);
  }

  function endGame(winner) {
    window.clearTimeout(state.aiTimerId);
    state.aiTimerId = null;
    state.phase = 'gameover';
    state.isProcessingTurn = false;

    const finalScore = computeFinalScore(winner);
    state.playerStats.score = finalScore;
    renderBattleUI();

    const accuracy = calcAccuracy(state.playerStats.hits, state.playerStats.shots);
    const shipsLeft = countRemainingShips(state.playerFleet);
    const isVictory = winner === 'player';

    dom.resultBadge.className = `result-badge ${isVictory ? 'result-badge--victory' : 'result-badge--defeat'}`;
    dom.resultBadge.textContent = isVictory ? 'MISSION ACCOMPLISHED' : 'FLEET LOST';

    dom.resultTitle.className = `result-title ${isVictory ? 'result-title--victory' : 'result-title--defeat'}`;
    dom.resultTitle.textContent = isVictory ? 'VICTORY' : 'DEFEAT';

    dom.resultSubtitle.textContent = isVictory
      ? 'All five enemy warships have been destroyed. Naval supremacy secured.'
      : 'The AI commander sank your entire fleet. Regroup and redeploy.';

    dom.resultFinalScore.textContent = String(finalScore);
    dom.resultTotalShots.textContent = String(state.playerStats.shots);
    dom.resultTotalHits.textContent = String(state.playerStats.hits);
    dom.resultAccuracy.textContent = `${accuracy}%`;
    dom.resultShipsLeft.textContent = `${shipsLeft} / ${SHIP_SPECS.length}`;

    dom.inspectBannerText.textContent = isVictory
      ? `Victory! Final Score: ${finalScore} (${accuracy}% accuracy).`
      : `Defeat. Final Score: ${finalScore} (${accuracy}% accuracy).`;

    SoundEngine.play(isVictory ? 'victory' : 'defeat');
    dom.screens.result.hidden = false;
  }

  function handlePlayerAttack(row, col) {
    if (state.phase !== 'battle' || state.turn !== 'player' || state.isProcessingTurn) {
      return;
    }

    const cell = state.enemyBoard[row][col];
    if (cell.attacked) {
      return;
    }

    cell.attacked = true;
    state.playerStats.shots += 1;
    state.lastPlayerShot = { row, col };

    const coordText = formatCoord(row, col);

    if (cell.shipId) {
      const ship = findShip(state.enemyFleet, cell.shipId);
      state.playerStats.hits += 1;
      state.playerStats.score += 100;
      ship.hits += 1;

      if (ship.hits >= ship.size) {
        ship.sunk = true;
        state.playerStats.score += 250;
        SoundEngine.play('sunk');
        dom.combatLogText.textContent = `Direct hit at ${coordText}! Enemy ${ship.name} has been SUNK!`;
        showNotification(`Enemy ${ship.name} sunk!`, 'sunk-enemy', 'SHIP SUNK');
      } else {
        SoundEngine.play('hit');
        dom.combatLogText.textContent = `Direct hit on hostile vessel at ${coordText}!`;
      }

      if (allShipsSunk(state.enemyFleet)) {
        endGame('player');
        return;
      }
    } else {
      SoundEngine.play('miss');
      dom.combatLogText.textContent = `Shot at ${coordText} splashed into open water (Miss).`;
    }

    // Transition to AI turn
    state.turn = 'enemy';
    state.isProcessingTurn = true;
    renderBattleUI();

    state.aiTimerId = window.setTimeout(executeEnemyTurn, 520);
  }

  function executeEnemyTurn() {
    if (state.phase !== 'battle') return;

    const target = chooseAiTarget(state.playerBoard, state.playerFleet, state.aiState);
    if (!target) {
      state.turn = 'player';
      state.isProcessingTurn = false;
      renderBattleUI();
      return;
    }

    const { row, col } = target;
    const cell = state.playerBoard[row][col];
    cell.attacked = true;
    state.enemyStats.shots += 1;
    state.lastEnemyShot = { row, col };

    const coordText = formatCoord(row, col);

    if (cell.shipId) {
      const ship = findShip(state.playerFleet, cell.shipId);
      state.enemyStats.hits += 1;
      ship.hits += 1;
      state.aiState.unsunkHits.push({ row, col, shipId: ship.id });

      if (ship.hits >= ship.size) {
        ship.sunk = true;
        // Clear only hits belonging to the sunk ship so adjacent damaged ships remain targeted
        state.aiState.unsunkHits = state.aiState.unsunkHits.filter(
          (hit) => hit.shipId !== ship.id
        );
        SoundEngine.play('sunk');
        dom.combatLogText.textContent = `Warning! Enemy struck ${coordText} and SUNK your ${ship.name}!`;
        showNotification(`Your ${ship.name} was sunk!`, 'sunk-player', 'FLEET LOSS');
      } else {
        SoundEngine.play('hit');
        dom.combatLogText.textContent = `Incoming enemy hit on your ${ship.name} at ${coordText}!`;
      }

      if (allShipsSunk(state.playerFleet)) {
        endGame('enemy');
        return;
      }
    } else {
      SoundEngine.play('miss');
      dom.combatLogText.textContent = `Enemy salvo at ${coordText} missed your fleet. Your turn to fire.`;
    }

    state.turn = 'player';
    state.isProcessingTurn = false;
    renderBattleUI();
  }

  /* ========================================================================
     EVENT BINDINGS
     ======================================================================== */

  function getCellFromEventTarget(target) {
    const cellEl = target.closest('.grid-cell');
    if (!cellEl) return null;
    return {
      row: Number(cellEl.dataset.row),
      col: Number(cellEl.dataset.col)
    };
  }

  function bindDeploymentEvents() {
    let lastTouchTimestamp = 0;

    // Mouse hover preview
    dom.deployBoard.addEventListener('pointermove', (event) => {
      if (state.phase !== 'deploy' || event.pointerType === 'touch') return;
      const coord = getCellFromEventTarget(event.target);
      if (!coord) return;
      if (
        !state.hoverCoord ||
        state.hoverCoord.row !== coord.row ||
        state.hoverCoord.col !== coord.col
      ) {
        state.hoverCoord = coord;
        renderDeploymentBoard();
      }
    });

    dom.deployBoard.addEventListener('pointerleave', () => {
      if (state.hoverCoord) {
        state.hoverCoord = null;
        renderDeploymentBoard();
      }
    });

    // Touch drag preview & tap placement
    dom.deployBoard.addEventListener('pointerdown', (event) => {
      if (state.phase !== 'deploy' || event.pointerType !== 'touch') return;
      const coord = getCellFromEventTarget(event.target);
      if (coord) {
        state.touchActiveCoord = coord;
        renderDeploymentBoard();
      }
    });

    dom.deployBoard.addEventListener('touchmove', (event) => {
      if (state.phase !== 'deploy' || event.touches.length === 0) return;
      const touch = event.touches[0];
      const elem = document.elementFromPoint(touch.clientX, touch.clientY);
      if (!elem) return;
      const coord = getCellFromEventTarget(elem);
      if (coord) {
        state.touchActiveCoord = coord;
        renderDeploymentBoard();
      }
    }, { passive: true });

    dom.deployBoard.addEventListener('pointerup', (event) => {
      if (state.phase !== 'deploy' || event.pointerType !== 'touch') return;
      lastTouchTimestamp = Date.now();
      const coord = state.touchActiveCoord || getCellFromEventTarget(event.target);
      state.touchActiveCoord = null;
      if (coord) {
        attemptDeployAt(coord.row, coord.col);
      } else {
        renderDeploymentBoard();
      }
    });

    dom.deployBoard.addEventListener('pointercancel', () => {
      state.touchActiveCoord = null;
      renderDeploymentBoard();
    });

    // Desktop mouse click placement (guarded against synthetic post-touch clicks)
    dom.deployBoard.addEventListener('click', (event) => {
      if (state.phase !== 'deploy') return;
      if (event.pointerType === 'touch' || Date.now() - lastTouchTimestamp < 450) return;
      const coord = getCellFromEventTarget(event.target);
      if (coord) {
        attemptDeployAt(coord.row, coord.col);
      }
    });

    // Right-click on deployment board rotates ship
    dom.deployBoard.addEventListener('contextmenu', (event) => {
      if (state.phase !== 'deploy') return;
      event.preventDefault();
      toggleShipOrientation();
    });

    dom.btnRotate.addEventListener('click', toggleShipOrientation);
    dom.btnRandomize.addEventListener('click', handleRandomizeDeployment);
    dom.btnResetFleet.addEventListener('click', handleResetDeployment);
    dom.btnStartBattle.addEventListener('click', startBattlePhase);

    dom.btnDeployMenu.addEventListener('click', () => {
      state.phase = 'menu';
      switchScreen('menu');
    });
  }

  function bindBattleEvents() {
    dom.enemyBoard.addEventListener('click', (event) => {
      const coord = getCellFromEventTarget(event.target);
      if (coord) {
        handlePlayerAttack(coord.row, coord.col);
      }
    });

    dom.btnRestartMatch.addEventListener('click', () => {
      if (state.phase === 'gameover') {
        startDeploymentPhase();
        return;
      }
      openConfirmModal(
        'Restart the active match? Your current battle progress will be lost.',
        () => startDeploymentPhase()
      );
    });

    dom.btnBattleMenu.addEventListener('click', () => {
      if (state.phase === 'gameover') {
        state.phase = 'menu';
        switchScreen('menu');
        return;
      }
      openConfirmModal(
        'Return to the Main Menu? Your active battle will be forfeited.',
        () => {
          window.clearTimeout(state.aiTimerId);
          state.aiTimerId = null;
          state.phase = 'menu';
          switchScreen('menu');
        }
      );
    });

    dom.btnPlayAgain.addEventListener('click', startDeploymentPhase);
    dom.btnInspectPlayAgain.addEventListener('click', startDeploymentPhase);

    dom.btnInspectBoard.addEventListener('click', () => {
      dom.screens.result.hidden = true;
      dom.inspectBanner.hidden = false;
    });

    dom.btnReopenResult.addEventListener('click', () => {
      dom.screens.result.hidden = false;
    });

    dom.btnResultMenu.addEventListener('click', () => {
      dom.screens.result.hidden = true;
      state.phase = 'menu';
      switchScreen('menu');
    });
  }

  function bindGlobalEvents() {
    dom.btnStartGame.addEventListener('click', startDeploymentPhase);

    [dom.btnMenuSound, dom.btnDeploySound, dom.btnBattleSound].forEach((btn) => {
      btn.addEventListener('click', () => {
        SoundEngine.toggle();
        updateSoundButtons();
      });
    });

    [dom.btnMenuRules, dom.btnDeployRules, dom.btnBattleRules].forEach((btn) => {
      btn.addEventListener('click', openRulesModal);
    });

    dom.btnCloseRules.addEventListener('click', closeRulesModal);
    dom.btnRulesConfirm.addEventListener('click', closeRulesModal);

    dom.modals.rules.addEventListener('click', (event) => {
      if (event.target === dom.modals.rules) closeRulesModal();
    });

    dom.btnConfirmClose.addEventListener('click', closeConfirmModal);
    dom.btnConfirmCancel.addEventListener('click', closeConfirmModal);
    dom.btnConfirmOk.addEventListener('click', () => {
      const action = state.confirmAction;
      closeConfirmModal();
      if (typeof action === 'function') {
        action();
      }
    });

    dom.modals.confirm.addEventListener('click', (event) => {
      if (event.target === dom.modals.confirm) closeConfirmModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!dom.modals.rules.hidden) closeRulesModal();
        if (!dom.modals.confirm.hidden) closeConfirmModal();
        return;
      }

      if (
        (event.key === 'r' || event.key === 'R') &&
        state.phase === 'deploy' &&
        dom.modals.rules.hidden &&
        dom.modals.confirm.hidden
      ) {
        event.preventDefault();
        toggleShipOrientation();
      }
    });
  }

  /* ========================================================================
     INITIALIZATION
     ======================================================================== */

  function init() {
    buildGridDOM(dom.deployBoard, 'Deployment');
    buildGridDOM(dom.playerBoard, 'Your');
    buildGridDOM(dom.enemyBoard, 'Enemy');

    updateSoundButtons();
    bindGlobalEvents();
    bindDeploymentEvents();
    bindBattleEvents();
    switchScreen('menu');
  }

  init();
})();
