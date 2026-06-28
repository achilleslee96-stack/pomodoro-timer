const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  // 发送系统通知
  sendNotification: (title, body) => {
    ipcRenderer.send('send-notification', { title, body });
  },

  // 更新托盘提示文字
  setTrayTitle: (title) => {
    ipcRenderer.send('set-tray-title', title);
  },

  // 监听托盘菜单的"暂停/继续"点击
  onTrayToggle: (callback) => {
    ipcRenderer.on('tray-toggle', () => callback());
  },

  // 最小化窗口
  minimizeWindow: () => {
    ipcRenderer.send('minimize-window');
  },
});
