// Secure contextBridge between LunarPeak macOS Electron main process and UI

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lunarDesktop', {
  isElectron: true,
  platform: process.platform,
  onDeviceList: (handler) => {
    const listener = (_event, list) => handler(list);
    ipcRenderer.on('ble-device-list', listener);
    return () => ipcRenderer.removeListener('ble-device-list', listener);
  },
  selectDevice: (deviceId) => ipcRenderer.send('ble-select-device', deviceId),
  cancelScan: () => ipcRenderer.send('ble-cancel-scan'),
  onMenuAction: (handler) => {
    const listener = (_event, action) => handler(action);
    ipcRenderer.on('desktop-action', listener);
    return () => ipcRenderer.removeListener('desktop-action', listener);
  },
  pushTelemetry: (payload) => ipcRenderer.send('telemetry-update', payload),
  openOverlayPreview: (url) => ipcRenderer.send('open-overlay-preview', url),
});
