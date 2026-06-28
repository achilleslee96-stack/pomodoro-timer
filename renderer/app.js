// ========== 番茄钟状态管理 ==========

const STATE = {
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
};

const PHASE = {
  WORK: 'work',
  BREAK: 'break',
  LONGBREAK: 'longbreak',
};

// ========== DOM 元素 ==========
const timeText = document.getElementById('time-text');
const phaseLabel = document.getElementById('phase-label');
const ringProgress = document.querySelector('.ring-progress');
const btnStart = document.getElementById('btn-start');
const btnReset = document.getElementById('btn-reset');
const btnSkip = document.getElementById('btn-skip');
const btnSettings = document.getElementById('btn-settings');
const btnMinimize = document.getElementById('btn-minimize');
const btnClose = document.getElementById('btn-close');
const btnSaveSettings = document.getElementById('btn-save-settings');
const settingsOverlay = document.getElementById('settings-overlay');
const counterText = document.getElementById('counter-text');
const workDurationInput = document.getElementById('work-duration');
const breakDurationInput = document.getElementById('break-duration');
const longbreakDurationInput = document.getElementById('longbreak-duration');
const longbreakIntervalInput = document.getElementById('longbreak-interval');

// ========== 设置 ==========
const CIRCUMFERENCE = 2 * Math.PI * 88; // ≈ 552.92

let settings = loadSettings();
let timerState = STATE.IDLE;
let currentPhase = PHASE.WORK;
let totalSeconds = settings.workMinutes * 60;
let remainingSeconds = totalSeconds;
let completedSessions = 0;
let consecutiveWorkSessions = 0;
let intervalId = null;

// ========== 设置持久化 ==========
function loadSettings() {
  try {
    const saved = localStorage.getItem('pomodoro-settings');
    if (saved) return JSON.parse(saved);
  } catch (_) { /* ignore */ }
  return {
    workMinutes: 25,
    breakMinutes: 5,
    longbreakMinutes: 15,
    longbreakInterval: 4,
  };
}

function saveSettings() {
  localStorage.setItem('pomodoro-settings', JSON.stringify(settings));
}

function applySettingsToUI() {
  workDurationInput.value = settings.workMinutes;
  breakDurationInput.value = settings.breakMinutes;
  longbreakDurationInput.value = settings.longbreakMinutes;
  longbreakIntervalInput.value = settings.longbreakInterval;
  document.getElementById('work-val').textContent = settings.workMinutes;
  document.getElementById('break-val').textContent = settings.breakMinutes;
  document.getElementById('longbreak-val').textContent = settings.longbreakMinutes;
  document.getElementById('interval-val').textContent = settings.longbreakInterval;
}

applySettingsToUI();

// ========== 格式化时间 ==========
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

// ========== 进度环更新 ==========
function updateRing() {
  const fraction = 1 - remainingSeconds / totalSeconds;
  const offset = CIRCUMFERENCE * fraction;
  ringProgress.style.strokeDashoffset = CIRCUMFERENCE - offset;
}

function setRingFull() {
  ringProgress.style.strokeDashoffset = 0;
}

// ========== UI 更新 ==========
function updateDisplay() {
  timeText.textContent = formatTime(remainingSeconds);
  updateRing();

  // 最后 10 秒闪烁警告
  if (remainingSeconds <= 10 && timerState === STATE.RUNNING) {
    timeText.classList.add('warning');
  } else {
    timeText.classList.remove('warning');
  }

  // 更新托盘提示
  const phaseStr = currentPhase === PHASE.WORK ? '工作' : '休息';
  window.pomodoroAPI?.setTrayTitle(
    `🍅 ${formatTime(remainingSeconds)} — ${phaseStr}`
  );

  // 浏览器标签页标题
  if (!isElectron) {
    document.title = `${formatTime(remainingSeconds)} | 🍅 番茄钟 — ${phaseStr}`;
  }
}

function updatePhaseUI() {
  if (currentPhase === PHASE.WORK) {
    phaseLabel.textContent = '⚡ 专注工作';
    ringProgress.classList.remove('break-mode');
  } else if (currentPhase === PHASE.LONGBREAK) {
    phaseLabel.textContent = '🌴 长休息';
    ringProgress.classList.add('break-mode');
  } else {
    phaseLabel.textContent = '☕ 休息一下';
    ringProgress.classList.add('break-mode');
  }
}

function updateButtonUI() {
  if (timerState === STATE.RUNNING) {
    btnStart.textContent = '⏸';
    btnStart.classList.add('paused');
  } else {
    btnStart.textContent = '▶';
    btnStart.classList.remove('paused');
  }
}

function updateCounter() {
  counterText.textContent = `已完成 ${completedSessions} 个番茄`;
}

// ========== 计时核心逻辑 ==========
function startTimer() {
  if (timerState === STATE.RUNNING) return;

  if (timerState === STATE.IDLE) {
    // 首次开始
    if (currentPhase === PHASE.WORK) {
      totalSeconds = settings.workMinutes * 60;
    } else if (currentPhase === PHASE.LONGBREAK) {
      totalSeconds = settings.longbreakMinutes * 60;
    } else {
      totalSeconds = settings.breakMinutes * 60;
    }
    remainingSeconds = totalSeconds;
  }

  timerState = STATE.RUNNING;
  updateButtonUI();

  intervalId = setInterval(() => {
    remainingSeconds--;
    updateDisplay();

    if (remainingSeconds <= 0) {
      timerComplete();
    }
  }, 1000);
}

function pauseTimer() {
  if (timerState !== STATE.RUNNING) return;
  timerState = STATE.PAUSED;
  clearInterval(intervalId);
  intervalId = null;
  updateButtonUI();
}

