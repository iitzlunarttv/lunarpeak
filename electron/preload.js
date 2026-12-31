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
  openBluetoothSettings: () => ipcRenderer.send('open-bt-settings'),
  openExternal: (url) => ipcRenderer.send('open-external-url', url),
  focusApp: () => ipcRenderer.send('focus-app-window'),
});

// Unified Native Apple CoreBluetooth Bridge (bypasses Electron's broken macOS 15-27 Web Bluetooth)
if (process.platform === 'darwin') {
  const invokeBle = (cmd, args = {}) => ipcRenderer.invoke('native-ble-cmd', { cmd, ...args });

  contextBridge.exposeInMainWorld('lunarNativeBle', {
    platform: 'macos',
    getBluetoothState: () => invokeBle('getState'),
    startScan: () => invokeBle('startScan'),
    stopScan: () => invokeBle('stopScan'),
    connect: (deviceId) => invokeBle('connect', { deviceId }),
    disconnect: (deviceId) => invokeBle('disconnect', { deviceId }),
    read: (deviceId, serviceUuid, charUuid) => invokeBle('read', { deviceId, serviceUuid, charUuid }),
    write: (deviceId, serviceUuid, charUuid, valueBase64, withoutResponse) =>
      invokeBle('write', { deviceId, serviceUuid, charUuid, valueBase64, withoutResponse: Boolean(withoutResponse) }),
    subscribe: (deviceId, serviceUuid, charUuid) => invokeBle('subscribe', { deviceId, serviceUuid, charUuid }),
    openBluetoothSettings: () => ipcRenderer.send('open-bt-settings'),
    onEvent: (handler) => {
      const listener = (_event, ev) => handler(ev);
      ipcRenderer.on('native-ble-event', listener);
      return () => ipcRenderer.removeListener('native-ble-event', listener);
    },
  });
}