function resetTimer() {
  clearInterval(intervalId);
  intervalId = null;
  timerState = STATE.IDLE;
  currentPhase = PHASE.WORK;
  totalSeconds = settings.workMinutes * 60;
  remainingSeconds = totalSeconds;
  consecutiveWorkSessions = 0;
  updateButtonUI();
  updatePhaseUI();
  setRingFull();
  updateDisplay();
  timeText.classList.remove('warning');
  ringProgress.classList.remove('break-mode');
}

function toggleTimer() {
  if (timerState === STATE.RUNNING) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function timerComplete() {
  clearInterval(intervalId);
  intervalId = null;

  if (currentPhase === PHASE.WORK) {
    // 工作完成
    completedSessions++;
    consecutiveWorkSessions++;
    updateCounter();

    // 判断是否进入长休息
    if (consecutiveWorkSessions >= settings.longbreakInterval) {
      currentPhase = PHASE.LONGBREAK;
      totalSeconds = settings.longbreakMinutes * 60;
      consecutiveWorkSessions = 0;
      notify(
        '🍅 番茄完成！',
        `太棒了！已完成 ${completedSessions} 个番茄。该来一次 ${settings.longbreakMinutes} 分钟的长休息了~`
      );
    } else {
      currentPhase = PHASE.BREAK;
      totalSeconds = settings.breakMinutes * 60;
      notify(
        '🍅 番茄完成！',
        `专注时间结束！休息 ${settings.breakMinutes} 分钟吧~`
      );
    }
  } else {
    // 休息完成，进入工作
    currentPhase = PHASE.WORK;
    totalSeconds = settings.workMinutes * 60;
    notify(
      '⏰ 休息结束',
      '开始新的番茄吧！'
    );
  }

  remainingSeconds = totalSeconds;
  timerState = STATE.IDLE;
  updatePhaseUI();
  updateButtonUI();
  setRingFull();
  updateDisplay();
  timeText.classList.remove('warning');
}

function skipPhase() {
  if (timerState === STATE.IDLE && currentPhase === PHASE.WORK) return;
  clearInterval(intervalId);
  intervalId = null;
  timerComplete();
}

// ========== 通知（Electron 或浏览器） ==========
function notify(title, body) {
  if (window.pomodoroAPI) {
    window.pomodoroAPI.sendNotification(title, body);
  } else if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

// 请求浏览器通知权限
if (!window.pomodoroAPI && 'Notification' in window && Notification.permission === 'default') {
  document.addEventListener('click', function requestNotify() {
    Notification.requestPermission();
    document.removeEventListener('click', requestNotify);
  }, { once: true });
}

// ========== 双模式适配 ==========
const isElectron = !!window.pomodoroAPI;

if (!isElectron) {
  // 浏览器模式：隐藏标题栏按钮，标题居中
  document.getElementById('title-bar').style.justifyContent = 'center';
  document.getElementById('title-actions').style.display = 'none';
}

// ========== 窗口控制 ==========
btnMinimize.addEventListener('click', () => {
  window.pomodoroAPI?.minimizeWindow();
});

btnClose.addEventListener('click', () => {
  window.close?.();
});

// ========== 托盘菜单监听 ==========
window.pomodoroAPI?.onTrayToggle(() => {
  toggleTimer();
});

// ========== 按钮事件 ==========
btnStart.addEventListener('click', toggleTimer);
btnReset.addEventListener('click', resetTimer);
btnSkip.addEventListener('click', skipPhase);

// ========== 设置面板 ==========
btnSettings.addEventListener('click', () => {
  applySettingsToUI();
  settingsOverlay.classList.remove('hidden');
});

settingsOverlay.addEventListener('click', (e) => {
  if (e.target === settingsOverlay) {
    settingsOverlay.classList.add('hidden');
  }
});

// 滑块实时显示值
workDurationInput.addEventListener('input', () => {
  document.getElementById('work-val').textContent = workDurationInput.value;
});
breakDurationInput.addEventListener('input', () => {
  document.getElementById('break-val').textContent = breakDurationInput.value;
});
longbreakDurationInput.addEventListener('input', () => {
  document.getElementById('longbreak-val').textContent =
    longbreakDurationInput.value;
});
longbreakIntervalInput.addEventListener('input', () => {
  document.getElementById('interval-val').textContent =
    longbreakIntervalInput.value;
});

btnSaveSettings.addEventListener('click', () => {
  settings.workMinutes = parseInt(workDurationInput.value);
  settings.breakMinutes = parseInt(breakDurationInput.value);
  settings.longbreakMinutes = parseInt(longbreakDurationInput.value);
  settings.longbreakInterval = parseInt(longbreakIntervalInput.value);
  saveSettings();
  settingsOverlay.classList.add('hidden');

  // 如果在空闲状态，重置以使用新设置
  if (timerState === STATE.IDLE) {
    resetTimer();
  }
});

// ========== 键盘快捷键 ==========
document.addEventListener('keydown', (e) => {
  switch (e.code) {
    case 'Space':
      e.preventDefault();
      toggleTimer();
      break;
    case 'KeyR':
      if (!e.ctrlKey && !e.metaKey) {
        resetTimer();
      }
      break;
    case 'KeyS':
      if (!e.ctrlKey && !e.metaKey) {
        skipPhase();
      }
      break;
    case 'Escape':
      settingsOverlay.classList.add('hidden');
      break;
  }
});

// ========== 初始化显示 ==========
updateDisplay();
updatePhaseUI();
updateButtonUI();
updateCounter();
setRingFull();
